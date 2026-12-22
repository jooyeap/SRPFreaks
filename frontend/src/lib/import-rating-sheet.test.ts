import { describe, expect, it } from "vitest";
import type { PlayerTierResponse, SkillEntryResponse, SkillResponse } from "@/lib/api-types";
import {
  buildImportRatingSheet,
  compareImportGroup,
  IMPORT_SHEET_MAX_GONE_ROWS,
  IMPORT_SHEET_MAX_ROWS,
  selectImportRows,
  type ImportChangeRow,
} from "@/lib/rating-sheet";

// 가져오기 시트(D120)의 목록 비교·표시 조건. 점수는 모두 직접 손으로 정한 샘플 값이다(곡 이름·점수는 실제 데이터가 아니다).

const tierResp = (key: string, displayName: string, minScore: number, next: [string, number] | null): PlayerTierResponse => ({
  key,
  displayName,
  minScore,
  nextDisplayName: next ? next[0] : null,
  nextMinScore: next ? next[1] : null,
});
const PURPLE = tierResp("PURPLE", "Purple", 5000, ["Purple Gradient", 5500]);
const PURPLE_G = tierResp("PURPLE_GRADIENT", "Purple Gradient", 5500, ["Red", 6000]);

const entry = (id: number, score: number, over: Partial<SkillEntryResponse> = {}): SkillEntryResponse =>
  ({
    rank: 0,
    songDifficultyId: id,
    songId: id,
    title: `Sample Song ${id}`,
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
    ...over,
  }) as SkillEntryResponse;

/** 점수 내림차순으로 정렬된 목록(서버가 내리는 모양) */
const sorted = (es: SkillEntryResponse[]) => [...es].sort((a, b) => b.score - a.score);
const sum = (es: SkillEntryResponse[]) => Math.round(es.reduce((s, e) => s + e.score, 0) * 100) / 100;

function skill(single: SkillEntryResponse[], other: SkillEntryResponse[], tier: PlayerTierResponse, over: Partial<SkillResponse> = {}): SkillResponse {
  const s = sum(single);
  const o = sum(other);
  return {
    noteOption: "SUPER_RANDOM_PLUS",
    totalScore: Math.round((s + o) * 100) / 100,
    singleScore: s,
    otherScore: o,
    tier,
    singleLimit: 3,
    otherLimit: 3,
    single: sorted(single),
    other: sorted(other),
    ...over,
  } as SkillResponse;
}

describe("compareImportGroup", () => {
  const before = [entry(1, 300), entry(2, 200), entry(3, 100)];
  it("점수가 오른 곡·새로 들어온 곡·밀려난 곡을 나누고, 같은 점수·순위만 바뀐 곡은 세지 않는다", () => {
    // 4가 250으로 새로 들어와 3(100)이 밀려난다. 2는 200 → 210으로 올랐고 1은 그대로
    const after = sorted([entry(1, 300), entry(2, 210), entry(4, 250)]);
    const rows = compareImportGroup(before, after, "single");
    const byKind = (k: string) => rows.filter((r) => r.kind === k).map((r) => r.songDifficultyId);
    expect(byKind("up")).toEqual([2]);
    expect(byKind("new")).toEqual([4]);
    expect(byKind("gone")).toEqual([3]);
    const up = rows.find((r) => r.kind === "up") as ImportChangeRow;
    expect(up).toMatchObject({ beforeScore: 200, afterScore: 210, delta: 10, beforeRank: 2, afterRank: 3 });
    // 새로 들어온 곡의 증가분 = 새 점수 − 밀려난 곡 점수 = 250 − 100
    expect(rows.find((r) => r.kind === "new")).toMatchObject({ afterRank: 2, beforeRank: null, delta: 150 });
    expect(rows.find((r) => r.kind === "gone")).toMatchObject({ beforeRank: 3, afterRank: null, delta: null });
  });

  it("목록이 덜 찼으면 새로 들어온 곡의 증가분은 새 점수 전체다", () => {
    const rows = compareImportGroup([entry(1, 300)], sorted([entry(1, 300), entry(2, 120)]), "other");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "new", group: "other", delta: 120 });
  });

  it("바뀐 것이 없거나 점수가 내려가면 줄이 없다(내려가는 연출은 만들지 않는다)", () => {
    expect(compareImportGroup(before, before, "single")).toEqual([]);
    expect(compareImportGroup(before, sorted([entry(1, 290), entry(2, 200), entry(3, 100)]), "single")).toEqual([]);
  });

  it("같은 곡의 다른 채보는 채보 id가 달라 각각 센다", () => {
    const a = entry(10, 200, { songId: 7, part: "GUITAR", title: "Sample Same Song" });
    const b = entry(11, 180, { songId: 7, part: "BASS", title: "Sample Same Song" });
    const rows = compareImportGroup([a, b], sorted([{ ...a, score: 210 }, { ...b, score: 190 }]), "single");
    expect(rows.map((r) => [r.songDifficultyId, r.kind, r.delta, r.part])).toEqual([
      [10, "up", 10, "GUITAR"],
      [11, "up", 10, "BASS"],
    ]);
  });

  it("새로 들어온 곡이 여러 개면 높은 점수끼리 차례로 밀려난 곡과 짝지어 뺀다(증가분 합 = 소계 증가분)", () => {
    const b = [entry(1, 300), entry(2, 200), entry(3, 100)];
    const a = sorted([entry(1, 300), entry(4, 260), entry(5, 230)]);
    const rows = compareImportGroup(b, a, "single");
    const news = rows.filter((r) => r.kind === "new");
    // 260 − 200, 230 − 100(밀려난 곡 200, 100을 높은 점수부터 짝지음)
    expect(news.map((r) => [r.songDifficultyId, r.delta])).toEqual([
      [4, 60],
      [5, 130],
    ]);
    const totalDelta = Math.round(rows.reduce((s, r) => s + (r.delta ?? 0), 0) * 100) / 100;
    expect(totalDelta).toBe(sum(a) - sum(b));
  });
});

