import { describe, expect, it } from "vitest";
import type { PlayerTierResponse, SkillEntryResponse, SkillResponse } from "@/lib/api-types";
import type { RatingChange } from "@/lib/records";
import {
  buildRatingSheet,
  buildSheetList,
  drumCells,
  gaugeFill,
  gaugeWindow,
  ratingSheetMotionVars,
  ratingSheetPhaseTimes,
  rollSchedule,
  shouldShowRatingSheet,
  untilLine,
  type SheetListRow,
  type SheetTierInfo,
} from "@/lib/rating-sheet";

const tier = (key: string, displayName: string, minScore: number, next: [string, number] | null): SheetTierInfo => ({
  key,
  displayName,
  minScore,
  nextDisplayName: next ? next[0] : null,
  nextMinScore: next ? next[1] : null,
});
const PURPLE = tier("PURPLE", "Purple", 5000, ["Purple Gradient", 5500]);
const PURPLE_G = tier("PURPLE_GRADIENT", "Purple Gradient", 5500, ["Red", 6000]);
const ALIEN = tier("ALIEN", "Alien", 11000, ["HSB", 11500]);
const HSB = tier("HSB", "HSB", 11500, null);

describe("shouldShowRatingSheet", () => {
  const base = { tierBefore: PURPLE, tierAfter: PURPLE, totalBefore: 5481.4, totalAfter: 5486.78, listChanged: true };
  it("티어가 오르면 목록이 같아도 보여 준다", () => {
    expect(shouldShowRatingSheet({ ...base, tierAfter: PURPLE_G, totalAfter: 5512.85, listChanged: false })).toBe(true);
  });
  it("같은 티어라도 합계가 오르고 목록이 바뀌면 보여 준다", () => {
    expect(shouldShowRatingSheet(base)).toBe(true);
  });
  it("목록이 안 바뀌면(목록 밖·최고 기록 아님) 보여 주지 않는다", () => {
    expect(shouldShowRatingSheet({ ...base, listChanged: false })).toBe(false);
  });
  it("합계가 같으면 보여 주지 않는다", () => {
    expect(shouldShowRatingSheet({ ...base, totalAfter: 5481.4 })).toBe(false);
  });
  it("수정으로 합계가 내려가면 보여 주지 않는다", () => {
    expect(shouldShowRatingSheet({ ...base, totalAfter: 5470.1 })).toBe(false);
  });
});

describe("gaugeWindow / gaugeFill / untilLine", () => {
  it("경계 ±100 창이고 넘으면 새 티어 이름이 오른쪽에 붙는다", () => {
    const w = gaugeWindow(PURPLE, PURPLE_G);
    expect(w).toMatchObject({ boundary: 5500, lo: 5400, hi: 5600, crossed: true, leftName: "Purple", rightName: "Purple Gradient" });
    expect(gaugeWindow(PURPLE, PURPLE).rightName).toBeNull();
  });
  it("창 밖이면 끝으로 맞춘다", () => {
    const w = gaugeWindow(PURPLE, PURPLE);
    expect(gaugeFill(w, 5300, PURPLE)).toEqual({ left: 0, right: 0 });
    expect(gaugeFill(w, 5450, PURPLE)).toEqual({ left: 0.5, right: 0 });
    expect(gaugeFill(w, 5500, PURPLE)).toEqual({ left: 1, right: 0 });
    expect(gaugeFill(w, 5700, PURPLE)).toEqual({ left: 1, right: 1 });
    expect(gaugeFill(w, 5481.4, PURPLE).left).toBeCloseTo(0.814, 3);
  });
  it("최상위 티어(다음 티어 없음)는 오른쪽 구간이 가득 찬다", () => {
    expect(gaugeFill(gaugeWindow(ALIEN, HSB), 11518.65, HSB).right).toBe(1);
  });
  it("다음 티어까지 남은 점수 / 최고 티어 초과 점수", () => {
    expect(untilLine(PURPLE, 5481.4)).toEqual({ kind: "next", name: "Purple Gradient", remaining: 18.6 });
    expect(untilLine(HSB, 11518.65)).toEqual({ kind: "top", excess: 18.65 });
  });
});

