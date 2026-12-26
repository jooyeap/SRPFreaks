"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { OverallStageCard } from "@/components/mypage/OverallStageCard";
import { Pager, usePaged } from "@/components/Pager";
import { RateFolderMaster } from "@/components/mypage/RateFolderMaster";
import { DESKTOP_QUERY, useMediaQuery } from "@/lib/use-media-query";
import { RateFolderCard } from "@/components/mypage/RateFolderCard";
import { TableStatsCards } from "@/components/mypage/TableStatsCards";
import { Skeleton } from "@/components/Skeleton";
import { useSkeletonFade } from "@/lib/use-skeleton-fade";
import { ApiError } from "@/lib/api";
import type { RateFolderListResponse, RateFolderResponse } from "@/lib/api-types";
import { fetchDifficultyTables, pickRatingTable, tableKeys } from "@/lib/difficulty-table";
import { overallStages } from "@/lib/my-page";
import { fetchMyPlayLevel, skillKeys } from "@/lib/rating";
import { fetchChartFolders, songListKeys } from "@/lib/song-list";
import { averageTenth, layoutTiles } from "@/lib/table-tiles";
import { fetchLevelRateFolders, fetchTierRateFolders, statsKeys, type StatsAxis } from "@/lib/rate-folders";
import { ErrorRetry } from "@/components/ErrorRetry";
import { useTranslations } from "next-intl";
import type { Translator } from "@/i18n/translator";
import type { MessageKey } from "@/i18n/translator";

const AXES: readonly { value: StatsAxis; labelKey: MessageKey }[] = [
  { value: "tier", labelKey: "MyPage.axisTier" },
  { value: "level", labelKey: "MyPage.axisLevel" },
];

/** 주소에 있는 고른 폴더와, 새로 골랐을 때 알리는 함수. PC 좌우 분할만 쓴다. */
interface FolderChoice {
  folder?: number;
  onFolderChange: (folder: number) => void;
}

function errorMessage(error: unknown, t: Translator): string {
  return error instanceof ApiError ? error.message : t("MyPage.statsFailed");
}

/**
 * 통계 탭(2026-12-25 개정, 시안 stats-3 B안): 전체 현황 → 난이도별 내 평균 그래프 → 속성별 달성률 → `난이도 | 레벨` 폴더 목록.
 * 폴더 목록은 두 기준 중 하나를 골라 본다. 줄을 누르면 단계별 개수와 달성률 구간별 채보 수가 펼쳐진다.
 * 레벨 폴더는 곡 목록의 0.5 단위 폴더와 같고(모든 채보), 서열표 난이도는 서열표에 올라 있고 난이도가 정해진 채보만 센다.
 * 두 기준은 한 번에 하나만 불러온다(고른 쪽만 요청). 집계는 서버가 한다.
 * 맨 위에 전체 달성 현황을 둔다. 곡 목록의 폴더 API(/songs/chart-folders)를 합산하고 곡 목록 화면과 같은 쿼리 키라 캐시를 함께 쓴다.
 * PC에서 고른 폴더(folder)도 기준처럼 부모(주소)가 들고 있다. 뒤로 가기나 새로고침 뒤에 같은 폴더를 다시 연다.
 */
