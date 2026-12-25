"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Collapse } from "@/components/Collapse";
import { Pager, usePaged } from "@/components/Pager";
import { Skeleton } from "@/components/Skeleton";
import { FolderSection } from "@/components/songs/FolderSection";
import { SongListFilterPanel } from "@/components/songs/SongListFilterPanel";
import { SongCreateButton } from "@/components/songs/SongCreateButton";
import { SearchFocusButton } from "@/components/SearchFocusButton";
import { SongJumpCandidates } from "@/components/songs/SongJumpCandidates";
import { SongSearchBox } from "@/components/songs/SongSearchBox";
import { SongListSummary } from "@/components/songs/SongListSummary";
import { SongRequestLink } from "@/components/songs/SongRequestLink";
import { SongSuggestions } from "@/components/songs/SongSuggestions";
import { ApiError } from "@/lib/api";
import type { ChartFolderResponse } from "@/lib/api-types";
import {
  activeFilterCount,
  fetchChartFolders,
  isFiltering,
  songListKeys,
  type SongListFilters,
} from "@/lib/song-list";
import { isLoggedInViewer } from "@/lib/viewer";
import { ErrorRetry } from "@/components/ErrorRetry";
import { useTranslations } from "next-intl";
import type { Translator } from "@/i18n/translator";

/** 서버가 준 문구가 있으면 그대로, 없으면 일반 안내(현재 언어). t는 호출하는 컴포넌트의 번역기다(훅은 컴포넌트 안에서만 부를 수 있다). */
function errorMessage(error: unknown, t: Translator): string {
  return error instanceof ApiError ? error.message : t("Songs.loadFailed");
}

/** 곡 목록 검색 입력칸의 id. 좌측 하단 고정 버튼(SearchFocusButton)이 이 칸으로 포커스를 옮긴다. */
export const SONG_SEARCH_INPUT_ID = "song-search-input";

/**
 * 전체 곡 목록 (DESIGN-UI 9장). 레벨 폴더(0.5 단위) 목록이고, 검색하거나 필터를 쓰면 조건에 맞는 채보만으로 폴더가 다시 만들어진다(폴더는 유지).
 * 조건(filters)은 주소 쿼리가 갖고 있어 부모가 넘겨 준다(새로고침·뒤로 가기·링크 공유가 같은 화면을 만든다).
 * userId는 쿼리 키에 쓴다 — 계정이 바뀌어도 이전 사용자의 캐시를 보지 않게 한다.
 * 비로그인(ANONYMOUS_VIEWER_ID)이면 기록이 없으므로 요약·평균·`미플레이도 0%로 계산`을 그리지 않는다.
 */
