"use client";

import { useTranslations } from "next-intl";
import { ErrorRetry } from "@/components/ErrorRetry";
import { SONG_CARD, SONG_CARD_TITLE } from "@/components/song/card-style";
import { chartTierAttrs } from "@/lib/chart-tier";
import { formatScore } from "@/lib/format";
import { SEASON_GROUP_TITLES } from "@/lib/next-season";
import { useSeasonCharts } from "@/lib/use-season-rating";

/**
 * 곡 상세 `레이팅` 탭의 다음 시즌 모드(D133): 이 채보의 내 점수, 목록에서의 자리, 보더 점수.
 * 필요 달성률과 목표 시뮬레이션은 지금 시즌 식으로만 계산해서 준비 중으로 알린다.
 */
export function SeasonScoreCard({
  chartId,
  userId,
  tier,
  recorded,
}: {
  chartId: number;
  userId: number;
  /** 서열표의 기준 난이도. 미정이거나 서열표에 없으면 null */
  tier: number | null;
  /** 내 기록이 있는가 */
  recorded: boolean;
}) {
  const t = useTranslations();
  const query = useSeasonCharts(userId, tier);
  const mine = query.data?.charts.find((c) => c.songDifficultyId === chartId) ?? null;
  const row = (label: string, value: React.ReactNode) => (
    <div className="flex min-h-9 items-center justify-between gap-3 border-b border-row-line last:border-b-0">
      <dt className="shrink-0 text-[13px] text-fg-sub">{label}</dt>
      <dd className="min-w-0 text-right font-num text-sm font-bold text-fg">{value}</dd>
    </div>
  );
  return (
    <section aria-label={t("Season.scoreCardTitle")} className={`flex flex-col gap-2 ${SONG_CARD}`}>
      <h2 className={SONG_CARD_TITLE}>{t("Season.scoreCardTitle")}</h2>
      {tier === null ? (
        <p className="break-keep text-sm text-fg-sub">{t("Cutline.notRatedTierUndecided")}</p>
      ) : query.isError ? (
        <ErrorRetry onRetry={() => void query.refetch()} retrying={query.isFetching}>
          {t("NextSeason.loadFailed")}
        </ErrorRetry>
      ) : !query.data ? (
        <p className="text-sm text-fg-sub">{t("Common.loading")}</p>
      ) : mine ? (
        <dl>
          {row(
            t("Record.songScore"),
            <span {...chartTierAttrs(mine.score, query.data.chartCount)} className="tier-score text-lg">
              {formatScore(mine.score)}
            </span>,
          )}
          {row(t("Record.ratingList"), t(mine.inList ? "Season.rankInList" : "Season.outOfList", { group: t(SEASON_GROUP_TITLES[mine.group]), rank: mine.rank }))}
          {row(t("Cutline.lastScore"), mine.entryLine === null ? t("Cutline.groupNotFull") : formatScore(mine.entryLine))}
          {mine.gapToEntry !== null ? row(t("Season.gapLabel"), formatScore(mine.gapToEntry)) : null}
        </dl>
      ) : (
        <p className="break-keep text-sm text-fg-sub">{t(recorded ? "Cutline.notRatedExcluded" : "Season.noScoreYet")}</p>
      )}
      <p className="break-keep text-xs text-fg-dim">{t("Season.simulationPending")}</p>
    </section>
  );
}
