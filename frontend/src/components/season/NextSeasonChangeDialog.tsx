"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ErrorRetry } from "@/components/ErrorRetry";
import { NextSeasonChangeForm } from "@/components/season/NextSeasonChangeForm";
import { SeasonSheet } from "@/components/season/SeasonSheet";
import { ChartBadge } from "@/components/table/Badges";
import type { Translator } from "@/i18n/translator";
import { patternLabel, recommendLabel } from "@/lib/chart-labels";
import { EMPTY_MARK, formatTier } from "@/lib/format";
import { nextSeasonChangeKeys, searchNextSeasonCharts, type NextSeasonChart, type NextSeasonTarget } from "@/lib/next-season-changes";
import { useHistoryClose } from "@/lib/use-history-close";

/** 무엇을 여는지: `find` = 채보 찾기부터(`+ 채보 추가`), 채보 = 그 채보의 값만(목록의 `수정`), null = 닫힘. */
export type ChangeDialogStart = "find" | NextSeasonTarget | null;

/**
 * 다음 시즌 값 입력(D135, ADMIN 이상, 시안 최종-2의 2·3번). 창 하나 안에서 `채보 찾기 → 값`을 오간다.
 * 저장하면 찾기로 돌아오고, 검색어와 결과와 스크롤 자리가 그대로 남아 있어 이어서 바꿀 수 있다.
 */
export function NextSeasonChangeDialog({ viewerId, start, onClose }: { viewerId: number; start: ChangeDialogStart; onClose: () => void }) {
  const t = useTranslations();
  // 열 때마다 처음부터 시작하도록 번호를 올려 안쪽 상태를 새로 만든다. 닫히는 동안에는 마지막 내용을 그대로 둔다
  const [previous, setPrevious] = useState<ChangeDialogStart>(null);
  const [shown, setShown] = useState<{ start: Exclude<ChangeDialogStart, null>; id: number } | null>(null);
  if (start !== previous) {
    setPrevious(start);
    if (start !== null) setShown({ start, id: (shown?.id ?? 0) + 1 });
  }
  if (shown === null) return null;
  return shown.start === "find" ? (
    <FindSheet key={shown.id} viewerId={viewerId} open={start !== null} onClose={onClose} />
  ) : (
    <SeasonSheet key={shown.id} open={start !== null} title={t("NextSeasonChanges.valueTitle")} onClose={onClose}>
      <NextSeasonChangeForm viewerId={viewerId} target={shown.start} submitLabel={t("Song.save")} onDone={onClose} />
    </SeasonSheet>
  );
}

function FindSheet({ viewerId, open, onClose }: { viewerId: number; open: boolean; onClose: () => void }) {
  const t = useTranslations();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<NextSeasonTarget | null>(null);
  // 이번에 바꾼 채보. 같은 채보를 두 번 고쳐도 하나이고, 지금 값으로 되돌리면 뺀다
  const [done, setDone] = useState<ReadonlySet<number>>(new Set());
  const place = useRef({ top: 0, chartId: 0 });

  const back = () => setPicked(null);
  // 값 화면에서 뒤로 가기를 누르면 창이 아니라 찾기로 돌아간다
  useHistoryClose(open && picked !== null, back);

  // 찾기로 돌아오면 보던 자리와 초점을 되돌린다
  useEffect(() => {
    if (picked !== null || place.current.chartId === 0) return;
    if (dialogRef.current) dialogRef.current.scrollTop = place.current.top;
    dialogRef.current?.querySelector<HTMLElement>(`[data-chart="${place.current.chartId}"]`)?.focus({ preventScroll: true });
  }, [picked]);

  return (
    <SeasonSheet
      open={open}
      title={picked ? t("NextSeasonChanges.valueTitle") : t("NextSeasonChanges.findTitle")}
      onClose={onClose}
      onBack={picked ? back : undefined}
      dialogRef={dialogRef}
    >
      {picked ? (
        <NextSeasonChangeForm
          key={picked.songDifficultyId}
          viewerId={viewerId}
          target={picked}
          submitLabel={t("NextSeasonChanges.saveNext")}
          onDone={(changed) => {
            setDone((before) => {
              const next = new Set(before);
              if (changed) next.add(picked.songDifficultyId);
              else next.delete(picked.songDifficultyId);
              return next;
            });
            back();
          }}
        />
      ) : null}
      <div hidden={picked !== null}>
        <div className="flex flex-col gap-3">
          <input
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-label={t("NextSeasonChanges.findLabel")}
            placeholder={t("NextSeasonChanges.findLabel")}
            autoComplete="off"
            maxLength={100}
            className="w-full rounded-[10px] border border-line bg-card px-3 py-2 text-fg"
          />
          <p className="break-keep text-xs text-fg-dim">{t("NextSeasonChanges.findNote")}</p>
          <FindResults
            viewerId={viewerId}
            text={text}
            onPick={(target) => {
              place.current = { top: dialogRef.current?.scrollTop ?? 0, chartId: target.songDifficultyId };
              setPicked(target);
              if (dialogRef.current) dialogRef.current.scrollTop = 0;
            }}
          />
          <div className="flex items-center justify-between gap-2 rounded-xl bg-table-head px-3 py-2.5 text-[13px]">
            <span role="status" className="text-fg-sub">
              {t.rich("NextSeasonChanges.doneCount", { count: done.size, n: (chunks) => <b className="font-num text-fg">{chunks}</b> })}
            </span>
            <button type="button" onClick={onClose} className="min-h-11 rounded-lg bg-chip-on-bg px-4 font-bold text-chip-on-fg compact:min-h-9">
              {t("NextSeasonChanges.done")}
            </button>
          </div>
        </div>
      </div>
    </SeasonSheet>
  );
}

