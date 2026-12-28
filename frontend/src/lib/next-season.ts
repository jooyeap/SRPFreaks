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

/** 주소에 쓰는 그룹 값(`?group=`). 곡 상세를 보고 뒤로 와도 고른 그룹이 남는다. */
export const NEXT_SEASON_GROUPS: readonly { key: NextSeasonGroupKey; param: string; labelKey: MessageKey }[] = [
  { key: "SINGLE", param: "single", labelKey: "NextSeason.groupSingle" },
  { key: "COMPOSITE_SINGLE", param: "composite", labelKey: "NextSeason.groupCompositeSingle" },
  { key: "OTHER", param: "other", labelKey: "NextSeason.groupOther" },
];

/** 주소 값 → 그룹. 모르는 값이면 첫 그룹(단일)이다. */
export function groupFromParam(param: string | null): NextSeasonGroupKey {
  return NEXT_SEASON_GROUPS.find((g) => g.param === param)?.key ?? "SINGLE";
}

/** 보상 한 줄의 글자(`S+ 3`, `A 미만 −6`). 단계 이름은 두 언어가 같아 번역하지 않는다. */
export function rewardText({ kind, points }: NextSeasonReward, belowA: string): string {
  const name = kind === "BELOW_A" ? belowA : kind === "S_PLUS" ? "S+" : kind;
  return `${name} ${points < 0 ? `${MINUS}${Math.abs(points)}` : points}`;
}