describe("drumCells / rollSchedule", () => {
  it("5481.40 → 5512.85: 가장 왼쪽 바뀐 칸(백의 자리)은 10칸을 더 돈다", () => {
    const c = drumCells("5481.40", "5512.85");
    expect(c.map((x) => x.to).join("")).toBe("5512.85");
    expect(c[0]).toMatchObject({ steps: 0 });
    // 4 -> 5: 1칸 + 10칸
    expect(c[1]).toMatchObject({ from: "4", to: "5", steps: 11 });
    // 8 -> 1: (1-8+10)%10 = 3
    expect(c[2]).toMatchObject({ from: "8", to: "1", steps: 3 });
    // 1 -> 2: 1
    expect(c[3]).toMatchObject({ from: "1", to: "2", steps: 1 });
    expect(c[4]).toMatchObject({ kind: "fixed" });
    // 4 -> 8: 4, 0 -> 5: 5
    expect(c[5]).toMatchObject({ steps: 4 });
    expect(c[6]).toMatchObject({ steps: 5 });
  });
  it("5481.40 → 5486.78: 바뀐 칸만 구르고 앞 칸은 그대로", () => {
    const c = drumCells("5481.40", "5486.78");
    expect(c.slice(0, 3).map((x) => x.steps)).toEqual([0, 0, 0]);
    expect(c[3]).toMatchObject({ from: "1", to: "6", steps: 15 });
  });
  it("11482.30 → 11518.65 (자릿수 같음)", () => {
    const c = drumCells("11482.30", "11518.65");
    expect(c.map((x) => x.to).join("")).toBe("11518.65");
    expect(c[2]).toMatchObject({ from: "4", to: "5", steps: 11 });
  });
  it("자릿수가 늘면 앞은 0에서 시작한다", () => {
    const c = drumCells("999.00", "1000.50");
    expect(c[0]).toMatchObject({ from: "0", to: "1" });
  });
  it("구르는 칸만 70ms씩 늦게 시작하고 시간은 회전 수에 비례(최대 10칸분)한다", () => {
    const cells = drumCells("5481.40", "5486.78");
    const s = rollSchedule(cells);
    expect(s[0]).toBeNull();
    expect(s[3]).toEqual({ delay: 0, duration: 760 + 10 * 20 });
    expect(s[5]).toEqual({ delay: 70, duration: 760 + 3 * 20 });
    expect(s[6]).toEqual({ delay: 140, duration: 760 + 8 * 20 });
  });
});

const entry = (id: number, score: number, title = `Sample Song ${id}`): SkillEntryResponse => ({
  rank: 0,
  songDifficultyId: id,
  songId: id,
  title,
  part: "GUITAR",
  difficulty: "MASTER",
  level: 8,
  tier: 7,
  pattern: "단일",
  achievementRate: 90,
  fullCombo: false,
  stage: "S+",
  ratingConstant: 20,
  value: score / 20,
  score,
});
const list = (n: number, start = 300) => Array.from({ length: n }, (_, i) => entry(i + 1, start - i * 5));
const rows = (items: ReturnType<typeof buildSheetList>) => items.filter((x): x is SheetListRow => x.kind === "row");

describe("buildSheetList", () => {
  it("꽉 찬 목록에 새로 끼어들면 새 줄 삽입, 15번째 줄 밀려남, 아래 순위 +1", () => {
    const before = list(15);
    const saved = entry(99, 287);
    const after = [...before.slice(0, 3), saved, ...before.slice(3, 14)];
    const items = buildSheetList(before, after, 99);
    const r = rows(items);
    const nw = r.find((x) => x.motion === "new")!;
    expect(nw).toMatchObject({ saved: true, entered: true, beforeRank: null, afterRank: 4 });
    const gone = r.find((x) => x.motion === "gone")!;
    expect(gone).toMatchObject({ songDifficultyId: 15, beforeRank: 15, afterRank: null });
    expect(r.find((x) => x.songDifficultyId === 4)).toMatchObject({ beforeRank: 4, afterRank: 5 });
    expect(r.find((x) => x.songDifficultyId === 3)).toMatchObject({ beforeRank: 3, afterRank: 3 });
    expect(items.some((x) => x.kind === "gap")).toBe(true);
  });
  it("이미 있던 곡이 순위가 오르면 옛 줄이 접히고 NEW 표시 없는 새 줄이 끼어든다", () => {
    const before = list(6);
    const moved = { ...before[4], score: 299 };
    const after = [before[0], moved, before[1], before[2], before[3], before[5]];
    const r = rows(buildSheetList(before, after, moved.songDifficultyId));
    expect(r.find((x) => x.motion === "new")).toMatchObject({ entered: false, afterRank: 2 });
    expect(r.find((x) => x.motion === "gone")).toMatchObject({ songDifficultyId: 5, beforeRank: 5 });
    expect(r.find((x) => x.songDifficultyId === 2)).toMatchObject({ beforeRank: 2, afterRank: 3 });
  });
  it("순위가 그대로면 한 줄의 점수만 바뀐다", () => {
    const before = list(4);
    const after = before.map((e, i) => (i === 1 ? { ...e, score: e.score + 1 } : e));
    const r = rows(buildSheetList(before, after, 2));
    expect(r.filter((x) => x.motion !== "keep")).toHaveLength(0);
    expect(r.find((x) => x.songDifficultyId === 2)?.score).toBe(after[1].score);
  });
  it("목록이 덜 찼으면 밀려나는 줄이 없다", () => {
    const before = list(3);
    const after = [...before, entry(50, 250)];
    const r = rows(buildSheetList(before, after, 50));
    expect(r.some((x) => x.motion === "gone")).toBe(false);
    expect(r.find((x) => x.motion === "new")).toMatchObject({ afterRank: 4, entered: true });
  });
});