/** 한글을 입력하는 동안 글자마다 묻지 않도록 잠깐 기다린다(서열표 분석의 검색과 같은 시간). */
const SEARCH_DELAY_MS = 250;

function FindResults({ viewerId, text, onPick }: { viewerId: number; text: string; onPick: (target: NextSeasonTarget) => void }) {
  const t = useTranslations();
  const [q, setQ] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  const search = useInfiniteQuery({
    queryKey: nextSeasonChangeKeys.search(viewerId, q),
    queryFn: ({ pageParam, signal }) => searchNextSeasonCharts(q, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
    enabled: q !== "",
  });
  if (q === "") return null;
  if (search.isPending) return <p className="text-sm text-fg-sub">{t("Common.loading")}</p>;
  if (search.isError) {
    return (
      <ErrorRetry onRetry={() => void search.refetch()} retrying={search.isFetching}>
        {t("NextSeasonChanges.findFailed")}
      </ErrorRetry>
    );
  }
  const songs = search.data.pages.flatMap((page) => page.content);
  if (songs.length === 0) return <p className="text-sm text-fg-sub">{t("NextSeasonChanges.findEmpty")}</p>;
  return (
    <>
      {songs.map((song) => (
        <section key={song.songId} aria-label={song.title}>
          <h3 className="mb-1.5 break-words text-sm font-bold">{song.title}</h3>
          <ul className="overflow-hidden rounded-xl border border-line">
            {song.charts.map((chart) => (
              <li key={chart.songDifficultyId} className="border-t border-row-line first:border-t-0">
                <ChartButton chart={chart} onClick={() => onPick({ ...chart, title: song.title })} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {search.hasNextPage ? (
        <button
          type="button"
          onClick={() => void search.fetchNextPage()}
          disabled={search.isFetchingNextPage}
          className="min-h-11 self-center rounded-lg border border-ctl px-4 text-sm text-fg-sub enabled:hover:text-fg disabled:text-disabled"
        >
          {search.isFetchingNextPage ? t("TierHistory.loadingMore") : t("TierHistory.loadMore")}
        </button>
      ) : null}
    </>
  );
}

/** `5.8 · 단일`. 속성이 없으면 난이도만, 난이도가 없으면 `미정`이다. */
function valueText(tier: number | null, pattern: string | null, t: Translator): string {
  return [formatTier(tier, t), pattern === null ? null : patternLabel(pattern, t)].filter((x) => x !== null).join(" · ");
}

/** 넣어 둔 변경: 난이도나 속성이 바뀌면 `5.7 · 복합(단일)`, 추천도와 레이팅 반영은 바뀔 때만 `추천 상`·`레이팅 반영 켜짐`을 잇는다. */
function nextText(chart: NextSeasonChart, t: Translator): string {
  return [
    chart.tier !== chart.nextTier || chart.pattern !== chart.nextPattern ? valueText(chart.nextTier, chart.nextPattern, t) : null,
    chart.recommend !== chart.nextRecommend ? t("Home.newsRecommendChange", { change: chart.nextRecommend === null ? EMPTY_MARK : recommendLabel(chart.nextRecommend, t) }) : null,
    chart.ratingEnabled !== chart.nextRatingEnabled ? t("NextSeasonChanges.ratingChange", { change: chart.nextRatingEnabled ? t("Song.on") : t("Song.off") }) : null,
  ].filter((x) => x !== null).join(" · ");
}

/** 채보 한 줄: 지금 값, 넣어 둔 변경이 있으면 아래에 `→ 다음 시즌 값`. 서열표에 없으면 누를 수 없고 이유를 쓴다. */
function ChartButton({ chart, onClick }: { chart: NextSeasonChart; onClick: () => void }) {
  const t = useTranslations();
  return (
    <button
      type="button"
      data-chart={chart.songDifficultyId}
      disabled={!chart.inTable}
      onClick={onClick}
      className="flex min-h-[52px] w-full items-center gap-2 px-3 py-2 text-left enabled:hover:bg-table-head"
    >
      <span className="shrink-0">
        <ChartBadge part={chart.part} difficulty={chart.difficulty} level={chart.level} compact />
      </span>
      <span className="ml-auto min-w-0 break-keep text-right text-xs leading-5 text-fg-sub">
        {chart.inTable ? valueText(chart.tier, chart.pattern, t) : t("NextSeasonChanges.notInTable")}
        {chart.changed ? <span className="block font-semibold text-check-fg">→ {nextText(chart, t)}</span> : null}
      </span>
      {chart.inTable ? (
        <span aria-hidden="true" className="text-fg-dim">
          ›
        </span>
      ) : null}
    </button>
  );
}
