import { describe, expect, it } from "vitest";
import type { PlayerTierResponse, SkillEntryResponse, SkillResponse } from "@/lib/api-types";
import type { RatingChange } from "@/lib/records";
import { TIER_CHIP_PAD, tierChipBoxSize, tierChipWidth, TIER_CHIP_SIZES } from "@/lib/tier-chip";
import {
  buildRatingSheet,
  buildSheetList,
  drumCells,
  gaugeFill,
  gaugeModel,
  GAUGE_LEFT_FLEX,
  GAUGE_RIGHT_FLEX,
  GAUGE_RIGHT_RANGE_RATIO,
  BAND_CHIP_WIDTH,
  DRUM_DIGIT_EM,
  DRUM_FIXED_EM,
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

const RAINBOW_GR = tier("RAINBOW_GRADIENT", "Rainbow Gradient", 9000, ["Iridescent", 9500]);

describe("gaugeModel / gaugeFill / untilLine (80% 모델)", () => {
  it("구간 최소점~경계가 왼쪽, 경계 라벨은 다음 티어(넘으면 새 티어)", () => {
    expect(gaugeModel(PURPLE, PURPLE)).toEqual({ kind: "range", lo: 5000, hi: 5500, crossed: false, leftName: "Purple", nextName: "Purple Gradient" });
    expect(gaugeModel(PURPLE, PURPLE_G)).toMatchObject({ crossed: true, nextName: "Purple Gradient" });
    expect(gaugeModel(ALIEN, HSB)).toMatchObject({ lo: 11000, hi: 11500, crossed: true, nextName: "HSB" });
  });
  it("티어를 두 단계 이상 넘어도 눈금 이름은 눈금 숫자(hi)가 가리키는 경계의 티어다", () => {
    const RED = tier("RED", "Red", 6000, ["Red Gradient", 6500]);
    const m = gaugeModel(PURPLE, RED);
    // 눈금 숫자는 저장 전 티어의 다음 경계(5,500) = Purple Gradient. 도착 티어(Red) 이름이 붙으면 어긋난다
    expect(m).toEqual({ kind: "range", lo: 5000, hi: 5500, crossed: true, leftName: "Purple", nextName: "Purple Gradient" });
    // 경계를 한참 넘은 점수는 오른쪽 20%를 가득 채운다(5,000 + 1,000 → 넘친 500 > 125)
    expect(gaugeFill(m, 6010)).toEqual({ left: 1, right: 1 });
  });
  it("직접 계산한 값: Purple 5,486.78 → a 0.97356, b 0", () => {
    const f = gaugeFill(gaugeModel(PURPLE, PURPLE), 5486.78);
    expect(f.left).toBeCloseTo(0.97356, 5);
    expect(f.right).toBe(0);
  });
  it("Purple → Purple Gr. 5,512.85 → a 1, b 12.85/125 = 0.1028", () => {
    const f = gaugeFill(gaugeModel(PURPLE, PURPLE_G), 5512.85);
    expect(f.left).toBe(1);
    expect(f.right).toBeCloseTo(0.1028, 5);
  });
  it("경계에서 먼 점수: Rainbow Gr. 9,080.98 → a 0.16196, b 0", () => {
    const f = gaugeFill(gaugeModel(RAINBOW_GR, RAINBOW_GR), 9080.98);
    expect(f.left).toBeCloseTo(0.16196, 5);
    expect(f.right).toBe(0);
    expect(gaugeModel(RAINBOW_GR, RAINBOW_GR)).toMatchObject({ lo: 9000, hi: 9500 });
  });
  it("Alien → HSB 11,518.65 → a 1, b 18.65/125 = 0.1492", () => {
    const f = gaugeFill(gaugeModel(ALIEN, HSB), 11518.65);
    expect(f.left).toBe(1);
    expect(f.right).toBeCloseTo(0.1492, 5);
  });
  it("경계 직전·정확히 경계·직후, 구간 아래·오른쪽 끝 넘음", () => {
    const m = gaugeModel(PURPLE, PURPLE_G);
    expect(gaugeFill(m, 5499.99).right).toBe(0);
    expect(gaugeFill(m, 5499.99).left).toBeCloseTo(0.99998, 5);
    expect(gaugeFill(m, 5500)).toEqual({ left: 1, right: 0 });
    expect(gaugeFill(m, 5500.01).right).toBeCloseTo(0.01 / 125, 6);
    expect(gaugeFill(m, 4000)).toEqual({ left: 0, right: 0 });
    expect(gaugeFill(m, 5700)).toEqual({ left: 1, right: 1 });
  });
  it("이미 최상위 티어면 경계 없이 가득 찬 막대 하나", () => {
    expect(gaugeModel(HSB, HSB)).toEqual({ kind: "top", name: "HSB", lo: 11500 });
    expect(gaugeFill(gaugeModel(HSB, HSB), 11600)).toEqual({ left: 1, right: 1 });
  });
  it("다음 티어는 있는데 경계 점수가 없는 비정상 데이터는 게이지를 그리지 않는다", () => {
    expect(gaugeModel({ ...PURPLE, nextMinScore: null }, PURPLE)).toEqual({ kind: "none" });
    expect(gaugeFill({ kind: "none" }, 5500)).toEqual({ left: 0, right: 0 });
  });
  it("두 구간 폭은 4:1(눈금이 80%)", () => {
    expect(GAUGE_LEFT_FLEX / (GAUGE_LEFT_FLEX + GAUGE_RIGHT_FLEX)).toBe(0.8);
    expect(GAUGE_RIGHT_RANGE_RATIO).toBe(0.25);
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

describe("칩 칸·숫자 폭(360px·320px에서 가로 넘침 없음)", () => {
  // 시트 가로 여백: 바깥 12px×2 + 시트 안쪽 14px×2 + 시트 테두리 2px = 54, 카드: 안쪽 14px×2 + 테두리 2px = 30 (globals.css .rs-wrap/.rs-panel/.rs-card)
  const cardInner = (viewport: number) => viewport - 54 - 30;
  const scoreEm = (text: string) => [...text].reduce((w, ch) => w + (/\d/.test(ch) ? DRUM_DIGIT_EM : DRUM_FIXED_EM), 0);
  it("칩 칸 폭은 칩(lg) SVG 폭 이상이다", () => {
    const box = tierChipBoxSize("lg");
    expect(box.w).toBeGreaterThanOrEqual(tierChipWidth(TIER_CHIP_SIZES.lg.fs) + TIER_CHIP_PAD * 2);
    expect(box.w).toBeGreaterThan(100); // 예전 고정 폭 100px로는 `Rainbow Gr.` 칩이 잘렸다
  });
  it.each([360, 320])("%ipx: 칩 칸·5자리 합계는 각각 카드 안에 들어간다(둘이 한 줄에 못 들어가면 칩이 아래 줄로 내려간다)", (vw) => {
    const inner = cardInner(vw);
    expect(tierChipBoxSize("lg").w).toBeLessThanOrEqual(inner);
    expect(scoreEm("11518.65") * 30).toBeLessThanOrEqual(inner); // .rs-score 글자 크기 30px
  });
  it.each([360, 320])("%ipx: 티어 상승 띠의 칩 둘 + 화살표 + 간격이 카드 안에 들어간다", (vw) => {
    const row = BAND_CHIP_WIDTH * 2 + 8 * 2 + 12; // gap 8px×2 + 화살표 글자 약 12px
    expect(row).toBeLessThanOrEqual(cardInner(vw));
  });
});
