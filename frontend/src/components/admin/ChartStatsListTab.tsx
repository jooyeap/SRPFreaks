"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { ChartStatsListFilters } from "@/components/admin/ChartStatsListFilters";
import { ListState as ListStatus } from "@/components/admin/ChartStatsParts";
import { Pager } from "@/components/Pager";
import { ChartBadge } from "@/components/table/Badges";
import { chartStatsHref, tierText, type ChartStatsMeta, type DeviationBasis } from "@/lib/chart-stats";
import { patternLabel } from "@/lib/chart-labels";
import {
  chartListKey,
  DEFAULT_MIN_PLAYERS,
  fetchChartList,
  LIST_SORTS,
  listBar,
  listConditions,
  listDeviationText,
  listSeText,
  listStateKey,
  MAX_QUERY_LENGTH,
  removeCondition,
  resetFilters,
  type ChartListRow,
  type ListCondition,
  type ListSort,
  type ListState,
} from "@/lib/chart-stats-list";
import { useScrollTopOnChange } from "@/lib/use-scroll-top";

/**
 * 서열표 분석 `곡 목록` 탭(D122, 시안 ① ②). 편차·인기·미정 세 탭이 따로 보여 주던 것을 정렬과 필터로 합쳤다.
 * 판정하지 않는다: 숫자·막대·정렬만 있고, 어느 곡을 손볼지는 관리자가 정한다.
 *
 * 조건(검색어·필터·정렬·방향·비교 기준)은 모두 주소 쿼리가 저장소다(새로고침·뒤로 가기·링크 공유가 같은 화면을 만든다).
 * 이 컴포넌트는 `state`를 받아 그리고, 바꿀 때는 `onStateChange`로 새 상태를 올린다(주소에 쓰는 일은 위에서 한다).
 */

const SORT_KEYS: Record<ListSort, "sortListDeviation" | "sortListAvg" | "sortListPlayers" | "sortListRecords" | "sortListRecent"> = {
  deviation: "sortListDeviation",
  avg: "sortListAvg",
  players: "sortListPlayers",
  records: "sortListRecords",
  recent7: "sortListRecent",
};

