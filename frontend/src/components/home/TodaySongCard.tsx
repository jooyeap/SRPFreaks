"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ErrorRetry } from "@/components/ErrorRetry";
import { RecordDialog } from "@/components/record/RecordDialog";
import type { RecordChart } from "@/components/record/RecordForm";
import { SongJacket } from "@/components/SongJacket";
import { ChartBadge } from "@/components/table/Badges";
import type { TierGroupResponse } from "@/lib/api-types";
import { allGroupsKey, decidedGroups, fetchAllTierGroups, fetchDifficultyTables, pickRatingTable, tableKeys } from "@/lib/difficulty-table";
import { formatTier } from "@/lib/format";
import { useJackets } from "@/lib/jackets";
import { playDayKey } from "@/lib/play-day";
import { fetchMyPlayLevel, skillKeys } from "@/lib/rating";
import { rateWithUnit } from "@/lib/rating-simulation";
import { findPinned, pickTodaySong, type TodayPick } from "@/lib/today-song";
import { readTodayPin, writeTodayPin } from "@/lib/today-song-store";

/**
 * 홈의 `오늘의 노래` 한 줄 (D126, 2026-12-24 개정). 묶음 카드(HomePlayCard)의 윗줄이라 테두리는 그리지 않는다.
 * 데이터는 홈이 이미 쓰는 쿼리(서열표 전체 묶음, 내 평균 난이도)와 같은 키라서 캐시를 함께 쓰고, 새 API는 없다.
 * 평균을 모르거나(기록이 적음) 고를 곡이 없으면 이 줄을 그리지 않는다(폴더 카드와 같은 방식).
 * 불러오는 동안에도 그리지 않는다: 틀을 먼저 그리면 숨겨질 때 화면이 밀려서다.
 */
export function TodaySongCard({ userId }: { userId: number }) {
  const t = useTranslations("TodaySong");
  const playLevel = useQuery({
    queryKey: skillKeys.playLevel(userId),
    queryFn: ({ signal }) => fetchMyPlayLevel(signal),
  });
  const tables = useQuery({
    queryKey: tableKeys.list,
    queryFn: ({ signal }) => fetchDifficultyTables(signal),
    select: pickRatingTable,
  });
  const tableId = tables.data?.id ?? null;
  const groups = useQuery({
    queryKey: allGroupsKey(userId, tableId ?? 0),
    queryFn: ({ signal }) => fetchAllTierGroups(tableId ?? 0, signal),
    enabled: tableId !== null,
  });

  if (groups.isError || tables.isError) {
    return (
      <ErrorRetry
        onRetry={() => {
          void tables.refetch();
          void groups.refetch();
        }}
        retrying={tables.isFetching || groups.isFetching}
        className="p-3"
      >
        {t("loadFailed")}
      </ErrorRetry>
    );
  }
  const average = playLevel.data?.status === "READY" ? playLevel.data.tier : null;
  if (!groups.data || average === null) {
    return null;
  }
  return <TodaySongBody userId={userId} groups={decidedGroups(groups.data)} average={average} />;
}

/**
 * 곡을 정하고(하루 고정) 카드를 그린다. 서열표 데이터가 도착한 뒤에만 마운트되므로
 * localStorage를 렌더 안에서 읽어도 서버 렌더링 결과와 어긋나지 않는다(서버에서는 이 컴포넌트가 그려지지 않는다).
 */
function TodaySongBody({ userId, groups, average }: { userId: number; groups: readonly TierGroupResponse[]; average: number }) {
  // 하루 기준 키는 화면을 연 시점에 한 번 정한다(오전 5시를 넘겨 계속 켜 두면 다음에 열 때 바뀐다)
  const [dayKey] = useState(() => playDayKey(new Date()));

  const { pick, fresh } = useMemo(() => {
    const pin = readTodayPin(userId, dayKey);
    const pinned = pin ? findPinned(groups, pin) : null;
    if (pinned) {
      return { pick: pinned, fresh: false };
    }
    // 고정한 곡이 없거나 사라졌을 때만 새로 고른다
    return { pick: pickTodaySong({ groups, average, userId, dayKey }), fresh: true };
  }, [groups, average, userId, dayKey]);

  // 저장은 렌더 밖(effect)에서 한다. 새로 고른 곡만 쓰고, 고정된 곡은 다시 쓰지 않는다
  const chartId = pick?.entry.songDifficultyId ?? null;
  const reason = pick?.reason;
  const widened = pick?.widened;
  useEffect(() => {
    if (fresh && chartId !== null && reason !== undefined && widened !== undefined) {
      writeTodayPin(userId, { playDay: dayKey, chartId, reason, widened });
    }
  }, [fresh, chartId, reason, widened, userId, dayKey]);

  if (!pick) {
    return null;
  }
  return <TodaySongView pick={pick} />;
}

/** 재킷 · 곡 정보 · `+ 기록` 한 줄. 아티스트·BPM·속성은 곡 상세에 있어 여기서는 뺐다. */
function TodaySongView({ pick }: { pick: TodayPick }) {
  const t = useTranslations("TodaySong");
  const tRoot = useTranslations();
  const jackets = useJackets();
  const { entry, tier } = pick;
  const [recording, setRecording] = useState<RecordChart | null>(null);

  const mine = entry.mine;
  const jacketUrl = jackets.urlOf(entry.songId);
  const chart: RecordChart = {
    songDifficultyId: entry.songDifficultyId,
    songId: entry.songId,
    title: entry.title,
    part: entry.part,
    difficulty: entry.difficulty,
    level: entry.level,
    tier,
    pattern: entry.pattern,
    ratingEnabled: entry.ratingEnabled,
  };

  return (
    <section aria-label={t("title")} className="flex items-center gap-3 p-3">
      <div className="relative flex min-w-0 flex-1 items-center gap-3">
        {/* 이미지가 없을 때(설정이 꺼져 있거나 재킷이 없는 곡)는 곡명 첫 글자 타일이 자리를 지킨다 */}
        <SongJacket url={jacketUrl} title={entry.title} className="size-14 rounded-xl">
          {jacketUrl ? null : (
            <span className="absolute inset-0 flex items-center justify-center font-num text-lg font-bold text-fg-sub">
              {Array.from(entry.title)[0] ?? ""}
            </span>
          )}
        </SongJacket>
        <div className="min-w-0 flex-1">
          <h2 className="text-[11px] font-semibold text-fg-sub">
            {t("title")} · <span className="whitespace-nowrap">{mine ? `${mine.stage} ${rateWithUnit(mine.rate)}` : t("unplayed")}</span>
          </h2>
          <p className="truncate text-[15px] font-bold text-fg">
            {/* 링크 이름은 곡명만 두고, 투명한 ::after로 재킷과 글자 전체를 누르는 칸으로 넓힌다 */}
            <Link href={`/songs/${entry.songId}?from=table&chart=${entry.songDifficultyId}`} className="after:absolute after:inset-0 after:content-['']">
              {entry.title}
            </Link>
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-sub">
            <ChartBadge part={entry.part} difficulty={entry.difficulty} level={entry.level} />
            <span className="whitespace-nowrap font-num font-semibold">
              <span className="sr-only">{t("tierLabel")} </span>
              {formatTier(tier, tRoot)}
            </span>
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => setRecording(chart)}
        className="min-h-11 shrink-0 whitespace-nowrap rounded-xl border border-ctl px-3 text-[13px] font-bold text-fg hover:bg-table-head"
      >
        {t("record")}
      </button>
      <RecordDialog chart={recording} onClose={() => setRecording(null)} />
    </section>
  );
}
