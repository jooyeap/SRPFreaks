"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RatingTrendCard } from "@/components/rating/RatingTrendCard";
import { SnapshotCompare } from "@/components/rating/SnapshotCompare";
import { useToast } from "@/components/Toast";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError } from "@/lib/api";
import { playerTierKey } from "@/lib/chart-tier";
import { formatPlayedDate, formatScore } from "@/lib/format";
import { createSnapshot, fetchSnapshotStatus, fetchSnapshots, formatTrendChange, shortSnapshotDate, snapshotKeys } from "@/lib/skill-snapshot";
import type { SkillSnapshotResponse, SnapshotBlockReason } from "@/lib/api-types";
import { ErrorRetry } from "@/components/ErrorRetry";
import { useTranslations } from "next-intl";

/** 처음에 보이는 최근 저장 수. 나머지는 `이전 저장 n개 더 보기`로 편다 */
const RECENT_ROWS = 5;

/**
 * `저장 내역` 탭 (D32·D112, 2026-12-25 개정, 시안 history-3 A안 + B안의 티어 경계선).
 * 위에서 아래로 저장 카드 → 레이팅 추이 그래프 → 최근 저장 목록이다.
 *
 * 저장은 하루(서울 날짜)에 한 줄이고 사용자가 눌러야 남는다.
 * 누를 수 없는 경우(레이팅에 기록이 없음 / 마지막 저장과 점수가 같음)는 버튼을 막고 이유를 글자로 적는다.
 * 같은 검사를 서버도 한다(화면의 버튼 상태는 편의일 뿐 규칙의 근거가 아니다).
 *
 * 홈·가져오기 화면과 같은 문구 키(snapshotSave 등)를 쓰지 않고 이 화면용 키(my*)를 쓴다.
 */
