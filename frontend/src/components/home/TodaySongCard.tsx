"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ErrorRetry } from "@/components/ErrorRetry";
import { formatScoreDiff } from "@/components/NotificationBell";
import { RecordDialog } from "@/components/record/RecordDialog";
import type { RecordChart } from "@/components/record/RecordForm";
import { SongJacket } from "@/components/SongJacket";
import { ChartBadge } from "@/components/table/Badges";
import { StageBadge } from "@/components/table/StageBadge";
import type { TierGroupResponse } from "@/lib/api-types";
import { allGroupsKey, decidedGroups, fetchAllTierGroups, fetchDifficultyTables, pickRatingTable, tableKeys } from "@/lib/difficulty-table";
import { patternLabel } from "@/lib/chart-labels";
import { formatRate, formatTier } from "@/lib/format";
import { useJackets } from "@/lib/jackets";
import { playDayKey } from "@/lib/play-day";
import { fetchMyPlayLevel, skillKeys } from "@/lib/rating";
import { fetchRatingSimulation, rateWithUnit, simulationKeys } from "@/lib/rating-simulation";
import { fetchSongDetail, formatBpm, songKeys } from "@/lib/songs";
import { findPinned, nextTargetRate, pickTodaySong, type TodayPick } from "@/lib/today-song";
import { readTodayCollapsed, readTodayPin, writeTodayCollapsed, writeTodayPin } from "@/lib/today-song-store";

/**
 * 홈의 `오늘의 노래` 카드 (D126). 레이팅 요약 아래, 내 평균 난이도 폴더 위에 놓인다.
 * 데이터는 홈이 이미 쓰는 쿼리(서열표 전체 묶음, 내 평균 난이도)와 같은 키라서 캐시를 함께 쓰고, 새 API는 없다.
 * 평균을 모르거나(기록이 적음) 고를 곡이 없으면 카드를 그리지 않는다(폴더 히어로와 같은 방식).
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
  return <TodaySongView userId={userId} pick={pick} />;
}

/** 이유 문구 키: 고른 방식(미플레이 / 달성률 낮음) x 범위를 넓혔는지 */
function reasonKey(pick: TodayPick): "reasonUnplayed" | "reasonLowest" | "reasonUnplayedWide" | "reasonLowestWide" {
  if (pick.reason === "UNPLAYED") {
    return pick.widened ? "reasonUnplayedWide" : "reasonUnplayed";
  }
  return pick.widened ? "reasonLowestWide" : "reasonLowest";
}

function TodaySongView({ userId, pick }: { userId: number; pick: TodayPick }) {
  const t = useTranslations("TodaySong");
  const tRoot = useTranslations();
  const jackets = useJackets();
  const { entry, tier } = pick;
  const [collapsed, setCollapsed] = useState(() => readTodayCollapsed(userId));
  const [recording, setRecording] = useState<RecordChart | null>(null);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    writeTodayCollapsed(userId, next);
  };

  const mine = entry.mine;
  const stateText = mine ? `${mine.stage} ${rateText(mine.rate)}` : t("unplayed");
  const jacketUrl = jackets.urlOf(entry.songId);
  // 이미지가 없을 때(설정이 꺼져 있거나 재킷이 없는 곡)는 곡명 첫 글자 타일이 자리를 지킨다
  const jacket = (size: string) => (
    <SongJacket url={jacketUrl} title={entry.title} className={`${size} rounded-xl`}>
      {jacketUrl ? null : (
        <span className="absolute inset-0 flex items-center justify-center font-num text-lg font-bold text-fg-sub">
          {Array.from(entry.title)[0] ?? ""}
        </span>
      )}
    </SongJacket>
  );
  const toggleButton = (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={!collapsed}
      aria-controls="today-song-body"
      className="inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-ctl px-3 text-[13px] font-semibold text-fg hover:bg-table-head"
    >
      {collapsed ? t("expand") : t("collapse")}
      <span aria-hidden="true">{collapsed ? "⌄" : "⌃"}</span>
    </button>
  );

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
    <section aria-label={t("title")} className="rounded-2xl border border-line bg-card p-4">
      {collapsed ? (
        <div className="flex items-center gap-3">
          {jacket("size-10")}
          <div className="min-w-0 flex-1">
            <h2 className="text-[11px] font-semibold text-fg-sub">{t("title")}</h2>
            <p className="truncate text-sm font-bold text-fg">{entry.title}</p>
            <p className="truncate text-xs text-fg-sub">
              {t("collapsedLine", { tier: formatTier(tier, tRoot), pattern: entry.pattern ? patternLabel(entry.pattern, tRoot) : "", state: stateText })}
            </p>
          </div>
          {toggleButton}
        </div>
      ) : (
        <div id="today-song-body" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-fg-sub">{t("title")}</h2>
            {toggleButton}
          </div>
          <div className="flex gap-3">
            {jacket("size-[72px]")}
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 break-keep text-lg font-bold leading-snug text-fg">{entry.title}</p>
              <SongMeta songId={entry.songId} />
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                <ChartBadge part={entry.part} difficulty={entry.difficulty} level={entry.level} />
              </p>
            </div>
          </div>
          <p className="flex flex-wrap gap-2 text-xs text-fg">
            <Pill>
              {t("tierLabel")} <b className="font-num">{formatTier(tier, tRoot)}</b>
            </Pill>
            {entry.pattern ? <Pill>{patternLabel(entry.pattern, tRoot)}</Pill> : null}
          </p>
          <RecordGoal userId={userId} pick={pick} />
          <button
            type="button"
            onClick={() => setRecording(chart)}
            className="min-h-11 rounded-xl bg-chip-on-bg px-4 text-sm font-bold text-chip-on-fg hover:opacity-90"
          >
            {t("record")}
          </button>
          <p className="break-keep text-xs text-fg-dim">{t("reasonLine", { reason: t(reasonKey(pick)) })}</p>
        </div>
      )}
      <RecordDialog chart={recording} onClose={() => setRecording(null)} />
    </section>
  );
}

