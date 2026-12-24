"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BACK_BUTTON_CLASS, BackArrow } from "@/components/BackArrow";
import { BackLink } from "@/components/BackLink";
import { Pager } from "@/components/Pager";
import { ApiError } from "@/lib/api";
import type { RivalChartRow, RivalRatingRow, RivalResult } from "@/lib/api-types";
import { formatRate } from "@/lib/format";
import { ChartLine } from "@/components/table/ChartLine";
import { useJackets } from "@/lib/jackets";
import { CatchUpSection } from "@/components/rivals/CatchUpSection";
import { RivalDashboard } from "@/components/rivals/RivalDashboard";
import { RateDiffChip } from "@/components/rivals/RateDiffChip";
import { CompareScoreAside } from "@/components/rivals/CompareScoreAside";
import { Segment } from "@/components/rivals/Segment";
import { DEFAULT_CHART, DEFAULT_COMPARE_VIEW, type CompareView, type DashChart } from "@/lib/rival-dashboard";
import { fetchCompareCharts, fetchCompareRating, rivalKeys } from "@/lib/rivals";
import { useTranslations } from "next-intl";

type Group = "single" | "other";

const RESULTS: readonly { value: RivalResult; key: "resultWin" | "resultLose" | "resultTie" | "resultTheirs"; count: "win" | "lose" | "tie" | "theirsOnly" }[] = [
  { value: "WIN", key: "resultWin", count: "win" },
  { value: "LOSE", key: "resultLose", count: "lose" },
  { value: "TIE", key: "resultTie", count: "tie" },
  { value: "THEIRS_ONLY", key: "resultTheirs", count: "theirsOnly" },
];

/**
 * 레이팅 비교 목록의 한 줄(D65). 서열표·세트리스트와 같은 공통 줄(ChartLine, D64)에 왼쪽 순번과 재킷을 끼운다.
 * 오른쪽 열은 위에서부터 상대 점수(티어 색, 소수는 작게) / `나 238.10`(내 점수) / 차이 칩(내 점수 - 상대 점수).
 * 칩은 `+2.28`(내가 앞, 초록) / `−4.37`(내가 뒤, 주황) / `±0.00`(같음) / `내 기록 없음`이고, 부호·글자가 있어서 색만으로 구분하지 않는다.
 * 점수·차이는 서버가 계산한 값을 그대로 쓴다(화면에서 다시 계산하지 않는다). 재킷은 운영·개인 설정이 켜졌을 때만 칸을 둔다.
 */
/**
 * 곡별 승패 줄의 오른쪽 열(2026-11-10): 위 `나 95.00` / 가운데 `상대 94.00` 달성률(라벨 글자로 구분) / 아래 달성률 차 칩(RateDiffChip, 내 달성률 − 상대 달성률).
 * 상대만 기록한 줄은 나 쪽이 `–`이고 칩이 `내 기록 없음`이다. 값은 서버 응답 그대로(응답 불변).
 */
function ChartsAside({ row, nickname }: { row: RivalChartRow; nickname: string }) {
  const t = useTranslations("Rival");
  return (
    <div className="flex w-[104px] shrink-0 flex-col items-end gap-0.5">
      <span className="font-num text-xs leading-4 tabular-nums text-fg" aria-label={t("myRateAria")}>
        <span className="mr-1 text-[11px] text-fg-dim">{t("mineLabel")}</span>
        {formatRate(row.myRate)}
      </span>
      <span className="font-num text-xs leading-4 tabular-nums text-fg-dim" aria-label={t("theirRateAria", { nickname })}>
        <span className="mr-1 text-[11px]">{t("theirLabel")}</span>
        {formatRate(row.theirRate)}
      </span>
      <RateDiffChip myRate={row.myRate} rate={row.theirRate} />
    </div>
  );
}