export function SkillSnapshotPanel({ userId, current }: { userId: number; /** 지금 레이팅 합계(서버가 계산한 값) */ current: number }) {
  const t = useTranslations();
  // 한 번에 50개씩 받는다. 첫 묶음이 그래프와 처음 목록이고, 50개를 넘는 사람만 다음 묶음을 더 받는다
  const list = useInfiniteQuery({
    queryKey: snapshotKeys.list(userId),
    queryFn: ({ pageParam, signal }) => fetchSnapshots(pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
  });
  const first = list.data?.pages[0];
  const today = formatPlayedDate(new Date().toISOString());

  return (
    <div className="flex flex-col gap-3">
      <SaveCard userId={userId} current={current} today={today} latest={first ? (first.content[0] ?? null) : undefined} />
      {/* 받아 둔 목록이 있으면 다음 묶음을 못 받아도 목록을 지우지 않는다 */}
      {first ? (
        first.content.length > 0 ? (
          <>
            <RatingTrendCard rows={first.content} total={first.totalElements} current={current} today={today} />
            <SnapshotList
              userId={userId}
              rows={list.data?.pages.flatMap((page) => page.content) ?? []}
              total={first.totalElements}
              today={today}
              loadingMore={list.isFetchingNextPage}
              failed={list.isFetchNextPageError}
              onLoadMore={() => void list.fetchNextPage()}
            />
          </>
        ) : null
      ) : list.isError ? (
        <ErrorRetry onRetry={() => void list.refetch()} retrying={list.isFetching}>
          {list.error instanceof ApiError ? list.error.message : t("Rating.snapshotsLoadFailed")}
        </ErrorRetry>
      ) : (
        <p className="text-sm text-fg-sub">{t("Common.loading")}</p>
      )}
    </div>
  );
}

/** 날짜: 눈에는 짧게(올해면 `12-23`), 화면 읽기에는 전체 날짜로 */
function SnapshotDate({ date, today }: { date: string; today: string }) {
  return (
    <time dateTime={date} className="whitespace-nowrap">
      <span aria-hidden="true" className="font-num">
        {shortSnapshotDate(date, today)}
      </span>
      <span className="sr-only">{date}</span>
    </time>
  );
}

/** 증감. 부호 글자(▲ + / ▼ −)가 있어서 색은 보조다 */
function Change({ value, className = "" }: { value: number; className?: string }) {
  const change = formatTrendChange(value);
  return (
    <span data-direction={change.direction} className={`whitespace-nowrap font-num ${change.direction === "up" ? "text-done-text" : "text-fg-sub"} ${className}`}>
      {change.text}
    </span>
  );
}

/**
 * 저장 카드: `마지막 저장(12-23) 이후 ▲ +21.70` + `저장하기`.
 * 저장한 적이 없는 사람에게만 저장이 무엇인지 긴 설명을 보인다.
 * latest: 가장 최근 저장. 없으면 null, 아직 모르면(불러오는 중·오류) undefined
 */
function SaveCard({ userId, current, today, latest }: { userId: number; current: number; today: string; latest: SkillSnapshotResponse | null | undefined }) {
  const t = useTranslations("Rating");
  const queryClient = useQueryClient();
  const toast = useToast();
  const status = useQuery({
    queryKey: snapshotKeys.status(userId),
    queryFn: ({ signal }) => fetchSnapshotStatus(signal),
  });
  const replaces = status.data?.replacesToday === true;
  const record = useMutation({
    mutationFn: createSnapshot,
    onSuccess: async () => {
      toast(replaces ? t("myUpdated") : t("mySaved"));
      await queryClient.invalidateQueries({ queryKey: snapshotKeys.all(userId) });
      await queryClient.invalidateQueries({ queryKey: snapshotKeys.status(userId) });
    },
  });
  const reasonText = (reason: SnapshotBlockReason) => (reason === "NO_CHANGE" ? t("myBlockNoChange") : t("myBlockNoRecords"));
  const blocked = status.data && !status.data.available ? status.data.reason : null;
  const canSave = status.data?.available === true && !record.isPending;

  return (
    <section aria-label={t("saveCardAria")} className="flex flex-col gap-1.5 rounded-2xl border border-line bg-card py-[11px] pl-4 pr-[11px]">
      <div className="flex min-h-11 items-center justify-between gap-2.5">
        <div className="min-w-0 text-xs leading-[1.45] text-fg-sub">
          {latest ? (
            <>
              <p>
                {t.rich("sinceSaved", { date: () => <SnapshotDate date={latest.date} today={today} /> })}
              </p>
              <Change value={current - latest.totalScore} className="text-lg font-bold leading-[1.45]" />
            </>
          ) : latest === null ? (
            <p className="break-keep text-sm font-bold text-fg">{t("myNoSnapshots")}</p>
          ) : null}
        </div>
        <button
          type="button"
          disabled={!canSave}
          onClick={() => record.mutate()}
          className="motion-press min-h-11 shrink-0 whitespace-nowrap rounded-xl bg-chip-on-bg px-[18px] text-sm font-bold text-chip-on-fg enabled:hover:opacity-90 disabled:bg-table-head disabled:text-fg-dim"
        >
          {record.isPending ? t("mySaving") : replaces ? t("myUpdate") : t("myPanelSave")}
        </button>
      </div>
      {latest === null ? <p className="break-keep text-xs text-fg-sub">{t("snapshotLead")}</p> : null}
      {blocked ? <p className="break-keep text-xs text-fg-sub">{reasonText(blocked)}</p> : null}
      {status.isError ? <p className="break-keep text-xs text-fg-sub">{t("statusFailed")}</p> : null}
      {record.isError ? (
        <p role="alert" className="break-keep text-xs text-fg">
          {record.error instanceof ApiError ? record.error.message : t("mySaveFailed")}
        </p>
      ) : null}
    </section>
  );
}

/** 줄 안의 칸: 날짜 · 총점 · 증감 · 펼침 표시. 높이 44px */
const ROW_CLASS = "flex min-h-11 w-full items-center gap-2.5 px-3.5 text-left";

function SnapshotList({
  userId,
  rows,
  total,
  today,
  loadingMore,
  failed,
  onLoadMore,
}: {
  userId: number;
  /** 지금까지 받은 저장(최근 것부터) */
  rows: readonly SkillSnapshotResponse[];
  total: number;
  today: string;
  loadingMore: boolean;
  failed: boolean;
  onLoadMore: () => void;
}) {
  const t = useTranslations("Rating");
  const [expanded, setExpanded] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null); // 비교를 펼친 줄(한 번에 하나)
  const listRef = useRef<HTMLUListElement>(null);
  const shown = expanded ? rows : rows.slice(0, RECENT_ROWS);
  const rest = total - shown.length;

  function showMore() {
    if (expanded) {
      onLoadMore();
      return;
    }
    flushSync(() => setExpanded(true));
    // 버튼이 사라지거나 멀리 내려가므로 키보드 위치를 새로 나온 첫 줄로 옮긴다
    listRef.current?.children[RECENT_ROWS]?.querySelector("button")?.focus({ preventScroll: true });
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-card">
      <ul ref={listRef} aria-label={t("snapshotListAria")}>
        {shown.map((row) => {
          const opened = openId === row.id;
          const cells = (
            <>
              <span className="min-w-12 text-[13px] text-fg-sub">
                <SnapshotDate date={row.date} today={today} />
              </span>{" "}
              {/* 총점은 그 점수의 플레이어 티어 색 글자다(레이팅 카드와 같은 규칙). 숫자가 그대로 보이므로 색만으로 전달하지 않는다 */}
              <span data-tier={playerTierKey(row.totalScore)} className="tier-score font-num text-base font-bold">
                {formatScore(row.totalScore)}
              </span>{" "}
              <span className="ml-auto text-[13px]">
                {row.change === null ? <span className="text-fg-dim">{t("firstSave")}</span> : <Change value={row.change} />}
              </span>
            </>
          );
          return (
            <li key={row.id} className="border-b border-row-line last:border-b-0">
              {row.change === null ? (
                // 첫 저장은 비교할 이전 저장이 없어서 누를 수 없다
                <div className={ROW_CLASS}>
                  {cells}
                  <span aria-hidden="true" className="w-3 shrink-0" />
                </div>
              ) : (
                <button type="button" aria-expanded={opened} onClick={() => setOpenId(opened ? null : row.id)} className={`${ROW_CLASS} hover:bg-table-head`}>
                  {cells} <span className="sr-only">{t("compareWithPrev")}</span>
                  <span aria-hidden="true" className="w-3 shrink-0 text-[11px] text-fg-dim">
                    {opened ? "▴" : "▾"}
                  </span>
                </button>
              )}
              {opened ? (
                <div className="border-t border-row-line bg-table-head/40 px-3.5 py-3">
                  <SnapshotCompare userId={userId} snapshotId={row.id} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {failed ? (
        <p role="alert" className="border-t border-row-line px-3.5 pt-2 text-xs text-fg">
          {t("snapshotsLoadFailed")}
        </p>
      ) : null}
      {rest > 0 ? (
        <button
          type="button"
          disabled={loadingMore}
          onClick={showMore}
          className="min-h-11 w-full border-t border-row-line text-[13px] font-semibold text-fg hover:bg-table-head disabled:text-fg-dim"
        >
          {loadingMore ? t("moreLoading") : t("moreSnapshots", { count: rest })}
        </button>
      ) : null}
    </div>
  );
}
