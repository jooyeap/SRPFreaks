"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { SearchFocusButton } from "@/components/SearchFocusButton";
import { ScrollTopButton } from "@/components/ScrollTopButton";
import { SongCreateButton } from "@/components/songs/SongCreateButton";
import { HiddenChartsNotice } from "@/components/table/HiddenChartsNotice";
import { TableFilterPanel } from "@/components/table/TableFilterPanel";
import { TablePageHead } from "@/components/table/TablePageHead";
import { TableOverviewCard, type TableOverview } from "@/components/table/TableOverviewCard";
import { TABLE_SEARCH_INPUT_ID, TableSearch } from "@/components/table/TableSearch";
import { TableToolbar } from "@/components/table/TableToolbar";
import { PatternGridView } from "@/components/table/PatternGridView";
import { TierTileGrid, type TierTile } from "@/components/table/TierTileGrid";
import { ApiError } from "@/lib/api";
import { tableNameLabel } from "@/lib/chart-labels";
import {
  allGroupsKey,
  decidedGroups,
  fetchAllTierGroups,
  fetchDifficultyTables,
  filterTierGroup,
  pickRatingTable,
  tableKeys,
  type TableFilters,
} from "@/lib/difficulty-table";
import { fetchMyPlayLevel, skillKeys } from "@/lib/rating";
import { changedFilterCount, DEFAULT_VIEW_STATE, viewStateToQuery, type TableViewState } from "@/lib/table-view-state";
import { hiddenCharts } from "@/lib/table-hidden";
import { averageTenth, defaultOrder, layoutTiles, type TileOrder } from "@/lib/table-tiles";
import { ErrorRetry } from "@/components/ErrorRetry";
import { isLoggedInViewer } from "@/lib/viewer";
import { useTranslations } from "next-intl";
import type { TierGroupResponse } from "@/lib/api-types";
import type { Translator } from "@/i18n/translator";

/** 처음 하는 사람에게 권하는 난이도. 시작 안내 문구(`Table.tilesStartHint`)의 숫자와 같다 */
const START_TIER = 5.0;

/** 화면 구역의 세로 간격. 불러오는 중·오류에서도 같은 간격이다 */
const STACK = "flex flex-col gap-2.5";

function errorMessage(error: unknown, t: Translator): string {
  return error instanceof ApiError ? error.message : t("Table.loadFailed");
}

/** 묶음들의 기록 수와 단계별 개수를 모두 더한다 */
function sumOverview(groups: readonly TierGroupResponse[]): TableOverview {
  const sum: TableOverview = { total: 0, recorded: 0, exc: 0, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 0 };
  const keys = Object.keys(sum) as (keyof TableOverview)[];
  for (const group of groups) for (const key of keys) sum[key] += group[key];
  return sum;
}

/**
 * 서열표 첫 화면(2026-11-05 개편). 난이도 묶음을 타일 격자로 보여 주고, 타일을 누르면 그 난이도 폴더(/table/folder/{tier})로 간다.
 * 채보 줄·묶음 펼침·페이지는 이 화면에 없다(폴더 화면이 맡는다).
 *
 * 순서(2026-12-25 개정): 제목과 제공 표기 → 요약 카드 → 버튼 한 줄(검색·정렬·필터는 아이콘) → 숨김 안내 → 타일.
 * 타일이 휴대폰 첫 화면에 들어오게 하려고 첫 방문 안내 상자를 없앴다. 그 설명은 요약 카드의 `?`에 있다.
 *
 * 데이터: 난이도 바로가기와 같은 "서열표 전체 묶음"(allGroupsKey)을 한 번 받아 쓴다. 필터(추천·속성)는 서버에 다시 묻지 않고
 * 받아 둔 채보에 화면에서 적용해 타일 숫자(n/전체)를 다시 센다(filterTierGroup). 그래서 필터를 바꿔도 요청이 늘지 않는다.
 * 내 평균 난이도는 세트리스트 추천과 같은 서버 계산(`GET /skills/me/play-level`, PlayLevelEstimator)을 그대로 쓴다. 화면에서 다시 계산하지 않는다.
 * userId를 쿼리 키에 넣는 이유: 로그아웃 후 다른 계정으로 로그인했을 때 이전 사용자의 기록 캐시가 보이지 않게 하려는 것이다.
 */
