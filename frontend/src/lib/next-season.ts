import type { MessageKey } from "@/i18n/translator";
import { apiFetch } from "@/lib/api";
import type { PageResponse, PlayerTierResponse, SkillEntryResponse } from "@/lib/api-types";
import { MINUS } from "@/lib/format";
import { changeFilterFromParam, type ChangeFilter } from "@/lib/next-season-changes";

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
  // 지금은 레이팅 대상이 아닌 채보(다음 시즌에 난이도나 속성이 생기거나 레이팅 반영이 켜짐, D135)면 아래 셋이 null이다
  currentScore: number | null;
  currentScaled: number | null; // 지금 점수의 80%
  diff: number | null; // score − currentScaled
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

/** 목록 바로 다음 순위의 후보곡(GET /next-season-rating/candidates, D133). entryLine이 null이면 목록이 덜 차 후보곡이 없다. */
export interface NextSeasonCandidateGroup {
  key: NextSeasonGroupKey;
  limit: number;
  entryLine: number | null;
  items: { entry: NextSeasonItem; gapToEntry: number }[];
}
export interface NextSeasonCandidatesResponse {
  chartCount: number; // 점수 색의 기준 곡 수(50)
  groups: NextSeasonCandidateGroup[];
}

/** 채보 하나의 다음 시즌 점수(GET /next-season-rating/charts?tier=). 기록이 있고 레이팅 대상인 채보만 온다. */
export interface NextSeasonChartScore {
  songDifficultyId: number;
  score: number;
  group: NextSeasonGroupKey;
  limit: number;
  rank: number; // 그룹 안 전체 순위. 목록 밖이어도 이어서 센다
  inList: boolean;
  entryLine: number | null; // 목록이 덜 찼으면 null
  gapToEntry: number | null; // 목록 안이면 null
}
export interface NextSeasonChartsResponse {
  chartCount: number;
  charts: NextSeasonChartScore[];
}

/** 입력 중인 달성률을 저장하면 어떻게 되는지(GET /next-season-rating/preview). 저장하지 않는다. 대상이 아니면 score가 null이다. */
export interface NextSeasonPreviewResponse {
  notRatedReason: string | null;
  chartCount: number;
  score: number | null;
  group: NextSeasonGroupKey | null;
  limit: number;
  rank: number;
  inList: boolean;
  entered: boolean;
  totalBefore: number | null;
  totalAfter: number | null;
  change: number | null;
  currentRate: number | null;
}

/** 앞부분이 "skill"이라 기록을 저장·수정·삭제하면 내 레이팅과 함께 새로 받는다(records.ts). */
export const nextSeasonKeys = {
  preview: (viewerId: number) => ["skill", viewerId, "next-season"] as const,
  // 내 기록을 바꾸면 목록의 내 줄도 바뀌므로 같은 앞부분을 쓴다
  testers: (viewerId: number, page: number) => ["skill", viewerId, "next-season", "testers", page] as const,
  tester: (viewerId: number, userId: number) => ["skill", viewerId, "next-season", "tester", userId] as const,
  candidates: (viewerId: number) => ["skill", viewerId, "next-season", "candidates"] as const,
  charts: (viewerId: number, tier: number) => ["skill", viewerId, "next-season", "charts", tier] as const,
  recordPreview: (viewerId: number, chartId: number, rate: number, fullCombo: boolean) =>
    ["skill", viewerId, "next-season", "record-preview", chartId, rate, fullCombo] as const,
};

export function fetchNextSeasonRating(signal?: AbortSignal): Promise<NextSeasonRatingResponse> {
  return apiFetch<NextSeasonRatingResponse>("/next-season-rating", { signal });
}

export function fetchNextSeasonCandidates(signal?: AbortSignal): Promise<NextSeasonCandidatesResponse> {
  return apiFetch<NextSeasonCandidatesResponse>("/next-season-rating/candidates", { signal });
}

export function fetchNextSeasonCharts(tier: number, signal?: AbortSignal): Promise<NextSeasonChartsResponse> {
  return apiFetch<NextSeasonChartsResponse>("/next-season-rating/charts", { query: { tier }, signal });
}

