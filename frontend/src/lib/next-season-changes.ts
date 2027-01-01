import type { Translator } from "@/i18n/translator";
import { apiFetch } from "@/lib/api";
import type { PageResponse, TierChangeResponse } from "@/lib/api-types";
import { nextSeasonKeys } from "@/lib/next-season";
import type { TableEntryUpdateBody } from "@/lib/table-entry-admin";
import type { MergedTierChange } from "@/lib/tier-changes";
import type { DifficultyType, InstrumentPart } from "@/lib/types";

/**
 * 다음 시즌에 바뀔 난이도·속성·추천도·레이팅 반영(D135). 조회는 테스터와 ADMIN 이상, 입력은 ADMIN 이상이다(서버가 다시 검사한다).
 * 줄 모양은 서열표 변경(TierChangeResponse)에 레이팅 반영을 더한 것이고, 전 = 지금 값, 후 = 다음 시즌 값이다. 바꾼 사람은 오지 않는다.
 */
export interface NextSeasonChange extends TierChangeResponse {
  beforeRatingEnabled: boolean;
  afterRatingEnabled: boolean;
}

/** 목록 필터. 앞은 주소(`?filter=`)에 쓰는 값, api는 서버 값이다. */
export const CHANGE_FILTERS = [
  { param: "all", api: "ALL", count: "all", labelKey: "NextSeasonChanges.filterAll" },
  { param: "tier", api: "TIER", count: "tier", labelKey: "NextSeasonChanges.filterTier" },
  { param: "pattern", api: "PATTERN", count: "pattern", labelKey: "NextSeasonChanges.filterPattern" },
  { param: "mine", api: "MINE", count: "mine", labelKey: "NextSeasonChanges.filterMine" },
] as const;
export type ChangeFilter = (typeof CHANGE_FILTERS)[number]["param"];

/** 주소 값 → 필터. 모르는 값이면 전체다. */
export function changeFilterFromParam(param: string | null): ChangeFilter {
  return CHANGE_FILTERS.find((filter) => filter.param === param)?.param ?? "all";
}

export interface NextSeasonChangeCounts {
  all: number;
  tier: number;
  pattern: number;
  mine: number;
}

/** 채보 찾기의 채보 하나. inTable이 false면 서열표에 없어 바꿀 수 없다(레이팅 반영도 null이다). changed가 false면 next* 는 지금 값과 같다. */
export interface NextSeasonChart {
  songDifficultyId: number;
  part: InstrumentPart;
  difficulty: DifficultyType;
  level: number;
  inTable: boolean;
  tier: number | null;
  pattern: string | null;
  changed: boolean;
  nextTier: number | null;
  nextPattern: string | null;
  recommend: string | null;
  nextRecommend: string | null;
  ratingEnabled: boolean | null;
  nextRatingEnabled: boolean | null;
}
export interface NextSeasonSong {
  songId: number;
  title: string;
  charts: NextSeasonChart[];
}

/** 값 창이 고치는 채보: 지금 값과 다음 시즌 값. changed면 이미 넣어 둔 변경이 있다(`지금 값으로`를 보인다). */
export type NextSeasonTarget = Omit<NextSeasonChart, "inTable"> & { title: string };

/**
 * 모두 다음 시즌 키(["skill", 유저, "next-season"]) 아래에 둔다. 변경을 저장하면 점수까지 한 번에 새로 받고,
 * 지금 시즌의 서열표 키(["difficulty-tables"])와는 섞이지 않는다.
 */
export const nextSeasonChangeKeys = {
  all: (viewerId: number) => [...nextSeasonKeys.preview(viewerId), "changes"] as const,
  counts: (viewerId: number) => [...nextSeasonChangeKeys.all(viewerId), "counts"] as const,
  list: (viewerId: number, filter: ChangeFilter) => [...nextSeasonChangeKeys.all(viewerId), "list", filter] as const,
  song: (viewerId: number, songId: number) => [...nextSeasonChangeKeys.all(viewerId), "song", songId] as const,
  search: (viewerId: number, q: string) => [...nextSeasonChangeKeys.all(viewerId), "search", q] as const,
};

const LIST_SIZE = 30;
const SEARCH_SIZE = 10;

export function fetchNextSeasonChanges(filter: ChangeFilter, page: number, signal?: AbortSignal): Promise<PageResponse<NextSeasonChange>> {
  const api = CHANGE_FILTERS.find((x) => x.param === filter)?.api ?? "ALL";
  return apiFetch("/next-season-changes", { query: { filter: api, page, size: LIST_SIZE }, signal });
}

