import type { TableEntryResponse, TierGroupResponse } from "@/lib/api-types";

/**
 * 곡 상세 `서열표` 탭의 계산. 이미 받아 둔 서열표(묶음별 개수, 내 달성률)만 쓰고 서버에 새로 묻지 않는다.
 */

/** 묶음 안에서 기록한 곡 가운데 이 채보의 순서(달성률 높은 순). 같은 달성률은 같은 순서다. 기록이 없으면 null. */
export function rankInTier(group: Pick<TierGroupResponse, "entries">, entry: Pick<TableEntryResponse, "mine">): { rank: number; count: number } | null {
  if (entry.mine === null) return null;
  const mine = entry.mine.rate;
  const rates = group.entries.flatMap((e) => (e.mine === null ? [] : [e.mine.rate]));
  return { rank: 1 + rates.filter((rate) => rate > mine).length, count: rates.length };
}

/** 앞뒤로 보여 줄 폴더 수 */
const NEARBY = 2;

/**
 * 지금 난이도를 가운데 두고 앞뒤 2개씩(높은 난이도부터). 끝이면 있는 만큼만이라 가장 높은 난이도면 3개다.
 * 기준 난이도가 없는 `미정`은 폴더 화면이 없어서 넣지 않는다. 지금 곡이 미정이면 빈 목록이다.
 */
export function nearbyTierGroups(groups: readonly TierGroupResponse[], tier: number | null): TierGroupResponse[] {
  if (tier === null) return [];
  const decided = groups.filter((g) => g.tier !== null).sort((a, b) => (b.tier ?? 0) - (a.tier ?? 0));
  const at = decided.findIndex((g) => g.tier === tier);
  return at < 0 ? [] : decided.slice(Math.max(0, at - NEARBY), at + NEARBY + 1);
}

/** 목록에서 지금 줄을 가운데 두고 `size`개만 보여 줄 때의 시작 번호. 끝에서는 안쪽으로 당긴다. */
export function windowStart(length: number, index: number, size: number): number {
  return Math.max(0, Math.min(index - Math.floor(size / 2), length - size));
}
