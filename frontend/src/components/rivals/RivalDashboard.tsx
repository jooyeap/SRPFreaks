"use client";

import { useQuery } from "@tanstack/react-query";
import { HelpTip } from "@/components/HelpTip";
import { ValueSwap } from "@/components/ValueSwap";
import { RivalBarChart } from "@/components/rivals/RivalBarChart";
import { RivalDotChart } from "@/components/rivals/RivalDotChart";
import { RivalRadarChart } from "@/components/rivals/RivalRadarChart";
import { Segment, TierChip } from "@/components/rivals/Segment";
import { ApiError } from "@/lib/api";
import type { RivalCompareRatingResponse } from "@/lib/api-types";
import { formatScore } from "@/lib/format";
import { dashboardKeys, DASH_CHARTS, type DashChart, fetchCompareSummary } from "@/lib/rival-dashboard";
import { formatScoreDiff } from "@/lib/rivals";
import { useTranslations } from "next-intl";

const CHART_LABEL_KEY = { bar: "chartBar", dot: "chartDot", radar: "chartRadar" } as const;

function signedSum(value: number): string {
  return formatScoreDiff(value)?.text ?? "–";
}

/**
 * 라이벌 대시보드(D67). 비교 화면 맨 위에서 두 사람이 모두 기록한 전체 곡을 요약한다.
 *
 * 구성은 카드 두 개다(2026-12-24 개정).
 *   1) 점수 비교: 나·티어 / 총점 차 / 상대·티어, 아래에 `승 무 패`
 *   2) `속성별 승패`: 막대 · 점 분포 · 레이더 전환. 막대 줄을 누르면 속성 상세로 간다
 * 우세·열세·접전 요약 카드와 `속성별 상세` 목록은 막대와 같은 값을 되풀이해서 뺐다.
 *
 * 승·무·패와 평균 달성률 차는 서버가 센 값을 그대로 쓴다(화면에서 다시 세지 않는다).
 * 승·무·패는 달성률 기준, 총점은 레이팅 점수 기준이라 순서가 다를 수 있다.
 * 이 설명은 승·무·패 옆 `?` 도움말에 있다.
 * 고른 차트는 주소(`?chart=`)로 부모가 쥔다.
 */
export function RivalDashboard({
  viewerId,
  targetId,
  rating,
  chart,
  onChartChange,
}: {
  viewerId: number;
  targetId: number;
  rating: RivalCompareRatingResponse;
  chart: DashChart;
  onChartChange: (chart: DashChart) => void;
}) {
  const t = useTranslations();
  const summary = useQuery({
    queryKey: dashboardKeys.summary(viewerId, targetId),
    queryFn: ({ signal }) => fetchCompareSummary(targetId, signal),
    retry: false,
  });

  if (summary.isPending) {
    return <p className="text-sm text-fg-sub">{t("Common.loading")}</p>;
  }
  if (summary.isError) {
    return <p role="alert" className="text-sm text-fg">{summary.error instanceof ApiError ? summary.error.message : t("Rival.loadFailed")}</p>;
  }
  const { totals, patterns, rateDistribution, closeMargin } = summary.data;
  const totalDiff = Math.round((rating.myTotalScore - rating.totalScore) * 100) / 100;

  return (
    <section aria-label={t("Rival.dashAria")} className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-line bg-card p-4 text-center">
        <div className="flex flex-col items-center gap-1">
          <span className="text-xs text-fg-dim">{t("Rival.me")}</span>
          <span data-tier={rating.myTier.key} className="tier-score font-num text-lg font-bold">{formatScore(rating.myTotalScore)}</span>
          <TierChip tier={rating.myTier} />
        </div>
        <div className="flex flex-col items-center gap-1">
          <span className="text-xs text-fg-dim">{t("Rival.totalDiff")}</span>
          <span className="font-num text-lg font-bold text-fg"><ValueSwap value={totalDiff}>{signedSum(totalDiff)}</ValueSwap></span>
        </div>
        <div className="flex min-w-0 flex-col items-center gap-1">
          <span className="max-w-full truncate text-xs text-fg-dim">{rating.nickname}</span>
          <span data-tier={rating.tier.key} className="tier-score font-num text-lg font-bold">{formatScore(rating.totalScore)}</span>
          <TierChip tier={rating.tier} />
        </div>
        <p className="col-span-3 font-num text-sm font-bold text-fg">
          {t("Rival.wltLine", { wins: totals.wins, ties: totals.ties, losses: totals.losses })}
          <HelpTip title={t("Rival.judgeHelpTitle")} body={t("Rival.judgeNote")} ariaLabel={t("Rival.judgeHelpAria")} />
        </p>
      </div>

      <section aria-label={t("Rival.chartAria")} className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-3">
        {/* `누르면 상세`와 막대 읽는 법은 막대에서만 맞는 말이라 다른 차트에서는 보이지 않는다 */}
        <div className="flex items-center gap-1.5">
          <h2 className="text-sm font-bold text-fg">{t("Rival.chartTitle")}</h2>
          {chart === "bar" ? (
            <>
              <span className="text-xs text-fg-sub">{t("Rival.chartHint")}</span>
              <HelpTip title={t("Rival.barHelpTitle")} body={t("Rival.barLegend")} ariaLabel={t("Rival.barHelpAria")} />
            </>
          ) : null}
        </div>
        <Segment<DashChart>
          tall
          label={t("Rival.chartAria")}
          items={DASH_CHARTS.map((value) => ({ value, text: t(`Rival.${CHART_LABEL_KEY[value]}`) }))}
          value={chart}
          onChange={onChartChange}
        />
        {chart === "bar" ? (
          <RivalBarChart patterns={patterns} targetId={targetId} />
        ) : chart === "dot" ? (
          <RivalDotChart patterns={patterns} distribution={rateDistribution} closeMargin={closeMargin} />
        ) : (
          <RivalRadarChart patterns={patterns} />
        )}
      </section>
    </section>
  );
}