const tierResp = (t: SheetTierInfo): PlayerTierResponse => ({ ...t } as unknown as PlayerTierResponse);
const skill = (total: number, t: SheetTierInfo, single: SkillEntryResponse[], other: SkillEntryResponse[] = []): SkillResponse =>
  ({
    noteOption: "SUPER_RANDOM_PLUS",
    totalScore: total,
    singleScore: total,
    otherScore: 0,
    tier: tierResp(t),
    single,
    other,
    singleLimit: 15,
    otherLimit: 25,
  }) as unknown as SkillResponse;
const change = (b: number, a: number, over: Partial<RatingChange> = {}): RatingChange =>
  ({ totalBefore: b, totalAfter: a, change: Math.round((a - b) * 100) / 100, entered: true, inList: true, group: "SINGLE", ...over }) as RatingChange;
const savedSong = { songDifficultyId: 99, songId: 99, title: "Sample Song 99", part: "GUITAR" as const, rate: 91.2 };

describe("buildRatingSheet", () => {
  const b = list(15);
  const aList = [entry(99, 290), ...b.slice(0, 14)];
  it("티어가 오르면 만든다(Purple → Purple Gradient, +31.45)", () => {
    const d = buildRatingSheet({ before: skill(5481.4, PURPLE, b), after: skill(5512.85, PURPLE_G, aList), change: change(5481.4, 5512.85), saved: savedSong });
    expect(d).not.toBeNull();
    expect(d).toMatchObject({ tierUp: true, delta: 31.45, group: "single", limit: 15 });
  });
  it("같은 티어에서도 목록이 바뀌면 만든다(+5.38)", () => {
    const d = buildRatingSheet({ before: skill(5481.4, PURPLE, b), after: skill(5486.78, PURPLE, aList), change: change(5481.4, 5486.78), saved: savedSong });
    expect(d).toMatchObject({ tierUp: false, delta: 5.38 });
  });
  it("목록이 같으면 / 목록 밖이면 / 합계가 내려가면 만들지 않는다", () => {
    expect(buildRatingSheet({ before: skill(5481.4, PURPLE, b), after: skill(5486.78, PURPLE, b), change: change(5481.4, 5486.78), saved: savedSong })).toBeNull();
    expect(buildRatingSheet({ before: skill(5481.4, PURPLE, b), after: skill(5481.4, PURPLE, b), change: change(5481.4, 5481.4, { inList: false }), saved: savedSong })).toBeNull();
    expect(buildRatingSheet({ before: skill(5481.4, PURPLE, b), after: skill(5470, PURPLE, aList), change: change(5481.4, 5470), saved: savedSong })).toBeNull();
  });
  it("저장 전 캐시가 서버 값과 안 맞거나 없으면 만들지 않는다", () => {
    expect(buildRatingSheet({ before: skill(5400, PURPLE, b), after: skill(5486.78, PURPLE, aList), change: change(5481.4, 5486.78), saved: savedSong })).toBeNull();
    expect(buildRatingSheet({ before: undefined, after: skill(5486.78, PURPLE, aList), change: change(5481.4, 5486.78), saved: savedSong })).toBeNull();
    expect(buildRatingSheet({ before: skill(5481.4, PURPLE, b), after: skill(5486.78, PURPLE, aList), change: null, saved: savedSong })).toBeNull();
  });
  it("최상위 티어로 오르면 untilLine이 최고 티어다", () => {
    const d = buildRatingSheet({ before: skill(11482.3, ALIEN, b), after: skill(11518.65, HSB, aList), change: change(11482.3, 11518.65), saved: savedSong });
    expect(d?.tierUp).toBe(true);
    expect(untilLine(d!.tierAfter, d!.totalAfter)).toEqual({ kind: "top", excess: 18.65 });
  });
});

describe("ratingSheetPhaseTimes", () => {
  it("시안의 시각: 리스트 500, 숫자 1000, 착지 2100, 마무리 4100", () => {
    expect(ratingSheetPhaseTimes()).toEqual([500, 1000, 2100, 4100]);
  });
});

describe("ratingSheetMotionVars", () => {
  it("시안의 길이를 CSS 변수로 내려 준다", () => {
    const v = ratingSheetMotionVars();
    expect(v["--rs-ms-sheet"]).toBe("300ms");
    expect(v["--rs-ms-band"]).toBe("1100ms");
    expect(v["--rs-ease"]).toBe("cubic-bezier(0.2, 0.8, 0.2, 1)");
  });
});
