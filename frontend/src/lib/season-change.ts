import type { QueryClient } from "@tanstack/react-query";
import type { PlayerTierResponse } from "@/lib/api-types";
import {
  fetchNextSeasonCharts,
  fetchNextSeasonRating,
  nextSeasonKeys,
  type NextSeasonChartScore,
  type NextSeasonChartsResponse,
  type NextSeasonGroupKey,
  type NextSeasonItem,
  type NextSeasonRatingResponse,
} from "@/lib/next-season";

/**
 * 기록을 저장한 앞뒤의 다음 시즌 값 비교(D133). 두 시점의 서버 값을 나란히 두고 차이만 낸다. 점수 식은 쓰지 않는다.
 */
export interface SeasonState {
  total: number;
  tier: PlayerTierResponse | null;
  chartCount: number;
  /** 저장한 채보의 점수와 순위. 레이팅 대상이 아니거나 기록이 없으면 null */
  chart: NextSeasonChartScore | null;
}

/** before가 null이면 저장하기 전 값을 받지 못한 것이다. 이때는 지금 값만 보여 준다. */
export interface SeasonSaveChange {
  before: SeasonState | null;
  after: SeasonState;
}

/** 두 응답의 값 차이. 둘째 자리 값끼리 빼면 0.1 + 0.2 같은 오차가 남아 다시 맞춘다. */
export function seasonDiff(before: number, after: number): number {
  return Math.round((after - before) * 100) / 100;
}

function toState(rating: NextSeasonRatingResponse, charts: NextSeasonChartsResponse | null, chartId: number): SeasonState {
  return {
    total: rating.next.totalScore,
    tier: rating.next.tier,
    chartCount: rating.next.limit,
    chart: charts?.charts.find((c) => c.songDifficultyId === chartId) ?? null,
  };
}

/** 저장하기 전 값. 폼이 열릴 때 받아 둔 캐시만 읽는다. 저장을 늦추지 않으려고 여기서 새로 요청하지 않는다. */
export function cachedSeasonState(queryClient: QueryClient, userId: number, chartId: number, tier: number | null): SeasonState | null {
  const rating = queryClient.getQueryData<NextSeasonRatingResponse>(nextSeasonKeys.preview(userId));
  const charts = tier === null ? null : queryClient.getQueryData<NextSeasonChartsResponse>(nextSeasonKeys.charts(userId, tier));
  return rating && charts !== undefined ? toState(rating, charts, chartId) : null;
}

/** 저장한 뒤 값. 캐시가 이미 새로 받아졌으면 그대로 쓰고, 아니면 한 번 받는다. 실패하면 null. */
export async function loadSeasonState(queryClient: QueryClient, userId: number, chartId: number, tier: number | null): Promise<SeasonState | null> {
  try {
    const [rating, charts] = await Promise.all([
      queryClient.fetchQuery({ queryKey: nextSeasonKeys.preview(userId), queryFn: ({ signal }) => fetchNextSeasonRating(signal), staleTime: 30_000 }),
      tier === null
        ? null
        : queryClient.fetchQuery({ queryKey: nextSeasonKeys.charts(userId, tier), queryFn: ({ signal }) => fetchNextSeasonCharts(tier, signal), staleTime: 30_000 }),
    ]);
    return toState(rating, charts, chartId);
  } catch {
    return null;
  }
}

/** 가져오기 한 번으로 바뀐 곡. before가 null이면 목록에 새로 들어온 곡이다(목록 밖이던 때의 점수는 이 응답에 없다). */
export interface SeasonListRow {
  item: NextSeasonItem;
  group: NextSeasonGroupKey;
  before: number | null;
}

export interface SeasonListChange {
  totalBefore: number;
  totalAfter: number;
  tier: PlayerTierResponse | null;
  chartCount: number;
  rows: SeasonListRow[];
}

/** 가져오기 앞뒤의 목록 비교. 새로 들어왔거나 점수가 달라진 곡만 점수 높은 순으로 남긴다. */
export function seasonListChange(before: NextSeasonRatingResponse, after: NextSeasonRatingResponse): SeasonListChange {
  const old = new Map(before.groups.flatMap((g) => g.items).map((item) => [item.songDifficultyId, item.score]));
  const rows = after.groups
    .flatMap((g) => g.items.map((item) => ({ item, group: g.key, before: old.get(item.songDifficultyId) ?? null })))
    .filter((row) => row.before !== row.item.score)
    .sort((a, b) => b.item.score - a.item.score);
  return { totalBefore: before.next.totalScore, totalAfter: after.next.totalScore, tier: after.next.tier, chartCount: after.next.limit, rows };
}