describe("selectImportRows", () => {
  const row = (id: number, kind: ImportChangeRow["kind"], delta: number | null, over: Partial<ImportChangeRow> = {}): ImportChangeRow => ({
    kind,
    key: `${id}:${kind}`,
    songDifficultyId: id,
    title: `Sample Song ${id}`,
    part: "GUITAR",
    group: "single",
    beforeRank: kind === "new" ? null : id,
    afterRank: kind === "gone" ? null : id,
    beforeScore: kind === "new" ? null : 100,
    afterScore: kind === "gone" ? null : 100 + (delta ?? 0),
    delta,
    ...over,
  });

  it("증가분이 큰 순서로 최대 5줄, 나머지는 `외 n곡`(hidden)", () => {
    const rows = [1, 2, 3, 4, 5, 6, 7].map((i) => row(i, i % 2 ? "up" : "new", i));
    const sel = selectImportRows(rows);
    expect(IMPORT_SHEET_MAX_ROWS).toBe(5);
    expect(sel.rows.map((r) => r.songDifficultyId)).toEqual([7, 6, 5, 4, 3]);
    expect(sel.changed).toBe(7);
    expect(sel.hidden).toBe(2);
  });

  it("5줄 이하면 접는 것이 없다", () => {
    const sel = selectImportRows([row(1, "up", 5), row(2, "new", 9)]);
    expect(sel.rows.map((r) => r.songDifficultyId)).toEqual([2, 1]);
    expect(sel.hidden).toBe(0);
    expect(sel.changed).toBe(2);
  });

  it("밀려난 곡은 5줄 한도 밖에서 최대 2줄, 점수가 높은 곡부터 끝에 붙고 `외 n곡`에 세지 않는다", () => {
    const gone = [row(20, "gone", null, { beforeScore: 90 }), row(21, "gone", null, { beforeScore: 120 }), row(22, "gone", null, { beforeScore: 100 })];
    const ups = [1, 2, 3, 4, 5, 6].map((i) => row(i, "up", i));
    const sel = selectImportRows([...gone, ...ups]);
    expect(IMPORT_SHEET_MAX_GONE_ROWS).toBe(2);
    expect(sel.rows.map((r) => r.songDifficultyId)).toEqual([6, 5, 4, 3, 2, 21, 22]);
    expect(sel.changed).toBe(6);
    expect(sel.hidden).toBe(1);
  });

  it("증가분이 같으면 새 순위가 높은 곡 → 단일 → 채보 id 순", () => {
    const sel = selectImportRows([
      row(3, "up", 5, { afterRank: 4, group: "other" }),
      row(2, "up", 5, { afterRank: 2, group: "other" }),
      row(1, "up", 5, { afterRank: 2, group: "single" }),
      row(9, "up", 5, { afterRank: 2, group: "single" }),
    ]);
    expect(sel.rows.map((r) => r.songDifficultyId)).toEqual([1, 9, 2, 3]);
  });
});

