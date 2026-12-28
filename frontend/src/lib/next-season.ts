import type { MessageKey } from "@/i18n/translator";
import { apiFetch } from "@/lib/api";
import type { PlayerTierResponse, SkillEntryResponse } from "@/lib/api-types";
import { MINUS } from "@/lib/format";

/**
 * 다음 시즌 레이팅 미리보기(D131, ROOT·ADMIN, GET /admin/next-season-rating).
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

/** 앞부분이 "skill"이라 기록을 저장·수정·삭제하면 내 레이팅과 함께 새로 받는다(records.ts). */
export const nextSeasonKeys = {
  preview: (viewerId: number) => ["skill", viewerId, "next-season"] as const,
};

export function fetchNextSeasonRating(signal?: AbortSignal): Promise<NextSeasonRatingResponse> {
  return apiFetch<NextSeasonRatingResponse>("/admin/next-season-rating", { signal });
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