function RatingCompareLine({ row, jackets }: { row: RivalRatingRow; jackets: ReturnType<typeof useJackets> }) {
  return (
    <ChartLine
      className="border-t border-row-line first:border-t-0"
      lead={<span className="w-5 shrink-0 text-center font-num text-xs text-fg-dim">{row.rank}</span>}
      jacket={jackets.visible ? { url: jackets.urlOf(row.songId) } : null}
      pattern={row.pattern}
      tier={row.tier}
      title={row.title}
      href={`/songs/${row.songId}?chart=${row.songDifficultyId}`}
      part={row.part}
      difficulty={row.difficulty}
      level={row.level}
      aside={<CompareScoreAside score={row.score} myScore={row.myScore} myRate={row.myRate} rate={row.rate} />}
    />
  );
}

/**
 * 라이벌 비교 화면(D56). 위는 대시보드(점수 비교 · 속성별 승패), 아래는 세 칸 전환이다.
 * `달성률 격차`(기본) | `레이팅 목록`(상대 목록에 내 점수 나란히, 단일/그 외) | `곡별 승패`.
 * 고른 칸의 내용만 보인다(2026-12-24 개정, D67).
 * 승패·점수는 서버가 계산한 값을 그대로 쓴다(화면에서 다시 계산하지 않는다).
 */
