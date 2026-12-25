"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { ChartList } from "@/components/songs/ChartList";
import { StageBar } from "@/components/table/StageBar";
import { groupStage, visibleChipsOf } from "@/components/table/TierGroupSection";
import { ApiError } from "@/lib/api";
import type { ChartFolderResponse } from "@/lib/api-types";
import { EMPTY_MARK } from "@/lib/format";
import { useOpenKeys } from "@/lib/open-keys";
import {
  EMPTY_SONG_FILTERS,
  type FolderStep,
  CHARTS_PAGE_SIZE,
  fetchFolderCharts,
  folderAverage,
  folderTitle,
  type SongListFilters,
  songListKeys,
} from "@/lib/song-list";
import { chartIdOfDetailLink, rememberDetailNav } from "@/lib/detail-nav";
import { Collapse } from "@/components/Collapse";
import { ErrorRetry } from "@/components/ErrorRetry";
import { usePageSize } from "@/lib/page-size";
import { isLoggedInViewer } from "@/lib/viewer";
import { useTranslations } from "next-intl";

/** 폴더 줄의 열: 범위 · 단계 막대 · (넓은 화면만) 단계별 개수 · `기록/전체` · 평균 · 화살표. 큰 폴더와 하위 폴더가 같은 열을 쓴다 */
const ROW_GRID = "grid-cols-[86px_minmax(0,1fr)_52px_54px_10px] lg:grid-cols-[110px_minmax(0,1fr)_330px_72px_56px_10px] lg:gap-4";

/**
 * 레벨 폴더 하나. 큰 폴더(0.5 단위)를 펼치면 안에 0.05 단위 하위 폴더(같은 컴포넌트, level="sub")가 나오고,
 * 하위 폴더를 펼치면 채보가 나온다. 하위 폴더가 없는 큰 폴더(옛 응답)는 바로 채보를 보여 준다.
 * 제목 줄을 누르면 펼쳐지고, 처음 펼칠 때 채보를 받는다(접힌 폴더는 요청하지 않는다).
 * 개수·평균은 서버가 계산한 값 그대로다. 폴더의 모든 채보가 같은 단계 이상이면 서열표 묶음처럼 머리에 막대·배경을 주고 `SS↑`로도 적는다.
 * 폴더들은 카드 하나 안의 줄이다(카드는 부모가 그린다). 큰 폴더 48px, 하위 폴더 44px (2026-12-25, 시안 songs-final, DESIGN-UI 9장).
 */
