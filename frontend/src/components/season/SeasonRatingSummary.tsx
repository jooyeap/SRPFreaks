import { RatingSummaryCard } from "@/components/rating/RatingSummary";
import type { NextSeasonGroupKey, NextSeasonRatingResponse } from "@/lib/next-season";

/**
 * 레이팅 카드의 다음 시즌 값(홈·마이페이지, D133). 모양은 지금 카드와 같다.
 * 소계는 2개다: 단일과 복합(단일)은 정원만 따로이고 여기서는 한 값으로 더해 보인다(아래 목록은 구역별 합산 그대로).
 */
export function SeasonRatingSummary({ data }: { data: NextSeasonRatingResponse }) {
  const sum = (...keys: NextSeasonGroupKey[]) => data.groups.filter((g) => keys.includes(g.key)).reduce((total, g) => total + g.score, 0);
  return (
    <RatingSummaryCard
      totalScore={data.next.totalScore}
      tier={data.next.tier}
      parts={[
        { labelKey: "Rating.labelSingles", score: sum("SINGLE", "COMPOSITE_SINGLE") },
        { labelKey: "Rating.labelOther", score: sum("OTHER") },
      ]}
    />
  );
}
