import { RatingSummaryCard } from "@/components/rating/RatingSummary";
import type { NextSeasonGroupKey, NextSeasonRatingResponse } from "@/lib/next-season";

const PART_LABELS = {
  SINGLE: "Rating.labelSingle",
  COMPOSITE_SINGLE: "Rating.labelCompositeSingle",
  OTHER: "Rating.labelOther",
} as const satisfies Record<NextSeasonGroupKey, string>;

/** 레이팅 카드의 다음 시즌 값(홈·마이페이지, D133). 모양은 지금 카드와 같고 소계만 3개다. */
export function SeasonRatingSummary({ data }: { data: NextSeasonRatingResponse }) {
  return (
    <RatingSummaryCard
      totalScore={data.next.totalScore}
      tier={data.next.tier}
      parts={data.groups.map((g) => ({ labelKey: PART_LABELS[g.key], score: g.score }))}
    />
  );
}