export function FolderSection({
  userId,
  folder,
  includeZero,
  filters = EMPTY_SONG_FILTERS,
  level = "top",
  index,
}: {
  userId: number;
  folder: ChartFolderResponse;
  includeZero: boolean;
  /** 걸려 있는 검색·필터. 폴더 안 채보 목록도 같은 조건으로 받는다 */
  filters?: SongListFilters;
  /** top: 0.5 단위 큰 폴더, sub: 그 안의 0.05 단위 하위 폴더 */
  level?: "top" | "sub";
  /** 목록 안 번호. 처음 몇 줄의 막대만 채움 모션이 있다 */
  index?: number;
}) {
  const t = useTranslations();
  const isSub = level === "sub";
  const subFolders = folder.subFolders ?? [];
  const step: FolderStep = isSub ? "0.05" : "0.50";
  // 곡 상세에 갔다 뒤로 와도 펼친 폴더가 남도록 이 탭에 기억한다 (lib/open-keys.ts). 이름표는 단위와 시작 레벨이다.
  const openKey = `${step}:${folder.lo.toFixed(2)}`;
  const { keys: openKeys, setOpen: setFolderOpen } = useOpenKeys("songs");
  const open = openKeys.has(openKey);
  // 채보를 직접 보여 주는 폴더: 하위 폴더 또는, 하위 폴더가 없는 큰 폴더
  const showsCharts = isSub || subFolders.length === 0;
  // `더 보기` 한 번에 이어 받는 개수. 펼친 목록 아래에서 고르고, 모든 폴더가 같은 값을 쓴다
  const [size, setSize] = usePageSize("songs", CHARTS_PAGE_SIZE);
  const pages = useInfiniteQuery({
    queryKey: songListKeys.folder(userId, folder.lo, step, filters, size),
    queryFn: ({ pageParam, signal }) => fetchFolderCharts(folder.lo, step, pageParam, signal, filters, size),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
    enabled: open && showsCharts,
  });

  const title = folderTitle(folder);
  const loggedIn = isLoggedInViewer(userId);
  const reached = groupStage(folder);
  const average = folderAverage(folder, includeZero);
  const bodyId = `folder-${step}-${folder.lo.toFixed(2)}`;
  const HeadingTag = isSub ? "h3" : "h2";
  const chips = visibleChipsOf(folder);

  return (
    <section aria-label={t("Songs.levelFolderAria", { title })} className={`border-t border-row-line ${isSub ? "" : "first:border-t-0"} ${open ? "bg-table-head" : ""}`}>
      <HeadingTag>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setFolderOpen(openKey, !open)}
          data-stage={reached ?? undefined}
          className={`relative grid w-full items-center gap-2 pr-3 text-left hover:bg-table-head ${isSub ? "min-h-11 pl-5" : "min-h-12 pl-3"} ${
            loggedIn ? ROW_GRID : "grid-cols-[minmax(0,1fr)_auto_10px]"
          } ${reached ? "stage-tint" : ""}`}
        >
          {reached ? <span className="stage-bar absolute inset-y-0 left-0 w-1" aria-hidden="true" /> : null}
          <span className={`whitespace-nowrap font-num font-bold text-fg ${isSub ? "text-sm" : "text-[15px]"}`}>{title}</span>
          {loggedIn ? (
            <>
              <StageBar counts={folder} total={folder.total} className="stage-track h-[7px]" motionKey={`songs:${openKey}`} motionIndex={index} />
              {/* 넓은 화면은 접힌 채로도 단계별 개수가 보인다. 좁은 화면은 펼친 안의 첫 줄에 있다 */}
              <span className="hidden flex-wrap justify-end gap-x-3 text-xs text-fg-sub lg:flex">
                <StageCounts chips={chips} />
              </span>
              <span className="flex flex-col items-end whitespace-nowrap font-num text-xs leading-tight text-fg-sub">
                <span>
                  <span className="sr-only">{t("MyPage.rowRecorded")} </span>
                  {folder.recorded}/{folder.total}
                </span>
                {reached ? (
                  <span data-stage={reached} className="stage-text text-[10px] font-bold">
                    <span className="sr-only">{t("MyPage.allAtLeast", { stage: reached })}</span>
                    <span aria-hidden="true">{reached === "EXC" ? reached : `${reached}↑`}</span>
                  </span>
                ) : null}
              </span>
              {/* 접힌 줄은 소수 첫째 자리까지, 펼치면 정확한 둘째 자리까지 적는다 */}
              <span className="whitespace-nowrap text-right font-num text-sm font-bold text-fg">
                <span className="sr-only">{t("Songs.average")} </span>
                {average === null ? EMPTY_MARK : `${average.toFixed(open ? 2 : 1)}%`}
              </span>
            </>
          ) : (
            // 비로그인은 기록이 없어 막대·평균 대신 채보 수만 적는다
            <span className="font-num text-xs text-fg-sub">{t("Songs.chartCount", { count: folder.total })}</span>
          )}
          <span aria-hidden="true" className="text-[11px] text-fg-dim">
            {open ? "▴" : "▾"}
          </span>
        </button>
      </HeadingTag>
      <Collapse open={open} id={bodyId}>
        {() => (
          <>
            {loggedIn && chips.length > 0 ? (
              <p className={`flex flex-wrap gap-x-2.5 gap-y-0.5 pb-2.5 pr-3 text-xs text-fg-sub lg:hidden ${isSub ? "pl-5" : "pl-3"}`}>
                <StageCounts chips={chips} />
              </p>
            ) : null}
            {!showsCharts ? (
              subFolders.map((sub) => (
                <FolderSection key={sub.lo} userId={userId} folder={sub} includeZero={includeZero} filters={filters} level="sub" />
              ))
            ) : pages.isError ? (
              <ErrorRetry className="p-3" onRetry={() => void pages.refetch()} retrying={pages.isFetching}>
                {pages.error instanceof ApiError ? pages.error.message : t("Songs.loadFailed")}
              </ErrorRetry>
            ) : !pages.data ? (
              <p className="px-5 py-3 text-sm text-fg-sub">{t("Common.loading")}</p>
            ) : (
              // 곡 링크를 누르면 이 폴더의 조건을 기억해 둔다 -> 곡 상세의 이전/다음 곡 이동이 같은 목록을 쓴다(lib/detail-nav.ts)
              <div
                className="border-t border-row-line"
                onClick={(e) => {
                  const chartId = chartIdOfDetailLink(e.target);
                  if (chartId !== null) rememberDetailNav({ source: "songs", userId, lo: folder.lo, step, filters, size, current: chartId });
                }}
              >
                <ChartList
                  label={t("Songs.chartsAria", { title })}
                  rows={pages.data.pages.flatMap((p) => p.content)}
                  hasMore={pages.hasNextPage}
                  loadingMore={pages.isFetchingNextPage}
                  onMore={() => void pages.fetchNextPage()}
                  noRecord={loggedIn ? "text" : "hidden"}
                  paging={{ total: pages.data.pages[0].totalElements, size, onSizeChange: setSize }}
                />
              </div>
            )}
          </>
        )}
      </Collapse>
    </section>
  );
}

/** 0이 아닌 단계의 `SS 62` 목록. 단계 이름이 글자로 있어 색만으로 구분하지 않는다 */
function StageCounts({ chips }: { chips: ReturnType<typeof visibleChipsOf> }) {
  const t = useTranslations();
  return chips.map((chip) => (
    <span key={chip.key} className="whitespace-nowrap">
      <span data-stage={chip.stage ?? undefined} className={chip.stage ? "stage-text font-bold" : ""}>
        {chip.stage ? chip.label : t("Progress.belowS")}
      </span>{" "}
      <span className="font-num">{chip.count}</span>
    </span>
  ));
}