export function StatsTab({
  userId,
  axis,
  folder,
  onAxisChange,
  onFolderChange,
}: {
  userId: number;
  axis: StatsAxis;
  onAxisChange: (axis: StatsAxis) => void;
} & FolderChoice) {
  const t = useTranslations();
  const [includeZero, setIncludeZero] = useState(false); // 0% 미포함이 기본 (DESIGN-UI 3장)
  const overall = useQuery({
    queryKey: songListKeys.folders(userId),
    queryFn: ({ signal }) => fetchChartFolders(signal),
    select: overallStages,
  });
  const overallFade = useSkeletonFade(overall.isPending);
  return (
    <div className="flex flex-col gap-3">
      {overall.data ? (
        <div className={overallFade}>
          <OverallStageCard stages={overall.data} />
        </div>
      ) : overall.isError ? (
        <ErrorRetry onRetry={() => void overall.refetch()} retrying={overall.isFetching}>
          {t("MyPage.overallFailed")}
        </ErrorRetry>
      ) : (
        <Skeleton label={t("MyPage.overallLoading")} className="h-[7.75rem]" />
      )}
      <TableStatsCards userId={userId} />
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <div role="tablist" aria-label={t("MyPage.axesAria")} className="grid grid-cols-2 rounded-xl bg-table-head ring-1 ring-inset ring-line">
          {AXES.map((a) => {
            const selected = a.value === axis;
            return (
              <button
                key={a.value}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onAxisChange(a.value)}
                className="motion-press group flex min-h-11 items-stretch rounded-xl p-[3px] text-[13px]"
              >
                {/* 선택은 굵은 글씨와 반전된 칸으로도 보인다(색만으로 구분하지 않는다). 보이는 칸은 38px, 누르는 칸은 44px */}
                <span
                  className={`flex flex-1 items-center justify-center whitespace-nowrap rounded-[9px] px-[13px] ${
                    selected ? "bg-chip-on-bg font-bold text-chip-on-fg" : "text-fg-sub group-hover:bg-card"
                  }`}
                >
                  {t(a.labelKey)}
                </span>
              </button>
            );
          })}
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-1.5 text-xs text-fg-sub">
          <input type="checkbox" checked={includeZero} onChange={(event) => setIncludeZero(event.target.checked)} className="size-4 shrink-0 accent-[var(--check-line)]" />
          {t("MyPage.includeZero")}
        </label>
      </div>
      {axis === "level" ? (
        <LevelFolders userId={userId} includeZero={includeZero} folder={folder} onFolderChange={onFolderChange} />
      ) : (
        <TierFolders userId={userId} includeZero={includeZero} folder={folder} onFolderChange={onFolderChange} />
      )}
    </div>
  );
}

function LevelFolders({ userId, includeZero, ...choice }: { userId: number; includeZero: boolean } & FolderChoice) {
  const t = useTranslations();
  const q = useQuery({
    queryKey: statsKeys.levelFolders(userId),
    queryFn: ({ signal }) => fetchLevelRateFolders(signal),
  });
  return <FolderList axis="level" userId={userId} query={q} includeZero={includeZero} emptyText={t("MyPage.noSongsYet")} {...choice} />;
}

function TierFolders({ userId, includeZero, ...choice }: { userId: number; includeZero: boolean } & FolderChoice) {
  const t = useTranslations();
  const tables = useQuery({
    queryKey: tableKeys.list,
    queryFn: ({ signal }) => fetchDifficultyTables(signal),
    select: pickRatingTable,
  });
  const tableId = tables.data?.id ?? null;
  const q = useQuery({
    queryKey: statsKeys.tierFolders(userId, tableId ?? 0),
    queryFn: ({ signal }) => fetchTierRateFolders(tableId ?? 0, signal),
    enabled: tableId !== null,
  });
  if (tables.isSuccess && tableId === null) {
    return <p className="text-sm text-fg-sub">{t("MyPage.noTables")}</p>;
  }
  if (tables.isError) {
    return (
      <ErrorRetry onRetry={() => void tables.refetch()} retrying={tables.isFetching}>
        {errorMessage(tables.error, t)}
      </ErrorRetry>
    );
  }
  return <FolderList axis="tier" userId={userId} query={q} includeZero={includeZero} emptyText={t("MyPage.noRatedCharts")} {...choice} />;
}

function FolderList({
  axis,
  userId,
  query,
  includeZero,
  emptyText,
  ...choice
}: {
  axis: StatsAxis;
  userId: number;
  includeZero: boolean;
  query: { data?: RateFolderListResponse; isError: boolean; error: unknown; refetch: () => unknown; isFetching: boolean };
  emptyText: string;
} & FolderChoice) {
  const t = useTranslations();
  const fade = useSkeletonFade(!query.data && !query.isError);
  if (query.data) {
    // StatsTab의 gap-3과 같은 간격의 상자 하나로 감싸 스켈레톤→본문 페이드를 건다(모션 PR 6, 배치는 그대로)
    return query.data.folders.length === 0 ? (
      <p className="text-sm text-fg-sub">{emptyText}</p>
    ) : (
      <div className={`flex flex-col gap-3 ${fade}`}>
        <PagedFolders key={axis} axis={axis} userId={userId} folders={query.data.folders} includeZero={includeZero} {...choice} />
      </div>
    );
  }
  if (query.isError) {
    return (
      <ErrorRetry onRetry={() => void query.refetch()} retrying={query.isFetching}>
        {errorMessage(query.error, t)}
      </ErrorRetry>
    );
  }
  return <Skeleton label={t("MyPage.statsLoading")} className="h-72" />;
}

