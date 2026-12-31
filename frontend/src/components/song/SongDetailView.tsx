"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { TierArrival } from "@/lib/tier-arrival";
import { RecordDialog } from "@/components/record/RecordDialog";
import { ListAddButton } from "@/components/mylists/ListAddButton";
import { ChartAddDialog } from "@/components/song/ChartAddDialog";
import { SongEditDialog, type SongEditTarget } from "@/components/song/SongEditDialog";
import { SongManageDialog } from "@/components/song/SongManageDialog";
import { JacketUploadDialog } from "@/components/song/JacketUploadDialog";
import { useJackets } from "@/lib/jackets";
import { SONG_CARD, SONG_CARD_TITLE } from "@/components/song/card-style";
import { MyRecordCard } from "@/components/song/MyRecordCard";
import { RivalRecordsCard } from "@/components/rivals/RivalRecordsCard";
import { ChartStatsCard } from "@/components/song/ChartStatsCard";
import { PeerStatsCard } from "@/components/song/PeerStatsCard";
import { RatingCutlineCard } from "@/components/song/RatingCutlineCard";
import { SeasonScoreCard } from "@/components/season/SeasonScoreCard";
import { SeasonPending } from "@/components/season/SeasonPending";
import { SongRankingCard } from "@/components/song/SongRankingCard";
import { NextSeasonChangeCard } from "@/components/season/NextSeasonChangeCard";
import { TierHistorySection } from "@/components/song/TierHistorySection";
import { SongNavBar } from "@/components/song/SongNavBar";
import { useDetailNav } from "@/components/song/use-detail-nav";
import { SongHeader } from "@/components/song/SongHeader";
import { SongCompactBar } from "@/components/song/SongCompactBar";
import { TableEntryEditDialog, type TableEntryTarget } from "@/components/song/TableEntryEditDialog";
import { InfoCards, LevelTable, songsDetailHref } from "@/components/song/SongInfo";
import { GroupSongList, OtherCharts, tableDetailHref, type OtherChart } from "@/components/song/TableContext";
import { NearbyFolders, TierProgressCard } from "@/components/song/TierProgressCards";
import { SongDetailTabs, type SongDetailTabItem } from "@/components/song/SongDetailTabs";
import { TableSummaryStrip } from "@/components/song/TableSummaryStrip";
import { ApiError } from "@/lib/api";
import { fetchDifficultyTables, pickRatingTable, tableKeys } from "@/lib/difficulty-table";
import { currentTableValues, tierGroupsOptions } from "@/lib/season-table";
import { difficultyLabel, formatTier, partLabel } from "@/lib/format";
import { availableCombos } from "@/lib/song-admin";
import { useRecordDelete } from "@/components/RecordDeleteProvider";
import { fetchBestRecord, recordKeys } from "@/lib/records";
import { entriesOfSong, fetchSongDetail, findChart, resolveChart, songKeys, sortCharts, type SongDetailOrigin } from "@/lib/songs";
import { ErrorRetry } from "@/components/ErrorRetry";
import { runAfterHistorySettled } from "@/lib/history-layers";
import { DEFAULT_SONG_DETAIL_TAB, songDetailTabsFor, visibleSongDetailTab, type SongDetailTab } from "@/lib/song-detail-tab";
import { useCollapsingHeader, useSongBarScrollPadding } from "@/lib/use-collapsing-header";
import { useSeasonMode } from "@/lib/season-mode";
import { isLoggedInViewer } from "@/lib/viewer";
import { useTranslations } from "next-intl";
import { LoginLink } from "@/components/LoginLink";
import type { Translator } from "@/i18n/translator";
import { BACK_BUTTON_CLASS, BackArrow } from "@/components/BackArrow";

function errorMessage(error: unknown, t: Translator): string {
  if (error instanceof ApiError) {
    return error.status === 404 ? t("Songs.notFoundSong") : error.message;
  }
  return t("Song.loadFailed");
}

