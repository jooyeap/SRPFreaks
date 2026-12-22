"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AdminBackLink } from "@/components/admin/AdminBackLink";
import { ListState } from "@/components/admin/ChartStatsParts";
import { ChartStatsHelpButton, ChartStatsHelpSheet } from "@/components/admin/ChartStatsHelpSheet";
import { ChartStatsListTab } from "@/components/admin/ChartStatsListTab";
import { FolderDistribution } from "@/components/admin/FolderDistribution";
import { CHART_STATS_TABS, chartStatsKeys, fetchFolderDistribution, type ChartStatsMeta, type ChartStatsTab } from "@/lib/chart-stats";
import {
  listStateToParams,
  parseListState,
  parsePane,
  trustTimeText,
  withPane,
  type ListState as ChartListState,
  type PaneState,
} from "@/lib/chart-stats-list";

/** 서버 응답이 오기 전에 쓰는 기준값. 서버의 ChartStatsCalculator 상수와 같다(응답의 meta가 오면 그 값을 쓴다). */
const DEFAULT_META: ChartStatsMeta = { publicUsers: 0, minPlayers: 3, minFolderCharts: 3, recentDays: 7 };

/**
 * 서열표 분석 (D77, ROOT·ADMIN). 관리자가 플레이어 기록을 근거로 서열표를 조정하도록 곡별 숫자를 보여 주는 읽기 전용 도구다.
 * 탭 2개: 곡 목록(기본, D122) / 폴더 분포 (D125). 옛 편차·인기·미정 탭은 곡 목록의 정렬·필터로 흡수됐고 화면에서 뺐다(서버 API는 그대로 둔다).
 * 곡 이름을 누르면 모바일은 그 곡의 유저별 상세(/admin/chart-stats/{id})로 가고, PC(1024px 이상)는 목록 오른쪽에 상세가 열린다(주소 쿼리 chart).
 * 옛 탭을 가리키던 주소(예: ?tab=deviation)는 읽지 않으므로 곡 목록이 열린다.
 *
 * 판정하지 않는다: 쉬움/어려움 후보, 역전, 적정 같은 말도, 경고 색도 없다. 숫자(+/− 부호 포함)·막대·정렬만 있다. 판정은 관리자가 한다.
 * 공개 프로필을 선택한 유저의 기록만 집계한 값이다(서버가 보장). 플레이어 3명 미만 곡은 「표본 부족」으로 보인다.
 *
 * 곡 목록의 조건과 PC에서 열린 상세(chart·band)는 주소 쿼리가 저장소다. 이 컴포넌트는 주소를 직접 만지지 않고 `query`(쿼리 문자열)와 `onQueryChange`를 받는다:
 * 실제 화면(app/admin/chart-stats/page.tsx)은 주소에 연결하고, 주지 않으면 이 컴포넌트 안의 상태로 돈다(테스트·단독 사용).
 * 조건을 바꿔도 열린 상세는 그대로 두고(withPane), 곡을 고르는 것은 push(뒤로 가기로 이전 곡), 나머지는 replace다.
 */
export function ChartStatsView({
  viewerId,
  query: queryProp,
  onQueryChange,
}: {
  viewerId: number;
  query?: string;
  onQueryChange?: (query: string, mode?: "push" | "replace") => void;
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
  const pane = useMemo(() => parsePane(new URLSearchParams(query)), [query]);
  const onListStateChange = useCallback(
    (next: ChartListState) => {
      const text = withPane(listStateToParams(next).toString(), pane);
      setPending({ from: query, state: next });
      if (onQueryChange) {
        onQueryChange(text);
      } else {
        setLocalQuery(text);
      }
    },
    [onQueryChange, query, pane],
  );
  const onPaneChange = useCallback(
    (next: PaneState, mode: "push" | "replace") => {
      const text = withPane(listStateToParams(listState).toString(), next);
      if (onQueryChange) {
        onQueryChange(text, mode);
      } else {
        setLocalQuery(text);
      }
    },
    [onQueryChange, listState],
  );
  const shownMeta = meta ?? DEFAULT_META;
  const generated = trustTimeText(meta?.generatedAt);
  const tabLabels: Record<ChartStatsTab, string> = {
    list: t("tabList"),
    distribution: t("tabDistribution"),
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <AdminBackLink />
        {/* 모바일(시안 ①): 제목 · ? 다음 줄에 신뢰 줄. PC(시안 ⑧): 제목 한 줄 오른쪽에 신뢰 줄 · ?. 요소는 하나씩이고 CSS order로만 자리를 옮긴다. */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="order-1 text-lg font-bold text-fg">{t("title")}</h1>
          <div className="order-2 ml-auto lg:order-3 lg:ml-0">
            <ChartStatsHelpButton open={helpOpen} onToggle={() => setHelpOpen((open) => !open)} controls={helpId} />
          </div>
          {meta ? (
            <p data-testid="trust-line" className="order-3 flex w-full flex-wrap gap-x-2.5 gap-y-0.5 text-xs text-fg-dim lg:order-2 lg:ml-auto lg:w-auto">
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
        {helpOpen ? <ChartStatsHelpSheet id={helpId} onClose={() => setHelpOpen(false)} meta={shownMeta} /> : null}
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
              className={`-mb-px min-h-11 whitespace-nowrap border-b-2 px-3 text-[13px] ${
                selected ? "border-[var(--stage-ss-bar)] font-bold text-fg" : "border-transparent text-fg-sub hover:text-fg"
              }`}
            >
              {tabLabels[value]}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id="chart-stats-panel" aria-labelledby={`chart-stats-tab-${tab}`} className="flex flex-col gap-3">
        {tab === "list" ? <ChartStatsListTab viewerId={viewerId} state={listState} onStateChange={onListStateChange} onMeta={setMeta} pane={pane} onPaneChange={onPaneChange} /> : null}
        {tab === "distribution" ? <DistributionTab viewerId={viewerId} onMeta={setMeta} /> : null}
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