/** 폴더가 많아서(특히 서열표 난이도) 10개씩 나눠 보여 준다. */
function PagedFolders({
  axis,
  userId,
  folders,
  includeZero,
  ...choice
}: { axis: StatsAxis; userId: number; folders: readonly RateFolderResponse[]; includeZero: boolean } & FolderChoice) {
  // 데스크톱은 좌우 분할(좌: 폴더 목록, 우: 상세), 모바일은 그 자리에서 펼치는 줄 목록
  const desktop = useMediaQuery(DESKTOP_QUERY);
  if (desktop) return <DesktopFolders axis={axis} userId={userId} folders={folders} includeZero={includeZero} {...choice} />;
  return <MobileFolders axis={axis} folders={folders} includeZero={includeZero} />;
}

/**
 * 데스크톱: 처음 고를 폴더를 정한 뒤에 좌우 분할을 그린다.
 * 난이도 기준은 내 평균 난이도에서 가장 가까운 폴더(서열표 첫 화면의 평균 타일과 같은 규칙), 평균이 없거나 레벨 기준이면 첫 폴더다.
 * 주소에 고른 폴더가 있고 목록에도 있으면 그 폴더가 먼저다. 이때는 평균을 기다리지 않는다. 목록에 없는 값은 무시한다.
 * 평균은 서열표·홈과 같은 서버 값(play-level)과 캐시를 쓴다. 모바일은 처음부터 펼치지 않으므로 묻지 않는다.
 * 평균을 기다리는 동안 먼저 그리면 고른 폴더가 바뀌어 보이므로 기다린다. 한 번이라도 실패하면 더 기다리지 않고 첫 폴더로 연다.
 */
function DesktopFolders({
  axis,
  userId,
  folders,
  includeZero,
  folder,
  onFolderChange,
}: { axis: StatsAxis; userId: number; folders: readonly RateFolderResponse[]; includeZero: boolean } & FolderChoice) {
  const t = useTranslations();
  const playLevel = useQuery({
    queryKey: skillKeys.playLevel(userId),
    queryFn: ({ signal }) => fetchMyPlayLevel(signal),
    enabled: axis === "tier",
  });
  // 한 번 그린 뒤에는 평균을 다시 받아도 스켈레톤으로 돌아가지 않는다
  const [ready, setReady] = useState(false);
  const picked = folders.find((f) => f.key === folder)?.key ?? null;
  const settled = picked !== null || axis !== "tier" || !playLevel.isPending || playLevel.failureCount > 0;
  if (settled && !ready) setReady(true);
  if (!settled && !ready) return <Skeleton label={t("MyPage.statsLoading")} className="h-72" />;
  const average = axis === "tier" && playLevel.data?.status === "READY" && playLevel.data.tier !== null ? averageTenth(playLevel.data.tier) : null;
  const initialKey = layoutTiles(folders.map((f) => ({ tier: f.key })), average, "hard").averageTier;
  return <RateFolderMaster axis={axis} folders={folders} includeZero={includeZero} initialKey={picked ?? initialKey} onSelect={onFolderChange} />;
}

function MobileFolders({ axis, folders, includeZero }: { axis: StatsAxis; folders: readonly RateFolderResponse[]; includeZero: boolean }) {
  const { page, totalPages, pageItems, setPage } = usePaged(folders);
  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        {pageItems.map((folder, i) => (
          <RateFolderCard key={folder.key} axis={axis} folder={folder} includeZero={includeZero} index={i} />
        ))}
      </div>
      <Pager page={page} totalPages={totalPages} onChange={setPage} />
    </>
  );
}