describe("buildImportRatingSheet", () => {
  // 단일 한도 3, 그 외 한도 3인 작은 목록. 합계 = 단일 + 그 외
  const sBefore = [entry(1, 1000), entry(2, 900), entry(3, 800)];
  const oBefore = [entry(11, 700, { pattern: "복합" }), entry(12, 600, { pattern: "복합" }), entry(13, 500, { pattern: "복합" })];
  const base = skill(sBefore, oBefore, PURPLE); // 합계 4500

  it("티어가 오르면 만든다(합계·소계·티어·목록 줄)", () => {
    // 단일: 3(800) → 1000+900+850... 4가 새로 들어와 3이 밀려난다. 그 외: 12가 600 → 650
    const sAfter = [entry(1, 1000), entry(2, 900), entry(4, 1600)];
    const after = skill(sAfter, [entry(11, 700), entry(12, 650), entry(13, 500)], PURPLE_G);
    const d = buildImportRatingSheet({ before: base, after, savedCount: 7 });
    expect(d).not.toBeNull();
    expect(d).toMatchObject({
      tierUp: true,
      group: "both",
      savedCount: 7,
      changedCount: 2,
      hidden: 0,
      totalBefore: 4500,
      totalAfter: 5350,
      delta: 850,
      singleBefore: 2700,
      singleAfter: 3500,
      otherBefore: 1800,
      otherAfter: 1850,
    });
    expect(d?.tierBefore.key).toBe("PURPLE");
    expect(d?.tierAfter.key).toBe("PURPLE_GRADIENT");
    // 증가분: 새로 들어온 곡 4(1600 − 800) = 800, 그 외 12 = 50. 큰 순서 + 밀려난 곡 3이 끝
    expect(d?.rows.map((r) => [r.songDifficultyId, r.kind, r.delta])).toEqual([
      [4, "new", 800],
      [12, "up", 50],
      [3, "gone", null],
    ]);
  });

  it("같은 티어라도 합계가 오르고 목록이 바뀌면 만든다(그룹이 하나면 group이 그 그룹)", () => {
    const after = skill(sBefore, [entry(11, 700), entry(12, 650), entry(13, 500)], PURPLE);
    const d = buildImportRatingSheet({ before: base, after, savedCount: 3 });
    expect(d).toMatchObject({ tierUp: false, group: "other", delta: 50, changedCount: 1 });
  });

  it("합계가 그대로이거나 내려가면 null이다", () => {
    expect(buildImportRatingSheet({ before: base, after: skill(sBefore, oBefore, PURPLE), savedCount: 3 })).toBeNull();
    const lower = skill([entry(1, 1000), entry(2, 900), entry(3, 700)], oBefore, PURPLE);
    expect(buildImportRatingSheet({ before: base, after: lower, savedCount: 3 })).toBeNull();
  });

  it("합계가 올랐어도 목록이 그대로이고 티어도 같으면 null이다(점수만 다른 응답은 목록이 바뀐 것으로 본다)", () => {
    // 목록이 같은데 합계만 오른 응답은 서로 맞지 않는 값이라 보여 주지 않는다
    const odd = { ...base, totalScore: 4510, singleScore: 2710 };
    expect(buildImportRatingSheet({ before: base, after: odd, savedCount: 2 })).toBeNull();
  });

  it("저장한 곡이 없거나 값이 없거나 모양이 다르면 null이다", () => {
    const after = skill(sBefore, [entry(11, 700), entry(12, 650), entry(13, 500)], PURPLE_G);
    expect(buildImportRatingSheet({ before: base, after, savedCount: 0 })).toBeNull();
    expect(buildImportRatingSheet({ before: null, after, savedCount: 1 })).toBeNull();
    expect(buildImportRatingSheet({ before: base, after: undefined, savedCount: 1 })).toBeNull();
    // tier가 없는 응답(옛 캐시·빈 응답)
    const noTier = { totalScore: 4500, single: [], other: [] } as unknown as SkillResponse;
    expect(buildImportRatingSheet({ before: noTier, after, savedCount: 1 })).toBeNull();
  });

  it("한도가 달라졌거나 합계가 단일+그 외와 맞지 않으면 null이다", () => {
    const after = skill(sBefore, [entry(11, 700), entry(12, 650), entry(13, 500)], PURPLE_G);
    expect(buildImportRatingSheet({ before: base, after: { ...after, singleLimit: 15 }, savedCount: 1 })).toBeNull();
    expect(buildImportRatingSheet({ before: base, after: { ...after, totalScore: after.totalScore + 5 }, savedCount: 1 })).toBeNull();
  });

  it("20곡이 바뀌어도 5줄만 보이고 나머지 수가 hidden이다", () => {
    const many = (n: number, score: (i: number) => number) => Array.from({ length: n }, (_, i) => entry(100 + i, score(i)));
    const s0 = many(15, () => 100);
    const s1 = s0.map((e, i) => ({ ...e, score: 100 + (i + 1) }));
    const before = skill(s0, [], PURPLE, { singleLimit: 15, otherLimit: 25 });
    const after = skill(s1, [], PURPLE, { singleLimit: 15, otherLimit: 25 });
    const d = buildImportRatingSheet({ before, after, savedCount: 20 });
    expect(d?.rows).toHaveLength(IMPORT_SHEET_MAX_ROWS);
    expect(d?.changedCount).toBe(15);
    expect(d?.hidden).toBe(10);
    expect(d?.rows[0].delta).toBe(15);
  });
});