/** 한 곡의 변경(곡 상세). 한 곡의 채보는 많아야 여덟 개라 한 쪽으로 충분하다. */
export function fetchNextSeasonChangesOfSong(songId: number, signal?: AbortSignal): Promise<PageResponse<NextSeasonChange>> {
  return apiFetch("/next-season-changes", { query: { songId, size: LIST_SIZE }, signal });
}

export function fetchNextSeasonChangeCounts(signal?: AbortSignal): Promise<NextSeasonChangeCounts> {
  return apiFetch("/next-season-changes/counts", { signal });
}

export function searchNextSeasonCharts(q: string, page: number, signal?: AbortSignal): Promise<PageResponse<NextSeasonSong>> {
  return apiFetch("/admin/next-season-changes/charts", { query: { q, page, size: SEARCH_SIZE }, signal });
}

/** 네 값을 모두 보낸다. 지금 값과 같은 필드는 서버가 `바꾸지 않음`으로 둔다. */
export function saveNextSeasonChange(songDifficultyId: number, body: TableEntryUpdateBody): Promise<NextSeasonChart> {
  return apiFetch(`/admin/next-season-changes/${songDifficultyId}`, { method: "PUT", body });
}

export function cancelNextSeasonChange(songDifficultyId: number): Promise<void> {
  return apiFetch(`/admin/next-season-changes/${songDifficultyId}`, { method: "DELETE" });
}

/** 변경 한 줄 → 값 창의 대상 */
export function targetOfChange(row: NextSeasonChange): NextSeasonTarget {
  return {
    songDifficultyId: row.songDifficultyId,
    title: row.title,
    part: row.part,
    difficulty: row.difficulty,
    level: row.level,
    tier: row.beforeTier,
    pattern: row.beforePattern,
    changed: true,
    nextTier: row.afterTier,
    nextPattern: row.afterPattern,
    recommend: row.beforeRecommend,
    nextRecommend: row.afterRecommend,
    ratingEnabled: row.beforeRatingEnabled,
    nextRatingEnabled: row.afterRatingEnabled,
  };
}

/** 공용 줄(TierChangeRow)이 읽는 모양. 같은 값이면 한 칸이라 `전 → 후`를 쓰지 않는다. */
export function asMergedChange(row: NextSeasonChange): MergedTierChange {
  const flow = <T,>(before: T, after: T): T[] => (before === after ? [after] : [before, after]);
  return {
    latest: row,
    created: false,
    tiers: flow(row.beforeTier, row.afterTier),
    patterns: flow(row.beforePattern, row.afterPattern),
    recommends: flow(row.beforeRecommend, row.afterRecommend),
    ratings: flow(row.beforeRatingEnabled, row.afterRatingEnabled),
  };
}

export interface ChangeMark {
  /** 화면에 보이는 짧은 표시(`▼ 0.1`) */
  text: string;
  /** 읽어 주는 글(`0.1 내려감`). 화살표는 읽는 프로그램마다 다르게 읽혀 글자로 바꾼다 */
  label: string;
}

/** 줄 오른쪽 위의 표시: 난이도가 바뀌면 얼마나 움직였는지, 미정이 얽히면 `정해짐`/`미정`, 아니면 속성 > 추천도 > 레이팅 반영 가운데 바뀐 것 하나. */
export function changeMark(row: Pick<NextSeasonChange, "beforeTier" | "afterTier" | "beforePattern" | "afterPattern" | "beforeRecommend" | "afterRecommend">, t: Translator): ChangeMark {
  const { beforeTier, afterTier } = row;
  const same = (text: string) => ({ text, label: text });
  if (beforeTier === afterTier) {
    if (row.beforePattern !== row.afterPattern) return same(t("NextSeasonChanges.markPattern"));
    return same(row.beforeRecommend !== row.afterRecommend ? t("NextSeasonChanges.markRecommend") : t("NextSeasonChanges.markRating"));
  }
  if (beforeTier === null) return same(t("NextSeasonChanges.markDecided"));
  if (afterTier === null) return same(t("NextSeasonChanges.markUndecided"));
  // 0.1 단위 정수로 바꿔 뺀다(5.8 − 5.7이 0.0999…가 되지 않게)
  const steps = Math.round(afterTier * 10) - Math.round(beforeTier * 10);
  const value = (Math.abs(steps) / 10).toFixed(1);
  return steps > 0
    ? { text: `▲ ${value}`, label: t("NextSeasonChanges.markUp", { value }) }
    : { text: `▼ ${value}`, label: t("NextSeasonChanges.markDown", { value }) };
}
