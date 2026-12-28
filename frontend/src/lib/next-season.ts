import type { MessageKey } from "@/i18n/translator";
import { apiFetch } from "@/lib/api";
import type { PageResponse, PlayerTierResponse, SkillEntryResponse } from "@/lib/api-types";
import { MINUS } from "@/lib/format";

/**
 * 다음 시즌 레이팅 미리보기(D131, 테스터와 ADMIN 이상, GET /next-season-rating).
 * 점수·차이·보상은 모두 서버가 계산한 값이다. 화면은 다시 계산하지 않고 문구만 만든다.
 */
export type NextSeasonGroupKey = "SINGLE" | "COMPOSITE_SINGLE" | "OTHER";
export type NextSeasonRewardKind = "S" | "S_PLUS" | "SS" | "FC" | "EXC" | "BELOW_A";

export interface NextSeasonReward {
  kind: NextSeasonRewardKind;
  points: number;
}

/** 목록의 한 채보. 앞쪽 필드는 레이팅 목록 항목과 같다. rank·score는 다음 시즌 값이고 currentScore가 지금 점수다. */
export interface NextSeasonItem extends Omit<SkillEntryResponse, "value"> {
  baseRate: number; // 기본 점수에 쓴 달성률(80까지)
  base: number;
  overRate: number; // 초과 점수에 쓴 달성률(15까지)
  over: number;
  rewards: NextSeasonReward[];
  reward: number;
  floored: boolean; // 합이 음수라 0점으로 올렸다
  currentScore: number;
  currentScaled: number; // 지금 점수의 80%
  diff: number; // score − currentScaled
  inCurrentList: boolean; // false면 `새로 포함`
}

export interface NextSeasonGroup {
  key: NextSeasonGroupKey;
  limit: number;
  chartCount: number;
  score: number;
  items: NextSeasonItem[];
}

export interface NextSeasonSummary {
  totalScore: number;
  tier: PlayerTierResponse | null;
  chartCount: number;
  limit: number;
}

/** 계산 내역 문구에 들어가는 숫자. 규칙이 바뀌어도 화면을 고치지 않게 서버가 내려 준다. */
export interface NextSeasonRules {
  baseMultiplier: number;
  capRate: number;
  overMultiplier: number;
  comparePercent: number;
}

export interface NextSeasonRatingResponse {
  current: NextSeasonSummary;
  next: NextSeasonSummary;
  totalDiff: number;
  rules: NextSeasonRules;
  groups: NextSeasonGroup[];
}

/** 테스터 목록 한 줄(GET /next-season-rating/testers, D132 개정). 정렬과 순위는 서버가 정한다. */
export interface NextSeasonTester {
  rank: number;
  userId: number;
  nickname: string | null;
  currentScore: number;
  nextScore: number;
  nextTier: PlayerTierResponse | null;
  chartCount: number;
  limit: number;
  lackCount: number; // 정원에서 모자란 곡 수
  totalDiff: number;
  me: boolean;
}

/** 테스터 한 사람의 점수와 목록. rating은 본인용 미리보기와 같은 모양이다. */
export interface NextSeasonTesterDetail {
  userId: number;
  nickname: string | null;
  rating: NextSeasonRatingResponse;
}

/** 앞부분이 "skill"이라 기록을 저장·수정·삭제하면 내 레이팅과 함께 새로 받는다(records.ts). */
export const nextSeasonKeys = {
  preview: (viewerId: number) => ["skill", viewerId, "next-season"] as const,
  // 내 기록을 바꾸면 목록의 내 줄도 바뀌므로 같은 앞부분을 쓴다
  testers: (viewerId: number, page: number) => ["skill", viewerId, "next-season", "testers", page] as const,
  tester: (viewerId: number, userId: number) => ["skill", viewerId, "next-season", "tester", userId] as const,
};

export function fetchNextSeasonRating(signal?: AbortSignal): Promise<NextSeasonRatingResponse> {
  return apiFetch<NextSeasonRatingResponse>("/next-season-rating", { signal });
}

export const TESTERS_PAGE_SIZE = 20;

export function fetchNextSeasonTesters(page: number, signal?: AbortSignal): Promise<PageResponse<NextSeasonTester>> {
  return apiFetch<PageResponse<NextSeasonTester>>("/next-season-rating/testers", { query: { page, size: TESTERS_PAGE_SIZE }, signal });
}