/**
 * 곡 상세. 어디서 들어왔는지(origin)에 따라 구성이 다르다 (DESIGN-UI 6장).
 *  - table: 서열표 요약 줄, 속성 칩, 마지막 탭이 `서열표`(난이도 진행도, 폴더별 진행, 변경 이력)
 *  - songs: 마지막 탭이 `정보`(버전, 레벨 정보 표, 변경 이력). 속성은 표시하지 않는다
 * `내 기록` 아래는 탭으로 나눈다(2026-12-25): `비교 | 레이팅 | 다른 곡 | 서열표(정보)`.
 * 서열표 전체는 한 번만 받아서(묶음 단위 페이지를 이어 붙임) 기준 난이도, 추천, 내 기록, 묶음 통계를 모두 여기서 꺼낸다.
 * 서열표를 못 받아도(서열표가 없거나 오류) 곡 정보와 기록 등록은 그대로 쓸 수 있게, 서열표 쪽 칸만 비워 둔다.
 */
export function SongDetailView({
  songId,
  chartId,
  origin,
  userId,
  canEditTable = false,
  canEditJacket = false,
  tierArrival = null,
  tab: tabProp,
  onTabChange,
}: {
  songId: number;
  chartId: number | null;
  origin: SongDetailOrigin;
  userId: number;
  /** ROOT·ADMIN이면 true. 서열표 값(기준 난이도·추천도·속성) 수정 버튼을 보여 준다. 서버도 권한을 다시 검사한다. */
  canEditTable?: boolean;
  /** ROOT면 true. `관리`에 `재킷 바꾸기`를 보여 준다(공식 목록에 없는 곡의 재킷을 직접 넣는다). 서버도 권한을 다시 검사한다 */
  canEditJacket?: boolean;
  /** 서열표 변경 알림(D61)에서 왔을 때 알림에 있던 전·후 값. 바뀐 카드를 잠깐 강조하고 이전 값을 같이 보여 준다 */
  tierArrival?: TierArrival | null;
  /** 고른 탭. 페이지가 주소(`?tab=`)에서 읽어 넘긴다. 주지 않으면 이 화면이 스스로 갖는다(처음은 `비교`) */
  tab?: SongDetailTab;
  onTabChange?: (tab: SongDetailTab) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const seasonOn = useSeasonMode();
  // 처음 받은 값만 기억하고 주소에서는 지운다: 새로고침·뒤로 가기로 다시 열면 평소 화면이다.
  // useState의 처음 값은 첫 렌더 때만 쓰이므로, 주소가 바뀌어 prop이 null이 돼도 이 화면에 있는 동안은 남는다.
  const [arrival] = useState(tierArrival);
  useEffect(() => {
    if (!tierArrival) return;
    const url = new URL(window.location.href);
    for (const key of ["from", "bt", "at", "bs", "as"]) url.searchParams.delete(key);
    url.searchParams.set("from", "table");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    // 처음 한 번만 지우면 된다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [localTab, setLocalTab] = useState<SongDetailTab>(DEFAULT_SONG_DETAIL_TAB);
  const tab = tabProp ?? localTab;
  const [recordOpen, setRecordOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<TableEntryTarget | null>(null);
  const [songEdit, setSongEdit] = useState<SongEditTarget | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [chartAddOpen, setChartAddOpen] = useState(false);
  const [jacketOpen, setJacketOpen] = useState(false);
  const { urlOf: jacketUrlOf, visible: jacketsVisible } = useJackets();

  const song = useQuery({
    queryKey: songKeys.detail(songId),
    queryFn: ({ signal }) => fetchSongDetail(songId, signal),
  });

  const tables = useQuery({
    queryKey: tableKeys.list,
    queryFn: ({ signal }) => fetchDifficultyTables(signal),
    select: pickRatingTable,
  });
  const tableId = tables.data?.id ?? null;
  const groupsQuery = useQuery(tierGroupsOptions(seasonOn, userId, tableId));
  const groups = groupsQuery.data ?? null;

  // 이전/다음 곡 이동: 열린 창이 있으면 스와이프를 끈다. 바는 목록에서 들어온 기억이 지금 채보와 맞을 때만 보인다(use-detail-nav)
  const dialogOpen = recordOpen || editTarget !== null || songEdit !== null || manageOpen || chartAddOpen || jacketOpen;
  const nav = useDetailNav({ origin, chartId, userId, groups, swipeEnabled: !dialogOpen, tab });
  const navBar = nav.view ? (
    <>
      {/* 아래 고정 바에 마지막 줄이 가려지지 않게 그 높이만큼 비운다 */}
      <div aria-hidden="true" className="h-14" />
      <SongNavBar view={nav.view} onStep={(direction) => void nav.go(direction)} />
    </>
  ) : null;

  const chart = song.data ? resolveChart(song.data.difficulties, chartId) : null;
  const found = chart && groups ? findChart(groups, chart.id) : null;

  // 내리면 곡 정보가 위쪽 바로 모인다(2026-12-25). 곡·채보·재킷 표시처럼 머리 모양이 바뀌는 값이 달라지면 자리를 다시 잰다
  const collapseRef = useCollapsingHeader([song.data?.id, chart?.id, found !== null, jacketsVisible].join(":"));
  useSongBarScrollPadding();

  const loggedIn = isLoggedInViewer(userId);
  const best = useQuery({
    queryKey: recordKeys.bestOfChart(userId, chart?.id ?? 0),
    queryFn: ({ signal }) => fetchBestRecord(chart?.id ?? 0, signal),
    enabled: chart !== null && loggedIn, // 비로그인(D43)은 내 기록이 없으므로 /records를 부르지 않는다(401 방지)
  });

  // 삭제 대기 중인 기록이 그 채보의 최고 기록이면 "내 기록"에서 바로 뺀다(RecordDeleteProvider). 확정되면 쿼리가 새로 받아진다
  const { hiddenIds: hiddenRecordIds } = useRecordDelete();
  const bestRecord = best.data && !hiddenRecordIds.has(best.data.id) ? best.data : null;

  // 서열표를 받은 뒤에만 수정할 수 있다 (표 id와 현재 값이 필요하다). 표에 없는 채보는 "추가"가 된다.
  const openTableEdit = () => {
    if (!chart || !song.data || tableId === null) {
      return;
    }
    setEditTarget({
      tableId,
      songDifficultyId: chart.id,
      songId: song.data.id,
      title: song.data.title,
      part: chart.instrumentPart,
      difficulty: chart.difficultyType,
      level: chart.level,
      // 다음 시즌 모드에서도 지금 시즌의 값으로 연다(currentTableValues)
      ...(found ? currentTableValues(found.group.tier, found.entry) : { tier: null, entry: null }),
    });
  };
  // isSuccess: 서열표를 못 받았을 때(오류)는 found가 null이라 "추가"로 보이는데, 저장하면 이미 있는 줄을 빈 값으로 덮어쓸 수 있어서 숨긴다.
  const canShowTableEdit = canEditTable && chart !== null && tableId !== null && groupsQuery.isSuccess;

  // 뒤로가기 버튼은 하나뿐이다: 첫 줄에 있다가 스크롤하면 그대로 화면 위에 붙어(sticky) 모인 바의 버튼이 된다.
  // 버튼 칸은 아래 여백을 음수로 줘서 자리를 차지하지 않고, 같은 줄의 글자(label)는 보통 스크롤대로 지나가며 흐려진다.
  const backBar = (
    <>
      <div className="sticky top-[calc(var(--top-banner-h,0px)+env(safe-area-inset-top)+6px)] z-[22] -mb-[60px] h-11 self-start compact:top-[calc(var(--top-banner-h,0px)+env(safe-area-inset-top)+10px)] compact:-mb-[52px] compact:h-9">
        <button
          type="button"
          onClick={() => router.back()}
          aria-label={t("Song.back")}
          title={t("Song.back")}
          className={`${BACK_BUTTON_CLASS} bg-page`}
        >
          <BackArrow />
        </button>
      </div>
      <div data-collapse="label" className="flex h-11 items-center justify-between gap-3 compact:h-9">
        <span aria-hidden="true" className="w-11 shrink-0" />
        <span className="text-sm font-semibold text-fg">{t("Songs.detailTitle")}</span>
        {origin === "table" && found ? (
          <span className="rounded-lg border border-ctl px-2 py-0.5 text-xs text-fg-sub">
            {t.rich("Song.tableHeading", { tier: formatTier(found.group.tier, t), num: (chunks) => <span className="font-num">{chunks}</span> })}
          </span>
        ) : (
          <span aria-hidden="true" className="w-12" />
        )}
      </div>
    </>
  );

  if (song.isPending) {
    return (
      <div className="flex flex-col gap-4">
        {backBar}
        <p className="text-sm text-fg-sub">{t("Common.loading")}</p>
        {navBar}
      </div>
    );
  }
  if (song.isError) {
    return (
      <div className="flex flex-col gap-4">
        {backBar}
        <ErrorRetry onRetry={() => void song.refetch()} retrying={song.isFetching}>
          {errorMessage(song.error, t)}
        </ErrorRetry>
        {navBar}
      </div>
    );
  }

  const data = song.data;
  const isTable = origin === "table";
  // 서열표에서 들어왔는데 이 채보가 서열표에 없다면 곡 목록 구성처럼 보여 주지 않고, 서열표 쪽 칸에 안내만 둔다
  const myRecord = loggedIn ? (
    <MyRecordCard
      mine={found?.entry.mine ?? null}
      best={bestRecord}
      noRecordKnown={best.isSuccess && bestRecord === null}
      chart={chart ? { part: chart.instrumentPart, difficulty: chart.difficultyType, level: chart.level } : null}
      emphasizeSrn={isTable}
      arrival={arrival}
      onRecord={() => setRecordOpen(true)}
    />
  ) : (
    // 비로그인 방문자(D43): 곡 정보는 보이지만 내 기록은 로그인해야 입력·표시된다
    <section aria-label={t("Song.myRecord")} className={`flex flex-col items-start gap-3 ${SONG_CARD}`}>
      <h2 className={SONG_CARD_TITLE}>{t("Song.myRecord")}</h2>
      <p className="text-sm text-fg-sub">{t("Songs.loginToRecord")}</p>
      <LoginLink className="inline-flex min-h-11 items-center rounded-xl border border-ctl px-4 text-sm text-fg hover:bg-table-head">
        {t("Nav.login")}
      </LoginLink>
    </section>
  );

  // 이 곡의 다른 채보. 서열표에서 왔으면 서열표에 있는 채보만, 곡 목록에서 왔으면 곡의 모든 채보다
  const otherCharts: OtherChart[] = isTable
    ? entriesOfSong(groups ?? [], data.id)
        .filter((e) => e.songDifficultyId !== chart?.id)
        .map((e) => ({ id: e.songDifficultyId, part: e.part, difficulty: e.difficulty, level: e.level, href: tableDetailHref(e), mine: e.mine }))
    : sortCharts(data.difficulties)
        .filter((c) => c.id !== chart?.id)
        .map((c) => ({
          id: c.id,
          part: c.instrumentPart,
          difficulty: c.difficultyType,
          level: c.level,
          href: songsDetailHref(data.id, c.id),
          // 서열표에 없는 채보는 여기서 내 기록을 알 수 없다(undefined). `기록 없음`이라고 적지 않는다
          mine: groups ? findChart(groups, c.id)?.entry.mine : undefined,
        }));

  const tabContent: Record<SongDetailTab, SongDetailTabItem> = {
    compare: {
      key: "compare",
      label: t("Song.tabCompare"),
      render: () =>
        chart ? (
          <>
            {/* 곡별 순위 요약(D74): 카드 맨 아래 `전체 순위` 링크가 전체 순위 화면으로 간다 */}
            <SongRankingCard songId={songId} chartId={chart.id} userId={userId} />
            {/* 라이벌 기록(D56): 라이벌이 없으면 카드가 스스로 그리지 않는다 */}
            <RivalRecordsCard viewerId={userId} songDifficultyId={chart.id} />
            {/* 같은 티어 유저 기록(D53): 곡 목록에서 왔거나 서열표에 있는 채보일 때 */}
            {!isTable || found ? seasonOn ? <SeasonPending title={t("PeerStats.title")} /> : <PeerStatsCard chartId={chart.id} userId={userId} /> : null}
            {/* 플레이어 통계(D77): ROOT·ADMIN에게만. 공개 유저 기록의 인원·평균·폴더 대비를 숫자로만 보여 준다(서버도 ADMIN 미만은 403) */}
            {canEditTable && (!isTable || found) ? <ChartStatsCard chartId={chart.id} viewerId={userId} /> : null}
          </>
        ) : null,
    },
    rating: {
      key: "rating",
      label: t("Song.tabRating"),
      // 레이팅 보더 · 목표 달성률 시뮬레이션(D71): 레이팅 대상이 아니면 카드를 숨기고 안내 한 줄만 보인다
      render: () => (chart ? seasonOn ? <SeasonScoreCard chartId={chart.id} userId={userId} tier={found?.group.tier ?? null} recorded={found?.entry.mine != null} /> : <RatingCutlineCard chartId={chart.id} userId={userId} /> : null),
    },
    songs: {
      key: "songs",
      label: t("Song.tabSongs"),
      render: () => (
        <>
          <OtherCharts charts={otherCharts} />
          {found ? (
            <GroupSongList
              group={found.group}
              index={found.index}
              hrefOf={isTable ? tableDetailHref : (entry) => songsDetailHref(entry.songId, entry.songDifficultyId)}
            />
          ) : groupsQuery.isPending && tableId !== null ? (
            <p className="px-1 text-sm text-fg-sub">{t("Song.tableLoading")}</p>
          ) : (
            <p className="px-1 text-sm text-fg-sub">{t("Song.notInTable")}</p>
          )}
        </>
      ),
    },
    info: {
      key: "info",
      label: isTable ? t("Song.tabTable") : t("Song.tabInfo"),
      render: () => (
        <>
          {isTable ? (
            found && groups ? (
              <>
                <TierProgressCard group={found.group} entry={found.entry} />
                <NearbyFolders groups={groups} tier={found.group.tier} />
              </>
            ) : null
          ) : (
            <>
              <LevelTable song={data} selectedId={chart?.id ?? null} groups={groups} />
              <InfoCards song={data} />
            </>
          )}
          {seasonOn ? <NextSeasonChangeCard viewerId={userId} songId={data.id} /> : null}
          <TierHistorySection songId={data.id} />
        </>
      ),
    },
  };

  return (
    // 좌우 스와이프: 세로 스크롤은 브라우저에 맡기고(pan-y) 확대(pinch-zoom)도 막지 않는다. 가로 스크롤 표·입력 칸·열린 창에서는 시작하지 않는다(useSwipeNav)
    <div ref={collapseRef} {...nav.swipe} className={`flex flex-col gap-4 ${nav.view ? "touch-pan-y touch-pinch-zoom" : ""}`}>
      <SongCompactBar floating songId={data.id} title={data.title} chart={chart} />
      {backBar}
      {/*
        모바일(한 열)은 곡 정보 → 서열표 요약 → 내 기록(기록 등록 버튼) → 탭 순서다. 기록 등록이 이 화면의 가장 큰 목적이라 탭보다 위에 둔다.
        md 이상은 두 열이다: 왼쪽은 곡 정보와 내 기록, 오른쪽은 탭과 그 내용.
      */}
      <div className="flex flex-col gap-4 md:grid md:grid-cols-2 md:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <SongHeader
            song={data}
            chart={chart}
            pattern={isTable ? (found?.entry.pattern ?? null) : null}
            action={
              // 재킷+정보 블록 아래 한 줄(2026-11-14): 리스트에 추가(로그인했을 때만, D76)가 남는 폭을 차지하고 ROOT·ADMIN의 `관리`는 작게(88px) 오른쪽에 둔다.
              // 비로그인이면 둘 다 없으니 줄 자체를 그리지 않는다. 권한이 없으면 `관리`가 없어 담기 버튼이 줄 전체 폭이다.
              loggedIn && (chart || canEditTable) ? (
                <>
                  {chart ? <ListAddButton songDifficultyId={chart.id} title={data.title} fill /> : null}
                  {canEditTable ? (
                    <button
                      type="button"
                      onClick={() => setManageOpen(true)}
                      className="h-11 w-[88px] shrink-0 rounded-xl border border-ctl px-3 py-1 text-sm text-fg-sub hover:text-fg"
                    >
                      {t("Song.manage")}
                    </button>
                  ) : null}
                </>
              ) : undefined
            }
          />
          {/* 서열표 요약 줄(D117): 서열표에서 들어왔을 때만. 서열표에 없는 채보면 같은 자리에 그 안내를 둔다 */}
          {isTable ? (
            found ? (
              <TableSummaryStrip group={found.group} entry={found.entry} arrival={arrival} />
            ) : (
              <p className={`text-sm text-fg-sub ${SONG_CARD}`}>
                {groupsQuery.isPending && tableId !== null ? t("Song.tableLoading") : t("Song.notInTable")}
              </p>
            )
          ) : null}
          {/* 스위치가 꺼진 채보는 기록만 남고 레이팅 목록에는 안 들어간다. 이유를 알 수 있게 모든 사용자에게 탭 밖에서 보여 준다 */}
          {isTable && found && !found.entry.ratingEnabled ? (
            <p role="note" className="break-keep rounded-lg border border-ctl px-3 py-1.5 text-xs text-fg-sub">
              {t("Song.ratingOff")}
            </p>
          ) : null}
          {myRecord}
        </div>
        {/* key: 채보가 바뀌면(좌우 이동) 열어 둔 탭 기억과 입력하던 값을 새로 시작한다 */}
        <SongDetailTabs
          key={chart?.id ?? 0}
          tabs={songDetailTabsFor(loggedIn).map((key) => tabContent[key])}
          value={visibleSongDetailTab(tab, loggedIn)}
          onChange={(next) => (onTabChange ? onTabChange(next) : setLocalTab(next))}
        />
      </div>

      <RecordDialog
        chart={
          recordOpen && chart
            ? {
                songDifficultyId: chart.id,
                songId: data.id,
                title: data.title,
                part: chart.instrumentPart,
                difficulty: chart.difficultyType,
                level: chart.level,
                tier: found ? found.group.tier : null, // 서열표에 있는 채보면 입력 중 점수를 바로 계산한다
                pattern: found?.entry.pattern ?? null,
                ratingEnabled: found?.entry.ratingEnabled,
              }
            : null
        }
        onClose={() => setRecordOpen(false)}
      />
      <TableEntryEditDialog target={editTarget} viewerId={userId} seasonOn={seasonOn} onClose={() => setEditTarget(null)} />
      <SongEditDialog target={songEdit} onClose={() => setSongEdit(null)} />
      {canEditTable ? (
        <ChartAddDialog
          open={chartAddOpen}
          songId={data.id}
          existing={data.difficulties}
          // 서열표를 받은 상태에서만 서열표 값 칸을 보여 준다 (못 받았으면 채보만 추가하고 서열표는 나중에 `서열표에 추가`로)
          tableId={canShowTableEdit ? tableId : null}
          onClose={() => setChartAddOpen(false)}
        />
      ) : null}
      {canEditJacket ? (
        <JacketUploadDialog
          open={jacketOpen}
          onClose={() => setJacketOpen(false)}
          songId={data.id}
          songTitle={data.title}
          hasJacket={jacketUrlOf(data.id) !== null}
        />
      ) : null}
      {canEditTable ? (
        <SongManageDialog
          open={manageOpen}
          onClose={() => setManageOpen(false)}
          tableEditLabel={canShowTableEdit ? (found ? t("Song.editTableEntry") : t("Song.addToTable")) : null}
          onEditTable={openTableEdit}
          onEditSong={() => setSongEdit({ kind: "song", song: data })}
          onEditChart={chart ? () => setSongEdit({ kind: "chart", song: data, chart }) : null}
          onAddChart={availableCombos(data.difficulties).length > 0 ? () => setChartAddOpen(true) : null}
          onEditJacket={canEditJacket ? () => setJacketOpen(true) : null}
          songId={data.id}
          songTitle={data.title}
          chartId={chart?.id ?? null}
          chartLabel={chart ? `${partLabel(chart.instrumentPart)} ${difficultyLabel(chart.difficultyType)}` : null}
          onDeleted={(target) => {
            // 곡을 지웠으면 곡 상세는 더 볼 수 없으므로 목록으로, 채보만 지웠으면 같은 곡의 남은 채보로 (기록을 쌓지 않게 replace)
            // 관리 창(과 삭제 확인 창)이 쌓은 history 칸을 먼저 걷어낸 뒤 replace해야 "곡 상세 칸"이 바뀐다(lib/history-layers.ts)
            runAfterHistorySettled(() => router.replace(target === "song" ? (isTable ? "/table" : "/songs") : `/songs/${data.id}?from=${origin}`));
          }}
        />
      ) : null}
      {navBar}
    </div>
  );
}