export function fetchNextSeasonPreview(songDifficultyId: number, rate: number, fullCombo: boolean, signal?: AbortSignal): Promise<NextSeasonPreviewResponse> {
  return apiFetch<NextSeasonPreviewResponse>("/next-season-rating/preview", {
    query: { songDifficultyId, achievement: rate.toFixed(2), fullCombo: String(fullCombo) },
    signal,
  });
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
 * userId가 있으면 그 테스터의 상세이고, page는 테스터 목록의 쪽(0부터), filter는 변경 목록(D135)의 필터다.
 */
export interface NextSeasonPlace {
  view: "mine" | "testers" | "changes";
  userId: number | null;
  page: number;
  tab: NextSeasonTab;
  filter: ChangeFilter;
}

const POSITIVE = /^[1-9]\d{0,14}$/;
const positive = (value: string | null) => (value !== null && POSITIVE.test(value) ? Number(value) : null);

/** 주소 쿼리 → 자리. 이상한 값은 기본값으로 읽고, 본인을 가리키면 내 점수로 읽는다. */
export function placeFromParams(params: { get(name: string): string | null }, viewerId: number): NextSeasonPlace {
  const tab = tabFromParam(params.get("group"));
  const filter = changeFilterFromParam(params.get("filter"));
  if (params.get("view") === "changes") {
    return { view: "changes", userId: null, page: 0, tab, filter };
  }
  const userId = positive(params.get("user"));
  if (params.get("view") !== "testers" || userId === viewerId) {
    return { view: "mine", userId: null, page: 0, tab, filter: "all" };
  }
  return { view: "testers", userId, page: (positive(params.get("page")) ?? 1) - 1, tab, filter: "all" };
}

/** 자리 → 주소. 기본값은 적지 않아 주소를 짧게 둔다. */
export function nextSeasonHref(place: Partial<NextSeasonPlace>): string {
  const params = new URLSearchParams();
  if (place.view === "testers") {
    params.set("view", "testers");
    if (place.page) params.set("page", String(place.page + 1));
    if (place.userId) params.set("user", String(place.userId));
  }
  if (place.view === "changes") {
    params.set("view", "changes");
    if (place.filter && place.filter !== "all") params.set("filter", place.filter);
    return `/next-season?${params.toString()}`;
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

/** 다음 시즌 모드(D133)의 구역 이름. 지금 화면의 이름을 그대로 쓴다(미리보기의 `그 외`와 다르다). */
export const SEASON_GROUP_TITLES = {
  SINGLE: "Chart.patternSingle",
  COMPOSITE_SINGLE: "Chart.patternCompoundSingle",
  OTHER: "Rating.groupOther",
} as const satisfies Record<NextSeasonGroupKey, MessageKey>;

/**
 * 상단 카드와 카드 이미지의 두 칸(D133): 단일과 복합(단일)을 한 칸으로 더한다. 정원이 따로인 것은 아래 목록에서만 나눠 보인다.
 */
export const SEASON_SUMMARY_PARTS = {
  single: { labelKey: "Rating.groupSingles", groups: ["SINGLE", "COMPOSITE_SINGLE"] },
  other: { labelKey: "Rating.groupOther", groups: ["OTHER"] },
} as const satisfies Record<string, { labelKey: MessageKey; groups: readonly NextSeasonGroupKey[] }>;

export interface SeasonSummaryPart {
  key: keyof typeof SEASON_SUMMARY_PARTS;
  score: number;
  /** 채운 곡 수와 정원 */
  count: number;
  limit: number;
}

/** 두 칸의 값. 서버가 준 그룹 값을 더하기만 한다. */
export function seasonSummaryParts(groups: readonly NextSeasonGroup[]): SeasonSummaryPart[] {
  return (["single", "other"] as const).map((key) => {
    const keys: readonly NextSeasonGroupKey[] = SEASON_SUMMARY_PARTS[key].groups;
    const mine = groups.filter((group) => keys.includes(group.key));
    const sum = (of: (group: NextSeasonGroup) => number) => mine.reduce((total, group) => total + of(group), 0);
    return { key, score: sum((g) => g.score), count: sum((g) => g.items.length), limit: sum((g) => g.limit) };
  });
}

export type NextSeasonTab = "single" | "other";

/**
 * 목록 탭. 단일과 복합(단일)은 한 탭에 두고, 그 안에서 그룹마다 목록을 나눈다.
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

/** 보상 한 줄의 글자(`S+ 3`, `A 미만 −6`). 단계 이름은 두 언어가 같아 번역하지 않는다. */
export function rewardText({ kind, points }: NextSeasonReward, belowA: string): string {
  const name = kind === "BELOW_A" ? belowA : kind === "S_PLUS" ? "S+" : kind;
  return `${name} ${points < 0 ? `${MINUS}${Math.abs(points)}` : points}`;
}