const Pill = ({ children }: { children: React.ReactNode }) => (
  <span className="inline-flex min-h-6 items-center gap-1 rounded-lg border border-line px-2.5">{children}</span>
);

const rateText = (rate: number) => rateWithUnit(rate);

/** 아티스트 · BPM. 곡 상세(캐시 공유)에서 읽고, 못 받거나 값이 없으면 그 부분을 생략한다. */
function SongMeta({ songId }: { songId: number }) {
  const song = useQuery({ queryKey: songKeys.detail(songId), queryFn: ({ signal }) => fetchSongDetail(songId, signal), staleTime: 60_000 });
  const t = useTranslations("TodaySong");
  const parts: string[] = [];
  if (song.data?.artist) {
    parts.push(song.data.artist);
  }
  if (song.data && (song.data.bpmMin !== null || song.data.bpmMax !== null)) {
    parts.push(t("bpm", { bpm: formatBpm(song.data.bpmMin, song.data.bpmMax) }));
  }
  return parts.length > 0 ? <p className="mt-0.5 break-keep text-sm text-fg-sub">{parts.join(" · ")}</p> : null;
}

/**
 * `내 기록`(단계 + 달성률, 미플레이면 `미플레이`)과 `목표`(다음 단계 문턱) 상자.
 * `달성 시 레이팅`은 서버 시뮬레이션(GET /skills/me/simulate) 값을 보여 주기만 한다. 수식은 화면에 없다(lib/rating-simulation.ts).
 * 시뮬레이션이 늦거나 실패하면 그 줄만 빠지고 나머지는 그대로 보인다.
 */
function RecordGoal({ userId, pick }: { userId: number; pick: TodayPick }) {
  const t = useTranslations("TodaySong");
  const mine = pick.entry.mine;
  const target = nextTargetRate(mine);
  const chartId = pick.entry.songDifficultyId;
  const hundredths = target === null ? null : Math.round(target * 100);
  const sim = useQuery({
    queryKey: simulationKeys.chart(userId, chartId, hundredths),
    queryFn: ({ signal }) => fetchRatingSimulation(chartId, target, signal),
    enabled: target !== null,
    staleTime: 60_000,
  });
  const change = sim.data?.simulation?.totalChange ?? null;

  return (
    <div className="flex items-end justify-between gap-3 rounded-xl bg-table-head p-3">
      <div className="min-w-0">
        <p className="text-xs text-fg-sub">{t("myRecord")}</p>
        {mine ? (
          <p className="mt-1 flex items-center gap-2">
            <StageBadge stage={mine.stage} />
            <span className="font-num text-base font-bold text-fg">{mine.rate >= 100 ? formatRate(mine.rate) : rateWithUnit(mine.rate)}</span>
          </p>
        ) : (
          <p className="mt-1 text-base font-bold text-fg">{t("unplayed")}</p>
        )}
      </div>
      <div className="text-right">
        {target === null ? (
          <p className="text-sm font-bold text-fg">{t("topStage")}</p>
        ) : (
          <>
            <p className="text-xs text-fg-sub">{t("target")}</p>
            <p className="mt-1 font-num text-base font-bold text-fg">{rateWithUnit(target)}</p>
            {change !== null ? (
              <p className="mt-0.5 text-xs font-semibold text-done-text">
                {change > 0 ? t("ratingGain", { change: formatScoreDiff(change) }) : t("ratingNoChange")}
              </p>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
