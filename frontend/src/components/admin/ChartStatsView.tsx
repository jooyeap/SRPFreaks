"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AdminBackLink } from "@/components/admin/AdminBackLink";
import { Pager } from "@/components/Pager";
import { ChartCell, DeviationBar, ListState, StatCell, TableHead } from "@/components/admin/ChartStatsParts";
import { ChartStatsHelpButton, ChartStatsHelpSheet } from "@/components/admin/ChartStatsHelpSheet";
import { ChartStatsListTab } from "@/components/admin/ChartStatsListTab";
import { FolderDistribution } from "@/components/admin/FolderDistribution";
import { Segment } from "@/components/rivals/Segment";
import {
  averageText,
  CHART_STATS_TABS,
  chartStatsKeys,
  DEVIATION_SORTS,
  fetchDeviation,
  fetchFolderDistribution,
  fetchPopularity,
  fetchUndecided,
  POPULARITY_RANGES,
  ratioPercent,
  recentRangeText,
  signedText,
  type ChartStatsMeta,
  type ChartStatsTab,
  type DeviationSort,
  type PopularityRange,
} from "@/lib/chart-stats";
import { listStateToParams, parseListState, trustTimeText, type ListState as ChartListState } from "@/lib/chart-stats-list";
import { useScrollTopOnChange } from "@/lib/use-scroll-top";

/** 서버 응답이 오기 전에 쓰는 기준값. 서버의 ChartStatsCalculator 상수와 같다(응답의 meta가 오면 그 값을 쓴다). */
const DEFAULT_META: ChartStatsMeta = { publicUsers: 0, minPlayers: 3, minFolderCharts: 3, recentDays: 7 };

// 1024px 이상의 표 형태: 열 크기. 모바일에서는 줄이 곡 이름 아래에 숫자가 이어지는 두 줄 카드다.
const DEVIATION_COLUMNS = "lg:grid-cols-[minmax(0,1fr)_72px_84px_176px_96px_144px]";
const POPULARITY_COLUMNS = "lg:grid-cols-[minmax(0,1fr)_88px_88px_104px_160px]";
const UNDECIDED_COLUMNS = "lg:grid-cols-[minmax(0,1fr)_96px_96px]";
const ROW_BASE = "flex flex-col gap-1.5 px-4 py-3 lg:grid lg:items-center lg:gap-3";
const STATS_WRAP = "flex flex-wrap items-center gap-x-3 gap-y-0.5 lg:contents";

/**
 * 서열표 분석 (D77, ROOT·ADMIN). 관리자가 플레이어 기록을 근거로 서열표를 조정하도록 곡별 숫자를 보여 주는 읽기 전용 도구다.
 * 탭 5개: 곡 목록(기본, D122) / 편차 / 인기 / 폴더 분포 / 미정. 곡 이름을 누르면 그 곡의 유저별 상세(/admin/chart-stats/{id})로 간다.
 * 곡 목록이 편차·인기·미정을 정렬과 필터로 흡수하므로, 앞으로 기존 네 탭은 정리한다(이번에는 그대로 둔다).
 *
 * 판정하지 않는다: 쉬움/어려움 후보, 역전, 적정 같은 말도, 경고 색도 없다. 숫자(+/− 부호 포함)·막대·정렬만 있다. 판정은 관리자가 한다.
 * 공개 프로필을 선택한 유저의 기록만 집계한 값이다(서버가 보장). 플레이어 3명 미만 곡은 「표본 부족」으로 보인다.
 *
 * 곡 목록의 조건은 주소 쿼리가 저장소다. 이 컴포넌트는 주소를 직접 만지지 않고 `query`(조건 문자열)와 `onQueryChange`를 받는다:
 * 실제 화면(app/admin/chart-stats/page.tsx)은 주소에 연결하고, 주지 않으면 이 컴포넌트 안의 상태로 돈다(테스트·단독 사용).
 */
