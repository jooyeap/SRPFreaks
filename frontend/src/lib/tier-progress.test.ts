import { describe, expect, it } from "vitest";
import type { TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import { nearbyTierGroups, rankInTier, windowStart } from "@/lib/tier-progress";

const group = (tier: number | null) => ({ tier, entries: [] }) as unknown as TierGroupResponse;
const entry = (rate: number | null) => ({ mine: rate === null ? null : { rate, fullCombo: false, stage: "S" } }) as unknown as TableEntryResponse;

describe("폴더별 진행: 지금 난이도의 앞뒤 2개씩", () => {
  // 일부러 순서를 섞고 미정을 넣는다
  const groups = [5.5, 7.2, null, 5.9, 7.0, 5.7, 5.6, 6.8, 5.8].map(group);
  const tiers = (tier: number | null) => nearbyTierGroups(groups, tier).map((g) => g.tier);

  it("가운데면 5개이고 높은 난이도부터다", () => {
    expect(tiers(5.7)).toEqual([5.9, 5.8, 5.7, 5.6, 5.5]);
  });

  it("끝이면 있는 만큼만: 가장 높은 난이도와 가장 낮은 난이도는 3개, 그 옆은 4개", () => {
    expect(tiers(7.2)).toEqual([7.2, 7.0, 6.8]);
    expect(tiers(7.0)).toEqual([7.2, 7.0, 6.8, 5.9]);
    expect(tiers(5.5)).toEqual([5.7, 5.6, 5.5]);
  });

  it("미정이거나 없는 난이도면 비어 있다", () => {
    expect(tiers(null)).toEqual([]);
    expect(tiers(4.4)).toEqual([]);
  });
});

describe("이 곡의 순서", () => {
  it("기록한 곡끼리만 높은 달성률부터 센다", () => {
    const entries = [entry(97.4), entry(93.12), entry(null), entry(100), entry(95.01), entry(80)];
    expect(rankInTier({ entries }, entries[1])).toEqual({ rank: 4, count: 5 });
    expect(rankInTier({ entries }, entries[3])).toEqual({ rank: 1, count: 5 });
  });

  it("달성률이 같으면 같은 순서이고, 기록이 없으면 순서가 없다", () => {
    const entries = [entry(95), entry(95), entry(90)];
    expect(rankInTier({ entries }, entries[1])).toEqual({ rank: 1, count: 3 });
    expect(rankInTier({ entries }, entries[2])).toEqual({ rank: 3, count: 3 });
    expect(rankInTier({ entries }, entry(null))).toBeNull();
  });
});

describe("같은 난이도의 곡: 지금 곡을 가운데 둔 3줄", () => {
  it.each([
    [8, 0, 0],
    [8, 1, 0],
    [8, 4, 3],
    [8, 7, 5],
    [2, 1, 0],
  ])("%i곡 중 %i번이면 %i번부터", (length, index, start) => {
    expect(windowStart(length, index, 3)).toBe(start);
  });
});
