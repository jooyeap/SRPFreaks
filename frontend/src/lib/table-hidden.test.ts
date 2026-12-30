import { describe, expect, it } from "vitest";
import type { TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import { DEFAULT_FILTERS, EMPTY_FILTERS } from "@/lib/difficulty-table";
import { buildPatternGrid } from "@/lib/pattern-grid";
import { hiddenCharts } from "@/lib/table-hidden";

let id = 0;
function entry(recommend: string | null, pattern: string | null): TableEntryResponse {
  id += 1;
  return {
    entryId: id, songDifficultyId: id, songId: id, title: `곡${id}`, addedVersion: "V1", part: "GUITAR", difficulty: "MASTER", level: 9.5,
    tierUncertain: false, recommend, recommendUncertain: false, pattern, patternUncertain: false, ratingEnabled: true, mine: null,
  };
}
function group(tier: number, entries: TableEntryResponse[]): TierGroupResponse {
  return { tier, total: entries.length, recorded: 0, exc: 0, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 0, averageRecorded: null, averageWithZero: 0, entries };
}

// 상 1 · 중 1 · 하 3(단일, 복합, 복합(단일))
const groups = [
  group(5.7, [entry("상", "단일"), entry("하", "단일"), entry("하", "복합")]),
  group(5.8, [entry("중", "이중"), entry("하", "복합(단일)")]),
];

describe("hiddenCharts (필터가 숨긴 채보)", () => {
  it("기본 필터(상·중)는 `하` 3곡을 숨긴다", () => {
    expect(hiddenCharts(groups, DEFAULT_FILTERS, "folder")).toEqual({ count: 3, recommend: ["하"], includesUnrated: false, clear: { recommend: [] } });
  });

  it("필터가 없거나 걸린 필터가 숨긴 것이 없으면 null이다", () => {
    expect(hiddenCharts(groups, EMPTY_FILTERS, "folder")).toBeNull();
    expect(hiddenCharts([group(5.7, [entry("상", "단일")])], DEFAULT_FILTERS, "folder")).toBeNull();
    expect(hiddenCharts([], DEFAULT_FILTERS, "folder")).toBeNull();
  });

  it("추천 값을 다르게 골랐으면 실제로 숨은 값만 적는다", () => {
    expect(hiddenCharts(groups, { ...EMPTY_FILTERS, recommend: ["하"] }, "folder")).toMatchObject({ count: 2, recommend: ["상", "중"] });
    expect(hiddenCharts([groups[0]], { ...EMPTY_FILTERS, recommend: ["중"] }, "folder")).toMatchObject({ count: 3, recommend: ["상", "하"] });
  });

  it("추천 값이 없는 채보도 숨으면 표시한다", () => {
    const some = [group(5.7, [entry("상", "단일"), entry("하", "단일"), entry(null, "단일")])];
    expect(hiddenCharts(some, DEFAULT_FILTERS, "folder")).toMatchObject({ count: 2, recommend: ["하"], includesUnrated: true });
    const only = [group(5.7, [entry("상", "단일"), entry(null, "단일")])];
    expect(hiddenCharts(only, DEFAULT_FILTERS, "folder")).toMatchObject({ count: 1, recommend: [], includesUnrated: true });
  });

  it("속성 필터가 걸리면 추천 이름을 적지 않고, 두 필터를 함께 푼다", () => {
    const both = { ...DEFAULT_FILTERS, pattern: ["단일"] };
    expect(hiddenCharts(groups, both, "folder")).toMatchObject({ count: 4, recommend: [], clear: { recommend: [], pattern: [] } });
    // 추천은 `전체`이고 속성만 걸린 경우
    expect(hiddenCharts(groups, { ...EMPTY_FILTERS, pattern: ["단일"] }, "folder")).toMatchObject({ count: 3, recommend: [] });
  });

  it("속성별 화면은 속성 필터를 무시하고, `복합(단일)`은 세지만 열이 없는 `레이팅 제외`는 세지 않는다 (D134)", () => {
    const filters = { ...DEFAULT_FILTERS, pattern: ["단일"] };
    const all = [...groups, group(5.9, [entry("하", "레이팅 제외"), entry("하", null)])];
    const hidden = hiddenCharts(all, filters, "pattern");
    expect(hidden).toEqual({ count: 3, recommend: ["하"], includesUnrated: false, clear: { recommend: [] } });
    // 숨긴 수는 필터를 풀었을 때 열 머리의 합이 늘어나는 수와 같다
    const sum = (f: typeof filters) => Object.values(buildPatternGrid(all, f).columnTotals).reduce((a, b) => a + b, 0);
    expect(sum({ ...filters, recommend: [] }) - sum(filters)).toBe(3);
    expect(hiddenCharts(all, { ...EMPTY_FILTERS, pattern: ["단일"] }, "pattern")).toBeNull();
  });
});