export function ChartStatsListTab({
  viewerId,
  state,
  onStateChange,
  onMeta,
}: {
  viewerId: number;
  state: ListState;
  onStateChange: (next: ListState) => void;
  /** 응답의 집계 기준(공개 프로필 수·집계 시각)을 머리의 신뢰 줄로 올린다 */
  onMeta: (meta: ChartStatsMeta) => void;
}) {
  const t = useTranslations("ChartStats");
  const root = useTranslations();
  const panelId = useId();
  const [filtersOpen, setFiltersOpen] = useState(false);

  // 조건이 바뀌면 첫 쪽으로: 쪽 번호는 어떤 조건에서 골랐는지와 함께 들고 있다(조건이 다르면 0으로 본다)
  const key = listStateKey(state);
  const [pageAt, setPageAt] = useState({ key, page: 0 });
  const page = pageAt.key === key ? pageAt.page : 0;
  useScrollTopOnChange(page);

  const query = useQuery({
    queryKey: chartListKey(viewerId, state, page),
    queryFn: ({ signal }) => fetchChartList(state, page, signal),
    placeholderData: keepPreviousData,
  });
  const data = query.data;
  useEffect(() => {
    if (data) {
      onMeta(data.meta);
    }
  }, [data, onMeta]);

  // 검색어는 한글 입력 중에 주소를 계속 바꾸지 않도록 잠깐 기다렸다가 반영한다
  const [text, setText] = useState(state.q);
  const [syncedQ, setSyncedQ] = useState(state.q);
  if (state.q !== syncedQ) {
    // 주소가 밖에서 바뀐 경우(뒤로 가기·초기화)에만 입력칸을 맞춘다
    setSyncedQ(state.q);
    setText(state.q);
  }
  useEffect(() => {
    if (text === state.q) {
      return;
    }
    const timer = setTimeout(() => {
      setSyncedQ(text);
      onStateChange({ ...state, q: text });
    }, 250);
    return () => clearTimeout(timer);
  }, [text, state, onStateChange]);

  const rows = data?.content ?? [];
  const conditions = listConditions(state);
  // 서버가 정렬을 바꿨는지는 "지금 조건의" 응답으로만 안다. 새 응답을 기다리는 동안(placeholder)은 이전 조건의 응답이라 쓰지 않는다(칩이 잠깐 이전 값으로 튀지 않게)
  const current = query.isPlaceholderData ? undefined : data;
  const sortShown = current?.sortApplied ?? state.sort;
  const sortSwitched = current !== undefined && current.sortApplied !== state.sort;
  const minPlayers = data?.meta.minPlayers ?? DEFAULT_MIN_PLAYERS;

  function conditionLabel(condition: ListCondition): string {
    switch (condition.kind) {
      case "part":
        return condition.value === "guitar" ? "Guitar" : "Bass";
      case "difficulty":
        return condition.value;
      case "pattern":
        return patternLabel(condition.value, root);
      case "tier":
        return condition.value === "set" ? t("tierSet") : t("tierUndecided");
      case "range": {
        const from = state.tierMin?.toFixed(1);
        const to = state.tierMax?.toFixed(1);
        if (from && to) {
          return t("rangeLabel", { from, to });
        }
        return from ? t("rangeFrom", { from }) : t("rangeTo", { to: to ?? "" });
      }
      case "sample":
        return t("sampleOffLabel");
      case "basis":
        return t("basisLabel", { basis: condition.value === "pattern" ? t("basisPattern") : t("basisPart") });
    }
  }

  return (
    <>
      <div className="flex gap-2">
        <input
          type="search"
          value={text}
          maxLength={MAX_QUERY_LENGTH}
          onChange={(event) => setText(event.target.value)}
          aria-label={t("searchLabel")}
          placeholder={t("searchPlaceholder")}
          className="h-9 min-w-0 flex-1 rounded-[9px] border border-ctl bg-card px-2.5 text-[13px] text-fg placeholder:text-fg-dim"
        />
        <button
          type="button"
          aria-expanded={filtersOpen}
          aria-controls={panelId}
          onClick={() => setFiltersOpen((open) => !open)}
          className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[9px] border border-ctl bg-card px-2.5 text-[13px] text-fg"
        >
          {t("filterButton")} <span aria-hidden="true">{filtersOpen ? "▴" : "▾"}</span>
          {conditions.length > 0 ? (
            <b data-testid="filter-count" className="rounded-[9px] bg-chip-on-bg px-1.5 text-[11px] text-chip-on-fg">
              {conditions.length}
            </b>
          ) : null}
        </button>
      </div>

      {filtersOpen ? (
        <ChartStatsListFilters
          id={panelId}
          state={state}
          onChange={onStateChange}
          onReset={() => {
            setText("");
            onStateChange(resetFilters(state));
          }}
          total={data?.totalElements ?? null}
          minPlayers={minPlayers}
        />
      ) : null}

      {conditions.length > 0 ? (
        <ul aria-label={t("conditionsAria")} className="flex flex-wrap gap-1.5">
          {conditions.map((condition) => {
            const label = conditionLabel(condition);
            return (
              <li key={`${condition.kind}-${"value" in condition ? condition.value : ""}`}>
                <button
                  type="button"
                  aria-label={t("conditionRemoveAria", { label })}
                  onClick={() => onStateChange(removeCondition(state, condition))}
                  className="relative rounded-full border border-line bg-card px-2.5 py-0.5 text-xs text-fg after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']"
                >
                  {label} <span aria-hidden="true">✕</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("sortAria")} className="flex overflow-hidden rounded-[9px] border border-ctl text-xs">
          {LIST_SORTS.map((value) => {
            const on = sortShown === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={on}
                onClick={() => onStateChange({ ...state, sort: value })}
                className={`min-h-9 whitespace-nowrap px-2.5 ${on ? "bg-table-head font-semibold text-fg" : "text-fg-sub"}`}
              >
                {t(SORT_KEYS[value])}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          aria-label={t("dirAria")}
          onClick={() => onStateChange({ ...state, dir: state.dir === "desc" ? "asc" : "desc" })}
          className="min-h-9 whitespace-nowrap rounded-[9px] border border-ctl bg-card px-2.5 text-xs text-fg-sub"
        >
          {state.dir === "desc" ? t("dirDesc") : t("dirAsc")}
        </button>
      </div>
      {sortSwitched ? (
        <p data-testid="sort-switched" className="break-keep text-[11px] text-fg-dim">
          {t("sortAppliedNote")}
        </p>
      ) : null}

      <ListStatus
        pending={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
        empty={query.isSuccess && rows.length === 0}
        emptyText={t("listEmpty")}
      >
        <div className="overflow-hidden rounded-xl border border-line bg-card">
          <ul aria-label={t("listAria")}>
            {rows.map((row) => (
              <ListRow key={row.chart.songDifficultyId} row={row} basis={state.basis} />
            ))}
          </ul>
        </div>
        <Pager page={data?.page ?? 0} totalPages={data?.totalPages ?? 1} onChange={(next) => setPageAt({ key, page: next })} />
      </ListStatus>
    </>
  );
}

/** 시안 ①의 3줄 구조: 곡명 / 파트·난이도 칩·속성 태그·기준 / 편차 막대와 값 / n·평균·±SE. 줄 어디를 눌러도 곡 상세로 간다. */
function ListRow({ row, basis }: { row: ChartListRow; basis: DeviationBasis }) {
  const t = useTranslations("ChartStats");
  const root = useTranslations();
  const chart = row.chart;
  const bar = listBar(row.deviation);
  const low = row.lowSample;
  const se = listSeText(row.songSe);
  const value = listDeviationText(row.deviation);

  return (
    <li data-testid="list-row" data-low-sample={low ? "true" : "false"} className="relative border-t border-row-line px-3 py-2.5 first:border-t-0 hover:bg-table-head">
      <div className="flex justify-between gap-2 text-sm">
        <Link
          href={chartStatsHref(chart.songDifficultyId, basis)}
          aria-label={t("openChartAria", { title: chart.title })}
          className={`min-w-0 truncate after:absolute after:inset-0 after:content-[''] ${low ? "text-fg-dim" : "text-fg"}`}
        >
          {chart.title}
        </Link>
      </div>
      <div className="mt-[5px] flex flex-wrap items-center gap-1.5 text-xs text-fg-dim">
        <ChartBadge part={chart.part} difficulty={chart.difficulty} level={chart.level} />
        {row.pattern ? <span className="rounded-[5px] border border-line px-1.5 text-[11px]">{patternLabel(row.pattern, root)}</span> : null}
        <span className="font-num">{chart.tier === null ? t("undecided") : t("rowTier", { tier: tierText(chart.tier) ?? "" })}</span>
      </div>
      <div className="mt-[7px] flex items-center gap-2 text-xs">
        <div aria-hidden="true" data-testid="list-bar" data-dashed={low ? "true" : "false"} className="relative h-2.5 flex-1 rounded-[3px] bg-table-head">
          <span className="absolute -inset-y-0.5 left-1/4 w-px bg-chip-line" />
          <span className="absolute -inset-y-0.5 left-3/4 w-px bg-chip-line" />
          {bar ? (
            <span
              data-testid="list-bar-fill"
              style={bar.side === "right" ? { left: "50%", width: `${bar.widthPercent}%` } : { right: "50%", width: `${bar.widthPercent}%` }}
              className={`absolute inset-y-0 flex items-center text-[10px] leading-none text-page ${
                bar.side === "right" ? "justify-end rounded-r-[3px]" : "justify-start rounded-l-[3px]"
              } ${low ? "border-[1.5px] border-dashed border-fg-dim bg-transparent text-fg-dim" : "bg-fg-dim"}`}
            >
              {bar.overflow ? (bar.side === "right" ? "›" : "‹") : null}
            </span>
          ) : null}
          <span className="absolute -inset-y-0.5 left-1/2 w-0.5 bg-fg" />
        </div>
        <span className={`min-w-[52px] text-right font-num font-bold tabular-nums ${low ? "font-medium text-fg-dim" : "text-fg"}`}>
          <span className="sr-only">{t("colDeviation")} </span>
          {value}
        </span>
      </div>
      <p className="mt-1 font-num text-[11px] tabular-nums text-fg-dim">
        {t("rowN", { n: row.players })}
        {" · "}
        {row.avgRate === null ? t("insufficient") : t("rowAvg", { avg: row.avgRate.toFixed(2) })}
        {row.avgRate !== null && se ? ` · ${se}` : ""}
      </p>
    </li>
  );
}