export function SongListView({
  userId,
  filters,
  onFiltersChange,
  canRegister = false,
}: {
  userId: number;
  filters: SongListFilters;
  onFiltersChange: (next: SongListFilters) => void;
  /** ROOT·ADMIN이면 true. `곡 등록` 버튼을 보여 준다. 서버도 권한을 다시 검사한다. */
  canRegister?: boolean;
}) {
  const t = useTranslations();
  const loggedIn = isLoggedInViewer(userId);
  const [includeZero, setIncludeZero] = useState(false); // 끔(0% 미포함)이 기본 (DESIGN-UI 3장)
  const [filtersOpen, setFiltersOpen] = useState(false); // 모바일에서 필터 패널을 접어 둔다 (데스크톱은 항상 펼침)

  const folders = useQuery({
    queryKey: songListKeys.folders(userId, filters),
    queryFn: ({ signal }) => fetchChartFolders(signal, filters),
    // 필터를 바꾸는 동안 이전 목록을 잠깐 유지한다(버전 선택지·화면이 깜박이지 않게)
    placeholderData: keepPreviousData,
  });
  const filtering = isFiltering(filters);

  const filterCount = activeFilterCount(filters);
  const versions = folders.data?.versions ?? [];
  const total = folders.data ? t("Songs.totalSummary", { songs: folders.data.totalSongs, charts: folders.data.totalCharts }) : null;

  return (
    // 순서(2026-12-25, 시안 songs-final): 제목 → 내 기록 요약 → 검색·필터 → `미플레이도 0%로 계산` → 폴더 목록 한 카드
    <div className="flex flex-col gap-3">
      <SearchFocusButton targetId={SONG_SEARCH_INPUT_ID} />
      <div className="mb-1 flex items-start justify-between gap-3 md:items-center">
        <div>
          <h1 className="text-xl font-semibold text-fg">{t("Songs.title")}</h1>
          {total ? <p className="mt-1 text-sm text-fg-sub font-num">{total}</p> : null}
        </div>
        {canRegister ? <SongCreateButton /> : null}
      </div>

      {/* 비로그인은 기록이 없어 요약을 그리지 않는다. 받는 동안은 같은 높이를 비워 둬 검색창이 밀리지 않게 한다 */}
      {!loggedIn ? null : folders.data ? (
        <SongListSummary folders={folders.data.folders} filtering={filtering} />
      ) : folders.isError ? null : (
        <Skeleton label={t("MyPage.overallLoading")} className="h-[105px]" />
      )}

      {/* 데스크톱(md 이상)은 한 카드 안에 두 줄: 1줄 `검색창 · 미플레이도 0%로 계산`, 2줄 `파트 · 난이도 · 버전 · 초기화` */}
      <div className="flex flex-col md:gap-3 md:rounded-2xl md:border md:border-line md:bg-card md:px-4 md:py-3">
        <div className="flex flex-wrap items-center md:gap-x-4">
          <div className="flex min-w-0 flex-1 basis-60 items-center gap-2">
            <SongSearchBox id={SONG_SEARCH_INPUT_ID} value={filters.q} onCommit={(q) => onFiltersChange({ ...filters, q })} withIcon />
            <FilterIconButton count={filterCount} open={filtersOpen} onClick={() => setFiltersOpen((open) => !open)} />
          </div>
          {loggedIn ? (
            <div className="-mb-1 flex w-full justify-end md:mb-0 md:w-auto">
              {/* 켜면 기록 없는 채보를 0%로 넣은 평균이 된다. 전의 `0% 미포함 / 0% 포함`과 같은 값이고, 기본은 꺼짐이다 */}
              <label className="flex min-h-11 cursor-pointer items-center gap-1.5 text-xs text-fg-sub">
                <input type="checkbox" checked={includeZero} onChange={(e) => setIncludeZero(e.target.checked)} className="size-4 shrink-0 accent-[var(--check-line)]" />
                {t("MyPage.includeZero")}
              </label>
            </div>
          ) : null}
        </div>

        {/* 모바일: 필터 버튼으로 펼치는 패널. 데스크톱(md 이상)은 항상 보이는 둘째 줄 */}
        {/* 여닫을 때 높이가 부드럽게 바뀐다(D82 모션 PR 3). 넓은 화면은 늘 펼쳐 있고 모션이 없다 */}
        <Collapse open={filtersOpen} alwaysOnWide>
          {() => (
            <SongListFilterPanel
              id="song-filters"
              className={`${loggedIn ? "mt-1" : "mt-3"} flex flex-col gap-2 rounded-2xl border border-line bg-card p-4 md:mt-0 md:flex md:flex-row md:flex-wrap md:items-center md:gap-3 md:rounded-none md:border-0 md:bg-transparent md:p-0`}
              filters={filters}
              versions={versions}
              onChange={onFiltersChange}
            />
          )}
        </Collapse>
      </div>

      {/* 검색어에 맞는 채보의 바로가기 후보(누르면 곡 상세). 아래 폴더 목록은 같은 검색어로 걸러진다 */}
      <SongJumpCandidates userId={userId} query={filters.q} />

      {folders.isError ? (
        <ErrorRetry onRetry={() => void folders.refetch()} retrying={folders.isFetching}>
          {errorMessage(folders.error, t)}
        </ErrorRetry>
      ) : !folders.data ? (
        <p className="text-sm text-fg-sub">{t("Common.loading")}</p>
      ) : folders.data.folders.length === 0 ? (
        <div>
          <p className="text-sm text-fg-sub">{filtering ? t("Songs.noMatch") : t("Songs.noSongs")}</p>
          {filters.q.trim() !== "" ? (
            <>
              <SongSuggestions query={filters.q} onPick={(title) => onFiltersChange({ ...filters, q: title })} />
              <SongRequestLink query={filters.q} />
            </>
          ) : null}
        </div>
      ) : (
        <PagedFolders userId={userId} folders={folders.data.folders} includeZero={includeZero} filters={filters} />
      )}
    </div>
  );
}

/** 레벨 폴더가 많아 10개씩 나눠 보여 준다. 필터를 바꿔 폴더 수가 줄면 마지막 페이지로 당겨진다(usePaged). */
function PagedFolders({
  userId,
  folders,
  includeZero,
  filters,
}: {
  userId: number;
  folders: readonly ChartFolderResponse[];
  includeZero: boolean;
  filters: SongListFilters;
}) {
  const { page, totalPages, pageItems, setPage } = usePaged(folders);
  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        {pageItems.map((folder, index) => (
          <FolderSection key={folder.lo} index={index} userId={userId} folder={folder} includeZero={includeZero} filters={filters} />
        ))}
      </div>
      <Pager page={page} totalPages={totalPages} onChange={setPage} />
    </div>
  );
}

/**
 * 모바일의 `필터` 아이콘 버튼(44px). 데스크톱은 필터가 늘 보여서 없다.
 * 아이콘만 보이므로 이름을 글자로 갖고, 적용 중인 개수는 이름(`필터 3`)과 숫자 배지로 알린다.
 */
function FilterIconButton({ count, open, onClick }: { count: number; open: boolean; onClick: () => void }) {
  const t = useTranslations("Songs");
  const label = count > 0 ? t("filterCount", { count }) : t("filter");
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={open}
      aria-controls="song-filters"
      onClick={onClick}
      className={`motion-press relative grid min-h-11 w-11 shrink-0 place-items-center rounded-xl border text-fg hover:bg-table-head md:hidden ${
        open ? "border-chip-on-bg bg-table-head" : "border-ctl"
      }`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M4 6h16M7 12h10M10 18h4" />
      </svg>
      {count > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-chip-on-bg px-1 font-num text-[11px] font-bold leading-none text-chip-on-fg"
        >
          {count}
        </span>
      ) : null}
    </button>
  );
}