export function RivalCompareView({
  viewerId,
  targetId,
  view: viewProp,
  onViewChange,
  chart: chartProp,
  onChartChange,
}: {
  viewerId: number;
  targetId: number;
  /** 아래쪽에서 고른 칸. 주소(`?view=`)가 쥐는 값이다. 주지 않으면 이 화면이 스스로 갖는다(처음은 달성률 격차) */
  view?: CompareView;
  onViewChange?: (view: CompareView) => void;
  /** 대시보드의 차트. 주소(`?chart=`)가 쥐는 값이다. 주지 않으면 이 화면이 스스로 갖는다(처음은 막대) */
  chart?: DashChart;
  onChartChange?: (chart: DashChart) => void;
}) {
  const t = useTranslations("Rival");
  const tc = useTranslations();
  const [localView, setLocalView] = useState<CompareView>(DEFAULT_COMPARE_VIEW);
  const view = viewProp ?? localView;
  const [group, setGroup] = useState<Group>("single");
  const [result, setResult] = useState<RivalResult>("LOSE");
  const [page, setPage] = useState(0);
  const [localChart, setLocalChart] = useState<DashChart>(DEFAULT_CHART);
  const chart = chartProp ?? localChart;
  const jackets = useJackets();

  const rating = useQuery({
    queryKey: rivalKeys.rating(viewerId, targetId),
    queryFn: ({ signal }) => fetchCompareRating(targetId, signal),
    retry: false,
  });
  const charts = useQuery({
    queryKey: [...rivalKeys.charts(viewerId, targetId, result), page],
    queryFn: ({ signal }) => fetchCompareCharts(targetId, result, page, signal),
    enabled: view === "charts" && rating.isSuccess,
    retry: false,
    // 탭을 바꾸거나 쪽을 넘기는 동안에도 탭 개수는 이전 응답 값을 유지한다(목록만 불러오는 중으로 보인다).
    placeholderData: (previous) => previous,
  });

  // 뒤로: 같은 사이트 안에서 들어왔으면 들어온 화면으로(마이페이지 라이벌 탭·곡 상세·알림 등), 직접 진입이면 상대 유저 상세로(BackLink, D67 개정)
  const back = (
    <BackLink fallbackHref={`/players/${targetId}`} ariaLabel={t("backAria")} className={BACK_BUTTON_CLASS}>
      <BackArrow />
    </BackLink>
  );

  if (rating.isPending) {
    return <p className="text-sm text-fg-sub">{tc("Common.loading")}</p>;
  }
  if (rating.isError) {
    const notFound = rating.error instanceof ApiError && rating.error.status === 404;
    return (
      <div className="flex flex-col gap-4">
        {back}
        <p role="alert" className="text-sm text-fg">
          {notFound ? tc("Players.notFound") : rating.error instanceof ApiError ? rating.error.message : t("loadFailed")}
        </p>
      </div>
    );
  }
  const data = rating.data;
  // 곡별 승패 탭 개수는 곡별 승패 응답(`compare/charts`)의 counts를 쓴다. 대시보드 요약과 같은 범위·같은 판정이라
  // 승·무·패는 요약 totals와, 상대만은 속성별 `상대만` 합과 항상 같다(D67 개정). 아직 못 받았으면 `–`.
  const counts = charts.data?.counts ?? null;
  const chartsLoading = charts.isPending || charts.isPlaceholderData;
  const rows = group === "single" ? data.single : data.other;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        {back}
        <h1 className="min-w-0 truncate text-xl font-semibold text-fg">{t("vsTitle", { nickname: data.nickname })}</h1>
      </div>

      <RivalDashboard
        viewerId={viewerId}
        targetId={targetId}
        rating={data}
        chart={chart}
        onChartChange={(next) => (onChartChange ? onChartChange(next) : setLocalChart(next))}
      />

      <Segment<CompareView>
        tall
        fit
        label={t("viewAria")}
        items={[{ value: "gap", text: t("rateGapTitle") }, { value: "rating", text: t("viewRating") }, { value: "charts", text: t("viewCharts") }]}
        value={view}
        onChange={(next) => (onViewChange ? onViewChange(next) : setLocalView(next))}
      />

      {view === "gap" ? (
        <CatchUpSection nickname={data.nickname} rows={[...data.single, ...data.other]} jackets={jackets} />
      ) : view === "rating" ? (
        <section aria-label={t("viewRating")} className="flex flex-col gap-3">
          <Segment<Group>
            tall
            label={t("groupAria")}
            items={[{ value: "single", text: t("groupSingle") }, { value: "other", text: t("groupOther") }]}
            value={group}
            onChange={setGroup}
          />
          {rows.length === 0 ? (
            <p className="text-sm text-fg-sub">{t("emptyRating")}</p>
          ) : (
            <ol className="overflow-hidden rounded-2xl border border-line bg-card">
              {rows.map((row) => (
                <RatingCompareLine key={row.songDifficultyId} row={row} jackets={jackets} />
              ))}
            </ol>
          )}
          <p className="break-keep text-xs text-fg-dim">{t("ratingLegend")}</p>
        </section>
      ) : (
        <section aria-label={t("viewCharts")} className="flex flex-col gap-3">
          <Segment<RivalResult>
            nowrap
            tall
            label={t("resultAria")}
            items={RESULTS.map((r) => ({ value: r.value, text: t(r.key, { n: counts ? counts[r.count] : "–" }) }))}
            value={result}
            onChange={(next) => {
              setResult(next);
              setPage(0);
            }}
          />
          <p className="text-xs text-fg-dim">{t(result === "THEIRS_ONLY" ? "chartsBasisTheirs" : "chartsBasis")}</p>
          {chartsLoading && !charts.isError ? (
            <p className="text-sm text-fg-sub">{tc("Common.loading")}</p>
          ) : charts.isError ? (
            <p role="alert" className="text-sm text-fg">{charts.error instanceof ApiError ? charts.error.message : t("loadFailed")}</p>
          ) : charts.data.page.content.length === 0 ? (
            <p className="text-sm text-fg-sub">{t("emptyCharts")}</p>
          ) : (
            <>
              <ul className="overflow-hidden rounded-2xl border border-line bg-card">
                {charts.data.page.content.map((row: RivalChartRow) => (
                  <ChartLine
                    key={row.songDifficultyId}
                    className="border-t border-row-line first:border-t-0"
                    jacket={jackets.visible ? { url: jackets.urlOf(row.songId) } : null}
                    // 줄 위쪽 `속성 | 서열 난이도`: compare/charts 줄의 pattern·tier(D67 개정). 옛 응답에는 없어 그때는 `–`만 보인다
                    pattern={row.pattern ?? null}
                    tier={row.tier}
                    title={row.title}
                    href={`/songs/${row.songId}?chart=${row.songDifficultyId}`}
                    part={row.part}
                    difficulty={row.difficulty}
                    level={row.level}
                    aside={<ChartsAside row={row} nickname={data.nickname} />}
                  />
                ))}
              </ul>
              <Pager page={page} totalPages={charts.data.page.totalPages} onChange={setPage} />
            </>
          )}
          <p className="break-keep text-xs text-fg-dim">{t("chartsLegend", { nickname: data.nickname })}</p>
        </section>
      )}
    </div>
  );
}