export function ChartStatsView({
  viewerId,
  query: queryProp,
  onQueryChange,
}: {
  viewerId: number;
  query?: string;
  onQueryChange?: (query: string) => void;
}) {
  const t = useTranslations("ChartStats");
  const helpId = useId();
  const [tab, setTab] = useState<ChartStatsTab>("list");
  const [helpOpen, setHelpOpen] = useState(false);
  // 머리의 신뢰 줄(공개 프로필 N명 · 집계 시각)은 지금 보는 탭의 응답 meta를 쓴다(모든 응답에 같은 meta가 들어 있다).
  const [meta, setMeta] = useState<ChartStatsMeta | null>(null);
  const [localQuery, setLocalQuery] = useState("");
  const query = queryProp ?? localQuery;
  // 조건의 저장소는 주소지만, 주소가 바뀌어 돌아오기 전에 칩을 연달아 누르면 두 번째 클릭이 옛 조건 위에 쌓여 첫 번째가 사라진다.
  // 그래서 바꾼 조건을 "어느 주소 위에서 바꿨는지"와 함께 잠깐 들고 있다가, 주소가 따라오면(다른 주소가 되면) 주소의 값을 쓴다(뒤로 가기도 주소를 따른다).
  const [pending, setPending] = useState<{ from: string; state: ChartListState } | null>(null);
  const parsed = useMemo(() => parseListState(new URLSearchParams(query)), [query]);
  const listState = pending !== null && pending.from === query ? pending.state : parsed;
  const onListStateChange = useCallback(
    (next: ChartListState) => {
      const text = listStateToParams(next).toString();
      setPending({ from: query, state: next });
      if (onQueryChange) {
        onQueryChange(text);
      } else {
        setLocalQuery(text);
      }
    },
    [onQueryChange, query],
  );
  const shownMeta = meta ?? DEFAULT_META;
  const generated = trustTimeText(meta?.generatedAt);
  const tabLabels: Record<ChartStatsTab, string> = {
    list: t("tabList"),
    deviation: t("tabDeviation"),
    popularity: t("tabPopularity"),
    distribution: t("tabDistribution"),
    undecided: t("tabUndecided"),
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <AdminBackLink />
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-lg font-bold text-fg">{t("title")}</h1>
          <ChartStatsHelpButton open={helpOpen} onToggle={() => setHelpOpen((open) => !open)} controls={helpId} />
        </div>
        {helpOpen ? <ChartStatsHelpSheet id={helpId} onClose={() => setHelpOpen(false)} meta={shownMeta} /> : null}
        {meta ? (
          <p data-testid="trust-line" className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs text-fg-dim">
            <span>
              {t("trustPublic")} <b className="font-semibold text-fg">{t("trustPublicValue", { n: meta.publicUsers })}</b>
            </span>
            {generated ? (
              <span>
                {t("trustGenerated")} <b className="font-semibold text-fg">{generated}</b>
              </span>
            ) : null}
          </p>
        ) : null}
      </div>

      <div role="tablist" aria-label={t("tabsAria")} className="flex overflow-x-auto border-b border-line">
        {CHART_STATS_TABS.map((value) => {
          const selected = tab === value;
          return (
            <button
              key={value}
              type="button"
              role="tab"
              id={`chart-stats-tab-${value}`}
              aria-selected={selected}
              aria-controls="chart-stats-panel"
              onClick={() => setTab(value)}
              className={`-mb-px min-h-11 flex-1 whitespace-nowrap border-b-2 px-3 text-[13px] ${
                selected ? "border-[var(--stage-ss-bar)] font-bold text-fg" : "border-transparent text-fg-sub hover:text-fg"
              }`}
            >
              {tabLabels[value]}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id="chart-stats-panel" aria-labelledby={`chart-stats-tab-${tab}`} className="flex flex-col gap-3">
        {tab === "list" ? <ChartStatsListTab viewerId={viewerId} state={listState} onStateChange={onListStateChange} onMeta={setMeta} /> : null}
        {tab === "deviation" ? <DeviationTab viewerId={viewerId} onMeta={setMeta} /> : null}
        {tab === "popularity" ? <PopularityTab viewerId={viewerId} onMeta={setMeta} /> : null}
        {tab === "distribution" ? <DistributionTab viewerId={viewerId} onMeta={setMeta} /> : null}
        {tab === "undecided" ? <UndecidedTab viewerId={viewerId} onMeta={setMeta} /> : null}
      </div>
    </div>
  );
}

/** 탭의 응답이 오면 머리의 신뢰 줄이 쓸 집계 기준(meta)을 위로 올린다. */
function useReportMeta(meta: ChartStatsMeta | undefined, onMeta: (meta: ChartStatsMeta) => void) {
  useEffect(() => {
    if (meta) {
      onMeta(meta);
    }
  }, [meta, onMeta]);
}

function DeviationTab({ viewerId, onMeta }: { viewerId: number; onMeta: (meta: ChartStatsMeta) => void }) {
  const t = useTranslations("ChartStats");
  const [sort, setSort] = useState<DeviationSort>("deviation");
  const [page, setPage] = useState(0);
  useScrollTopOnChange(page);
  const query = useQuery({
    queryKey: chartStatsKeys.deviation(viewerId, sort, page),
    queryFn: ({ signal }) => fetchDeviation(sort, page, signal),
    placeholderData: keepPreviousData,
  });
  useReportMeta(query.data?.meta, onMeta);
  const sortText: Record<DeviationSort, string> = { deviation: t("sortDeviation"), avg: t("sortAvg"), players: t("sortPlayers") };
  const rows = query.data?.content ?? [];

  return (
    <>
      <Segment
        label={t("sortAria")}
        items={DEVIATION_SORTS.map((value) => ({ value, text: sortText[value] }))}
        value={sort}
        onChange={(next) => {
          setSort(next);
          setPage(0);
        }}
        nowrap
      />
      <ListState
        pending={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
        empty={query.isSuccess && rows.length === 0}
        emptyText={t("empty")}
      >
        <div className="overflow-hidden rounded-2xl border border-line bg-card">
          <TableHead columns={DEVIATION_COLUMNS} labels={[t("colChart"), t("colPlayers"), t("colAvg"), t("colFolderAvg"), t("colDeviation"), ""]} />
          <ul aria-label={t("listAria")} className="divide-y divide-row-line">
            {rows.map((row) => (
              <li key={row.chart.songDifficultyId} className={`${ROW_BASE} ${DEVIATION_COLUMNS}`}>
                <ChartCell chart={row.chart} />
                <div className={STATS_WRAP}>
                  <StatCell label={t("colPlayers")}>{t("playersValue", { n: row.players })}</StatCell>
                  <StatCell label={t("colAvg")} muted={row.avgRate === null}>
                    {averageText(row.avgRate) ?? t("insufficient")}
                  </StatCell>
                  <StatCell label={t("colFolderAvg")} muted={row.folderAvgRate === null}>
                    {averageText(row.folderAvgRate) ?? t("folderInsufficient")}
                    {row.folderAvgRate !== null ? <span className="text-fg-dim"> ({t("folderSample", { n: row.folderSampleCharts })})</span> : null}
                  </StatCell>
                  <StatCell label={t("colDeviation")}>
                    <strong className="font-bold">{signedText(row.deviation) ?? "–"}</strong>
                  </StatCell>
                  <div className="w-full basis-full lg:basis-auto">
                    <DeviationBar value={row.deviation} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <Pager page={query.data?.page ?? 0} totalPages={query.data?.totalPages ?? 1} onChange={setPage} />
      </ListState>
    </>
  );
}

function PopularityTab({ viewerId, onMeta }: { viewerId: number; onMeta: (meta: ChartStatsMeta) => void }) {
  const t = useTranslations("ChartStats");
  const [range, setRange] = useState<PopularityRange>("all");
  const [page, setPage] = useState(0);
  useScrollTopOnChange(page);
  const query = useQuery({
    queryKey: chartStatsKeys.popularity(viewerId, range, page),
    queryFn: ({ signal }) => fetchPopularity(range, page, signal),
    placeholderData: keepPreviousData,
  });
  useReportMeta(query.data?.meta, onMeta);
  const rangeText: Record<PopularityRange, string> = { all: t("rangeAll"), "7d": t("range7d") };
  const rows = query.data?.content ?? [];
  // 막대는 이 쪽(페이지)에서 가장 큰 값 대비 길이(장식). 값은 글자가 전한다.
  const maxBy = (pick: (row: (typeof rows)[number]) => number) => Math.max(0, ...rows.map(pick));
  const barMax = range === "all" ? maxBy((r) => r.records) : maxBy((r) => r.recentRecords);
  // `최근 7일`이 정확히 어느 날들인지(서울 기준)를 밝힌다(D98). 서버가 준 기간(일)으로 계산하고, 아직 못 받았으면 안내를 그리지 않는다.
  const recentDays = query.data?.meta.recentDays;
  const recentRange = recentDays === undefined ? null : recentRangeText(recentDays);

  return (
    <>
      <Segment
        label={t("rangeAria")}
        items={POPULARITY_RANGES.map((value) => ({ value, text: rangeText[value] }))}
        value={range}
        onChange={(next) => {
          setRange(next);
          setPage(0);
        }}
      />
      {recentRange !== null && recentDays !== undefined ? (
        <p data-recent-range="" className="break-keep text-[11px] text-fg-dim">
          {t("recentRangeNote", { days: recentDays, range: recentRange })}
        </p>
      ) : null}
      <ListState
        pending={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
        empty={query.isSuccess && rows.length === 0}
        emptyText={t("empty")}
      >
        <div className="overflow-hidden rounded-2xl border border-line bg-card">
          <TableHead columns={POPULARITY_COLUMNS} labels={[t("colChart"), t("colRecords"), t("colPlayers"), t("colRecent"), ""]} />
          <ul aria-label={t("listAria")} className="divide-y divide-row-line">
            {rows.map((row) => (
              <li key={row.chart.songDifficultyId} className={`${ROW_BASE} ${POPULARITY_COLUMNS}`}>
                <ChartCell chart={row.chart} />
                <div className={STATS_WRAP}>
                  <StatCell label={t("colRecords")}>{t("recordsValue", { n: row.records })}</StatCell>
                  <StatCell label={t("colPlayers")}>{t("playersValue", { n: row.players })}</StatCell>
                  <StatCell label={t("colRecent")} muted={row.recentRecords === 0}>
                    {t("recentValue", { n: row.recentRecords })}
                  </StatCell>
                  <div aria-hidden="true" className="h-2 w-full basis-full rounded bg-table-head lg:basis-auto">
                    <div
                      style={{ width: `${ratioPercent(range === "all" ? row.records : row.recentRecords, barMax)}%` }}
                      className="h-full rounded bg-fg-dim"
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <Pager page={query.data?.page ?? 0} totalPages={query.data?.totalPages ?? 1} onChange={setPage} />
      </ListState>
    </>
  );
}

function DistributionTab({ viewerId, onMeta }: { viewerId: number; onMeta: (meta: ChartStatsMeta) => void }) {
  const t = useTranslations("ChartStats");
  const query = useQuery({
    queryKey: chartStatsKeys.folderDistribution(viewerId),
    queryFn: ({ signal }) => fetchFolderDistribution(signal),
    staleTime: 60_000,
  });
  useReportMeta(query.data?.meta, onMeta);

  return (
    <ListState
      pending={query.isPending}
      error={query.isError}
      onRetry={() => void query.refetch()}
      retrying={query.isFetching}
      empty={query.isSuccess && query.data.content.length === 0}
      emptyText={t("distEmpty")}
    >
      {query.data ? <FolderDistribution data={query.data} viewerId={viewerId} /> : null}
    </ListState>
  );
}

function UndecidedTab({ viewerId, onMeta }: { viewerId: number; onMeta: (meta: ChartStatsMeta) => void }) {
  const t = useTranslations("ChartStats");
  const [page, setPage] = useState(0);
  useScrollTopOnChange(page);
  const query = useQuery({
    queryKey: chartStatsKeys.undecided(viewerId, page),
    queryFn: ({ signal }) => fetchUndecided(page, signal),
    placeholderData: keepPreviousData,
  });
  useReportMeta(query.data?.meta, onMeta);
  const rows = query.data?.content ?? [];

  return (
    <ListState
      pending={query.isPending}
      error={query.isError}
      onRetry={() => void query.refetch()}
      retrying={query.isFetching}
      empty={query.isSuccess && rows.length === 0}
      emptyText={t("undecidedEmpty")}
    >
      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        <TableHead columns={UNDECIDED_COLUMNS} labels={[t("colChart"), t("colRecords"), t("colPlayers")]} />
        <ul aria-label={t("listAria")} className="divide-y divide-row-line">
          {rows.map((row) => (
            <li key={row.chart.songDifficultyId} className={`${ROW_BASE} ${UNDECIDED_COLUMNS}`}>
              <ChartCell chart={row.chart} />
              <div className={STATS_WRAP}>
                <StatCell label={t("colRecords")}>{t("recordsValue", { n: row.records })}</StatCell>
                <StatCell label={t("colPlayers")}>{t("playersValue", { n: row.players })}</StatCell>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <Pager page={query.data?.page ?? 0} totalPages={query.data?.totalPages ?? 1} onChange={setPage} />
    </ListState>
  );
}