export function fetchNextSeasonTester(userId: number, signal?: AbortSignal): Promise<NextSeasonTesterDetail> {
  return apiFetch<NextSeasonTesterDetail>(`/next-season-rating/testers/${userId}`, { signal });
}

/**
 * 화면의 어디를 보고 있는가. 주소 쿼리에 그대로 남겨 새로고침과 뒤로 가기가 같은 자리를 연다.
 * userId가 있으면 그 테스터의 상세이고, page는 테스터 목록의 쪽(0부터)이다.
 */
export interface NextSeasonPlace {
  view: "mine" | "testers";
  userId: number | null;
  page: number;
  tab: NextSeasonTab;
}

const POSITIVE = /^[1-9]\d{0,14}$/;
const positive = (value: string | null) => (value !== null && POSITIVE.test(value) ? Number(value) : null);

/** 주소 쿼리 → 자리. 이상한 값은 기본값으로 읽고, 본인을 가리키면 내 점수로 읽는다. */
export function placeFromParams(params: { get(name: string): string | null }, viewerId: number): NextSeasonPlace {
  const tab = tabFromParam(params.get("group"));
  const userId = positive(params.get("user"));
  if (params.get("view") !== "testers" || userId === viewerId) {
    return { view: "mine", userId: null, page: 0, tab };
  }
  return { view: "testers", userId, page: (positive(params.get("page")) ?? 1) - 1, tab };
}

/** 자리 → 주소. 기본값은 적지 않아 주소를 짧게 둔다. */
export function nextSeasonHref(place: Partial<NextSeasonPlace>): string {
  const params = new URLSearchParams();
  if (place.view === "testers") {
    params.set("view", "testers");
    if (place.page) params.set("page", String(place.page + 1));
    if (place.userId) params.set("user", String(place.userId));
  }
  if (place.tab && place.tab !== "single") params.set("group", place.tab);
  const query = params.toString();
  return query ? `/next-season?${query}` : "/next-season";
}

/** 그룹의 화면 이름. 정원과 부족한 곡 수는 이 세 그룹으로 따로 센다. */
export const NEXT_SEASON_GROUP_LABELS: Record<NextSeasonGroupKey, MessageKey> = {
  SINGLE: "NextSeason.groupSingle",
  COMPOSITE_SINGLE: "NextSeason.groupCompositeSingle",
  OTHER: "NextSeason.groupOther",
};

export type NextSeasonTab = "single" | "other";

/**
 * 목록 탭. 단일과 복합(단일)은 계산은 따로 하지만 화면에서는 한 목록으로 묶는다.
 * param 값은 주소(`?group=`)에 남아 곡 상세를 보고 뒤로 와도 고른 탭이 유지된다.
 */
export const NEXT_SEASON_TABS: readonly { param: NextSeasonTab; labelKey: MessageKey; groups: readonly NextSeasonGroupKey[] }[] = [
  { param: "single", labelKey: "NextSeason.tabSingle", groups: ["SINGLE", "COMPOSITE_SINGLE"] },
  { param: "other", labelKey: "NextSeason.groupOther", groups: ["OTHER"] },
];

/** 주소 값 → 탭. 모르는 값이면 첫 탭이다. */
export function tabFromParam(param: string | null): NextSeasonTab {
  return NEXT_SEASON_TABS.find((tab) => tab.param === param)?.param ?? "single";
}

/** 탭에 든 그룹들의 채보를 점수 높은 순 한 목록으로 합친다. 같은 점수는 서버와 같이 채보 id가 작은 쪽이 먼저다. */
export function mergeItems(groups: readonly NextSeasonGroup[]): NextSeasonItem[] {
  return groups.flatMap((g) => g.items).sort((a, b) => b.score - a.score || a.songDifficultyId - b.songDifficultyId);
}

/** 보상 한 줄의 글자(`S+ 3`, `A 미만 −6`). 단계 이름은 두 언어가 같아 번역하지 않는다. */
export function rewardText({ kind, points }: NextSeasonReward, belowA: string): string {
  const name = kind === "BELOW_A" ? belowA : kind === "S_PLUS" ? "S+" : kind;
  return `${name} ${points < 0 ? `${MINUS}${Math.abs(points)}` : points}`;
}