export function DifficultyTableView({
  userId,
  canRegister = false,
  state: controlledState,
  onStateChange,
}: {
  userId: number;
  canRegister?: boolean;
  /**
   * 필터·타일 순서(보기 상태). 서열표 페이지가 주소 쿼리에서 읽어 넘기면 폴더에 갔다 뒤로 와도 그대로 남는다.
   * 넘기지 않으면 이 컴포넌트가 스스로 갖는다(처음에는 기본 상태).
   */
  state?: TableViewState;
  onStateChange?: (next: TableViewState) => void;
}) {
  const t = useTranslations();
  const [innerState, setInnerState] = useState<TableViewState>(DEFAULT_VIEW_STATE);
  const view = controlledState ?? innerState;
  const updateView = useCallback(
    (patch: Partial<TableViewState>) => {
      const next = { ...view, ...patch };
      if (onStateChange) onStateChange(next);
      else setInnerState(next);
    },
    [view, onStateChange],
  );
  const { filters } = view;
  const [filtersOpen, setFiltersOpen] = useState(false); // 필터 패널은 버튼으로 연다(처음에는 접혀 있다)
  const [searchOpen, setSearchOpen] = useState(false); // 검색칸은 아이콘으로 연다
  const searchTextRef = useRef(""); // 지금 입력된 검색어. 글자가 있으면 접지 않는다(누를 때만 읽어서 state가 아니다)
  const unfoldedRef = useRef(false); // 타일의 먼 난이도를 펴 두었는지(`폴더 열기`가 돌아올 자리를 기억할 때 읽는다)
  const rememberUnfolded = useCallback((unfolded: boolean) => {
    unfoldedRef.current = unfolded;
  }, []);
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const loggedIn = isLoggedInViewer(userId);

  const tables = useQuery({
    queryKey: tableKeys.list,
    queryFn: ({ signal }) => fetchDifficultyTables(signal),
    select: pickRatingTable,
  });
  const table = tables.data ?? null;

  // 서열표 전체 묶음. 홈·곡 상세·폴더 화면과 같은 키라 캐시를 함께 쓴다
  const allGroups = useQuery({
    queryKey: allGroupsKey(userId, table?.id ?? 0),
    queryFn: ({ signal }) => fetchAllTierGroups(table?.id ?? 0, signal),
    enabled: table !== null,
  });

  // 내 평균 난이도(홈 진행도 카드와 같은 키). 비로그인은 부르지 않는다. 실패하면 평균 없이 그린다
  const playLevel = useQuery({
    queryKey: skillKeys.playLevel(userId),
    queryFn: ({ signal }) => fetchMyPlayLevel(signal),
    enabled: loggedIn,
  });
  const average = playLevel.data?.status === "READY" && playLevel.data.tier !== null ? averageTenth(playLevel.data.tier) : null;

  const decided = useMemo(() => (allGroups.data ? decidedGroups(allGroups.data) : []), [allGroups.data]);
  // 필터와 무관한 내 전체 기록. 요약 카드의 숫자·막대와 "기록 없음" 판단에 쓴다
  const overview = useMemo(() => sumOverview(decided), [decided]);
  // 타일: 곡이 있는 난이도만(필터를 적용한 뒤 0개인 난이도는 타일을 만들지 않는다). 미정 묶음은 decidedGroups가 이미 뺐다
  const tiles = useMemo<TierTile[]>(
    () =>
      decided.flatMap((g) => {
        const f = filterTierGroup(g, filters);
        return g.tier !== null && f.total > 0
          ? [{ tier: g.tier, total: f.total, recorded: f.recorded, exc: f.exc, fc: f.fc, ss: f.ss, sPlus: f.sPlus, s: f.s, belowS: f.belowS }]
          : [];
      }),
    [decided, filters],
  );

  const hidden = useMemo(() => hiddenCharts(decided, filters, view.mode), [decided, filters, view.mode]);

  // 필터를 바꾸면 보기 상태만 바뀐다(타일은 화면에서 다시 센다)
  function changeFilter(next: Partial<TableFilters>) {
    updateView({ filters: { ...filters, ...next }, page: 0 });
  }

  // 안내 줄은 누르면 사라진다. 키보드 위치를 잃지 않게 바로 위의 필터 버튼으로 옮긴다
  function showAllCharts(clear: Partial<TableFilters>) {
    changeFilter(clear);
    filterButtonRef.current?.focus({ preventScroll: true });
  }

  // flushSync: 검색칸을 바로 그려야 같은 누름 안에서 포커스를 줄 수 있다(iOS는 누름이 끝난 뒤의 포커스로는 키보드를 올리지 않는다)
  function openSearch() {
    flushSync(() => setSearchOpen(true));
  }
  function toggleSearch() {
    if (searchOpen && searchTextRef.current === "") {
      setSearchOpen(false);
      return;
    }
    openSearch();
    document.getElementById(TABLE_SEARCH_INPUT_ID)?.focus();
  }

  if (tables.isPending) {
    return (
      <div className={STACK}>
        <TablePageHead />
        <p className="text-sm text-fg-sub">{t("Common.loading")}</p>
      </div>
    );
  }
  if (tables.isError) {
    return (
      <div className={STACK}>
        <TablePageHead />
        <ErrorRetry onRetry={() => void tables.refetch()} retrying={tables.isFetching}>
          {errorMessage(tables.error, t)}
        </ErrorRetry>
      </div>
    );
  }
  if (!table) {
    return (
      <div className={STACK}>
        <TablePageHead />
        <p className="text-sm text-fg-sub">{t("Home.tableEmpty")}</p>
      </div>
    );
  }

  const order: TileOrder = view.order ?? defaultOrder(average !== null);
  const waiting = allGroups.isPending || (loggedIn && playLevel.isPending); // 평균이 늦게 도착하면 타일 배치(접힘)가 바뀌므로 둘 다 기다린다
  // 정렬을 직접 고른 적이 있을 때만 순서를 글자로 보인다(기본 순서는 타일 숫자로 알 수 있다)
  const orderText = view.order !== null ? t("Table.orderNow", { order: t(order === "hard" ? "Table.tilesOrderHard" : "Table.tilesOrderEasy") }) : null;
  const filterCount = changedFilterCount(filters, view.mode);
  // `폴더 열기`: 평균이 있으면 평균 타일의 난이도, 시작 안내면 5.0(안내 문구의 난이도). 지금 타일이 없으면 링크를 두지 않는다
  const openTier =
    average !== null
      ? layoutTiles(tiles, average, order).averageTier
      : overview.recorded === 0 && tiles.some((tile) => tile.tier === START_TIER)
        ? START_TIER
        : null;
  const query = viewStateToQuery(view);
  return (
    <div className={STACK}>
      {/* 버튼은 ROOT·ADMIN만: 곡과 채보를 등록하면서 이 서열표에도 추가한다 */}
      <TablePageHead tableName={tableNameLabel(table.name, t)} action={canRegister ? <SongCreateButton tableId={table.id} /> : null} />

      {allGroups.isError ? (
        <ErrorRetry onRetry={() => void allGroups.refetch()} retrying={allGroups.isFetching}>
          {errorMessage(allGroups.error, t)}
        </ErrorRetry>
      ) : waiting ? (
        <p className="text-sm text-fg-sub">{t("Common.loading")}</p>
      ) : (
        <>
          {/* 넓은 화면(1024px 이상)에서는 요약 카드 오른쪽에 버튼 줄을 둔다. 좁으면 지금처럼 위아래다.
              검색칸과 필터는 이 줄 아래에 화면 폭 전체로 펼쳐진다 */}
          <div className={`${STACK} lg:flex-row lg:items-center lg:gap-4`}>
            <TableOverviewCard
              overview={overview}
              average={average}
              openTier={openTier}
              returnState={() => ({ query, unfolded: view.mode === "folder" && unfoldedRef.current })}
            />

            {/* 보기 방식·정렬은 주소에 남아 폴더 상세에서 돌아와도 유지된다 */}
            <TableToolbar
              mode={view.mode}
              onModeChange={(mode) => updateView({ mode })}
              searchOpen={searchOpen}
              onSearch={toggleSearch}
              order={order}
              onOrderChange={(next) => updateView({ order: next })}
              filterCount={filterCount}
              filtersOpen={filtersOpen}
              onFilters={() => setFiltersOpen((open) => !open)}
              filterButtonRef={filterButtonRef}
            />
          </div>
          {searchOpen ? (
            <div id="table-search">
              <TableSearch
                userId={userId}
                groups={decided}
                onTextChange={(text) => {
                  searchTextRef.current = text;
                }}
              />
            </div>
          ) : (
            // 넓은 화면의 왼쪽 아래 고정 버튼: 접혀 있으면 펼친 뒤 포커스를 옮긴다
            <SearchFocusButton targetId={TABLE_SEARCH_INPUT_ID} onBeforeFocus={openSearch} />
          )}
          {filtersOpen ? (
            <div id="table-filters" className="motion-reveal flex flex-col gap-2 rounded-2xl border border-line bg-card p-4 md:flex-row md:flex-wrap md:items-center md:gap-x-5 md:gap-y-2">
              <TableFilterPanel filters={filters} onChange={changeFilter} hidePattern={view.mode === "pattern"} />
              <p className="break-keep text-xs text-fg-dim md:w-full">{t("Table.patternBasis")}</p>
            </div>
          ) : null}

          <HiddenChartsNotice hidden={hidden} orderText={orderText} onShowAll={() => (hidden ? showAllCharts(hidden.clear) : undefined)} />

          {view.mode === "pattern" ? (
            decided.length === 0 ? (
              <p className="text-sm text-fg-sub">{t("Songs.noMatch")}</p>
            ) : (
              <PatternGridView groups={decided} filters={filters} average={average} order={order} returnQuery={query} />
            )
          ) : tiles.length === 0 ? (
            <p className="text-sm text-fg-sub">{t("Songs.noMatch")}</p>
          ) : (
            // key: 순서나 필터가 바뀌면 접힘 상태를 처음(접힘)으로 돌린다
            <TierTileGrid
              key={`${order}|${filters.recommend.join()}|${filters.pattern.join()}`}
              tiles={tiles}
              average={average}
              order={order}
              label={t("Table.tierList")}
              returnQuery={query}
              onUnfoldedChange={rememberUnfolded}
            />
          )}
        </>
      )}
      <ScrollTopButton />
    </div>
  );
}
