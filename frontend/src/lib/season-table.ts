import { queryOptions } from "@tanstack/react-query";
import { ApiError, apiFetch } from "@/lib/api";
import type { PageResponse, TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import { allGroupsKey, fetchAllTierGroups } from "@/lib/difficulty-table";
import { nextSeasonKeys } from "@/lib/next-season";
import { leaveSeasonMode } from "@/lib/season-mode";

/**
 * 서열표 전체 묶음을 읽는 화면(서열표·폴더·곡 상세·홈)이 모두 쓰는 한 곳(D135).
 * 다음 시즌 모드면 바뀔 값으로 묶은 서열표를 테스터 전용 API에서, 아니면 지금 서열표를 그대로 읽는다.
 * 키가 서로 달라(다음 시즌 키는 유저 번호가 든 ["skill", …] 아래) 모드를 끄면 바로 지금 값이 보인다.
 */
export function tierGroupsOptions(seasonOn: boolean, userId: number, tableId: number | null) {
  return queryOptions({
    queryKey: seasonOn ? seasonGroupsKey(userId) : allGroupsKey(userId, tableId ?? 0),
    queryFn: ({ signal }): Promise<TierGroupResponse[]> => (seasonOn ? leaveIfForbidden(fetchSeasonTierGroups(signal)) : fetchAllTierGroups(tableId ?? 0, signal)),
    enabled: tableId !== null,
  });
}

/** 403이면 그 사이 테스터가 해제된 것이라 모드를 끈다(useSeasonRating과 같은 규칙). 화면이 지금 시즌으로 돌아간다. */
async function leaveIfForbidden<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) leaveSeasonMode();
    throw error;
  }
}

export const seasonGroupsKey = (userId: number) => [...nextSeasonKeys.preview(userId), "table"] as const;

/** 서버의 묶음 하나. group은 지금 서열표와 같은 모양이고, 바뀐 채보의 지금 값은 changes로 따로 온다. */
export interface SeasonTierGroupResponse {
  group: TierGroupResponse;
  incoming: number;
  outgoing: number;
  changes: { songDifficultyId: number; nowTier: number | null; nowPattern: string | null; nowRecommend: string | null; nowRatingEnabled: boolean }[];
}

const GROUPS_PER_REQUEST = 20;
const MAX_PAGES = 10;

/** 모든 묶음을 이어 받아, 화면이 쓰는 묶음 모양에 들어오고 나간 수와 바뀐 채보의 지금 값을 붙인다. */
export async function fetchSeasonTierGroups(signal?: AbortSignal): Promise<TierGroupResponse[]> {
  const groups: TierGroupResponse[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await apiFetch<PageResponse<SeasonTierGroupResponse>>("/next-season-table/entries", { query: { page, size: GROUPS_PER_REQUEST }, signal });
    groups.push(...result.content.map(toTierGroup));
    if (page + 1 >= result.totalPages) break;
  }
  return groups;
}

export function toTierGroup({ group, incoming, outgoing, changes }: SeasonTierGroupResponse): TierGroupResponse {
  const nowOf = new Map(
    changes.map((change) => [
      change.songDifficultyId,
      { tier: change.nowTier, pattern: change.nowPattern, recommend: change.nowRecommend, ratingEnabled: change.nowRatingEnabled },
    ]),
  );
  return {
    ...group,
    seasonMoves: { incoming, outgoing },
    entries: group.entries.map((entry) => {
      const now = nowOf.get(entry.songDifficultyId);
      return now ? { ...entry, now } : entry;
    }),
  };
}

/**
 * 지금 시즌의 값(서열표 값 수정 창의 `지금 시즌` 쪽). 다음 시즌 모드에서는 서열표가 바뀐 값으로 와서 그대로 폼에 넣으면
 * 다음 시즌 값이 지금 서열표에 저장된다. 그래서 지금 값으로 되돌려 넣는다.
 */
export function currentTableValues(tier: number | null, entry: TableEntryResponse): { tier: number | null; entry: TableEntryResponse } {
  if (!entry.now) return { tier, entry };
  const { tier: nowTier, ...values } = entry.now;
  return { tier: nowTier, entry: { ...entry, ...values } };
}
