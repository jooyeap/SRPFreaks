"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Pager } from "@/components/Pager";
import { SongJacket } from "@/components/SongJacket";
import { SongSearchBox } from "@/components/songs/SongSearchBox";
import { ChartBadge } from "@/components/table/Badges";
import { StageRatePill } from "@/components/table/StageRatePill";
import { ApiError } from "@/lib/api";
import type { ChartRowResponse } from "@/lib/api-types";
import { patternLabel } from "@/lib/chart-labels";
import { difficultyLabel, EMPTY_MARK, formatLevel, formatRate, formatTier, partLabel } from "@/lib/format";
import { useJackets } from "@/lib/jackets";
import { addToSetlist, groupBySong, SETLIST_LIMIT, searchCharts, setlistKeys } from "@/lib/setlist";
import { ownEvent, useExitPresence } from "@/lib/use-exit-presence";
import { useHistoryClose } from "@/lib/use-history-close";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { useTranslations } from "next-intl";

const SEARCH_INPUT_ID = "setlist-search-input";

/**
 * `+ 곡 담기`로 여는 검색 창 (D36, 2026-12-25 시안 setlist-final).
 * 모바일은 아래에서 올라오는 시트, md 이상은 가운데 창이다. 담아도 닫히지 않아 여러 채보를 이어서 담는다.
 *
 * 창을 여닫는 방식은 다른 창과 같다: <dialog>가 초점 가두기를, useHistoryClose가 뒤로 가기를, useExitPresence가 닫힘 모션을 맡는다.
 * 휴대폰 키보드가 뜨면 useKeyboardInset이 창을 키보드 위로 올리고, 결과 목록만 창 안에서 스크롤된다.
 * 초점은 창이 화면에서 완전히 사라진 뒤에 부모의 returnFocus로 돌려준다.
 * 닫힘 모션 동안에는 <dialog>가 아직 열려 있어서 바깥 버튼이 초점을 받지 못한다.
 */
export function SetlistAddSheet({
  open,
  userId,
  addedIds,
  count,
  onClose,
  returnFocus,
}: {
  open: boolean;
  userId: number;
  addedIds: ReadonlySet<number>;
  /** 지금 담은 채보 수 */
  count: number;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const t = useTranslations();
  const ref = useRef<HTMLDialogElement>(null);
  const returnFocusRef = useRef(returnFocus);
  useEffect(() => {
    returnFocusRef.current = returnFocus;
  });
  useHistoryClose(open, onClose);
  const exit = useExitPresence(open, { onRequestClose: onClose });

  useEffect(() => {
    const dialog = ref.current;
    if (!exit.present || !dialog) return;
    // 일부 환경(테스트용 가짜 브라우저)에는 showModal이 없어서 open 속성으로 대신한다
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    document.getElementById(SEARCH_INPUT_ID)?.focus();
    return () => returnFocusRef.current();
  }, [exit.present]);
  useKeyboardInset(ref, exit.present);

  if (!exit.present) return null;
  return (
    <dialog
      ref={ref}
      aria-labelledby="setlist-add-title"
      onClose={ownEvent(onClose)}
      {...exit.dialogProps}
      // 검색 입력칸은 글자가 있을 때 Esc를 "지우기"로 먼저 쓴다. 한 번에 닫히도록 여기서 직접 닫는다(헤더 검색과 같은 방식)
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose(); // 창 바깥(::backdrop)
      }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 flex h-[min(640px,82dvh)] max-h-none w-full max-w-none flex-col overflow-hidden rounded-t-[20px] border border-line bg-card p-0 text-fg backdrop:bg-black/60 md:inset-0 md:m-auto md:max-w-lg md:rounded-2xl"
    >
      <div className="flex shrink-0 items-center gap-2 pl-4 pr-1.5 pt-1.5">
        <h2 id="setlist-add-title" className="text-base font-bold">
          {t("Setlist.addTitle")}
        </h2>
        <p className="ml-auto text-[13px] text-fg-sub">
          {t.rich("Setlist.addCount", { n: (c) => <span className="font-num">{c}</span>, count, limit: SETLIST_LIMIT })}
        </p>
        <button type="button" onClick={onClose} aria-label={t("Common.close")} className="grid h-11 w-11 place-items-center rounded-lg text-fg hover:bg-table-head">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <SearchPanel userId={userId} addedIds={addedIds} full={count >= SETLIST_LIMIT} />
    </dialog>
  );
}

/** 창이 열려 있을 때만 그려서, 닫았다 다시 열면 검색어가 비어 있다. */
function SearchPanel({ userId, addedIds, full }: { userId: number; addedIds: ReadonlySet<number>; full: boolean }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const jackets = useJackets();
  const listRef = useRef<HTMLDivElement>(null);
  const [q, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const term = q.trim();

  const result = useQuery({
    queryKey: setlistKeys.search(userId, term, page),
    queryFn: ({ signal }) => searchCharts(term, page, signal),
    enabled: term !== "",
    placeholderData: keepPreviousData, // 쪽을 넘기는 동안 이전 결과를 그대로 보여 줘 화면이 깜빡이지 않는다
  });

  // 안내는 토스트가 아니라 창 안에 적는다. 토스트는 <dialog> 뒤에 가려서 보이지 않는다
  const add = useMutation({
    mutationFn: (chart: ChartRowResponse) => addToSetlist(chart.songDifficultyId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: setlistKeys.all }),
  });
  const toTop = () => {
    if (listRef.current) listRef.current.scrollTop = 0;
  };

  return (
    <>
      <div className="shrink-0 px-4 pb-2 pt-1.5">
        <div className="flex">
          <SongSearchBox
            id={SEARCH_INPUT_ID}
            withIcon
            value={q}
            onCommit={(next) => {
              setQuery(next);
              setPage(0); // 검색어가 바뀌면 1쪽부터
              toTop();
            }}
          />
        </div>
        <p className="mt-2.5 break-keep text-xs text-fg-sub">{full ? t("Setlist.limitFull", { limit: SETLIST_LIMIT }) : t("Setlist.addHint")}</p>
        {/* 30곡이 찼거나 이미 담긴 경우 등 서버가 거절한 문구를 그대로 보여 준다 */}
        {add.isError ? (
          <p role="alert" className="mt-1 break-keep text-xs font-bold text-danger">
            {add.error instanceof ApiError ? add.error.message : t("Common.actionFailed")}
          </p>
        ) : null}
        <p role="status" className="sr-only">
          {add.isSuccess ? t("Setlist.added") : ""}
        </p>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {term === "" ? null : result.isPending ? (
          <p className="py-2 text-sm text-fg-sub">{t("Setlist.searching")}</p>
        ) : result.isError ? (
          <p role="alert" className="py-2 text-sm text-fg">
            {result.error instanceof ApiError ? result.error.message : t("Setlist.searchFailed")}
          </p>
        ) : result.data.content.length === 0 ? (
          <p className="py-2 text-sm text-fg-sub">{t("Setlist.noResults")}</p>
        ) : (
          <>
            <ul aria-label={t("Setlist.resultsAria")} className="flex flex-col">
              {groupBySong(result.data.content).map((song) => (
                <li key={song.songId} className="border-b border-row-line py-2.5">
                  <div className="flex items-center gap-2.5">
                    {jackets.visible ? <SongJacket url={jackets.urlOf(song.songId)} title={song.title} className="size-9 rounded-lg" /> : null}
                    <p className="min-w-0 truncate text-sm font-bold text-fg">{song.title}</p>
                  </div>
                  <div className="mt-2 flex flex-col gap-1.5">
                    {song.charts.map((chart) => {
                      const added = addedIds.has(chart.songDifficultyId);
                      return (
                        <ChartAddButton
                          key={chart.songDifficultyId}
                          chart={chart}
                          added={added}
                          disabled={full && !added}
                          onAdd={() => {
                            if (!added && !add.isPending) add.mutate(chart);
                          }}
                        />
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
            <div className="pt-3">
              <Pager
                page={page}
                totalPages={result.data.totalPages}
                onChange={(next) => {
                  setPage(next);
                  toTop();
                }}
              />
            </div>
          </>
        )}
      </div>
    </>
  );
}

/**
 * 채보 하나를 담는 버튼(2026-12-26, 시안 setlist-add-3 B안).
 * 한 줄: `채보 칩 · 기준 난이도 · 속성 | 내 기록 · +/✓`.
 *
 * 왼쪽 묶음은 자리가 모자라면 난이도·속성이 칩 아래로 내려간다.
 * 그래서 긴 속성(`복합(단일)`, `レーティング除外`)도 말줄임하지 않는다.
 * 360px 미만에서는 줄마다 모양이 달라지지 않게 항상 아래로 내린다.
 */
function ChartAddButton({ chart, added, disabled, onAdd }: { chart: ChartRowResponse; added: boolean; disabled: boolean; onAdd: () => void }) {
  const t = useTranslations();
  const { mine, tier, patternType } = chart;
  // 한 곡에 채보가 여럿이라 버튼 이름에 채보까지 넣어 구분한다
  const title = `${chart.title} ${partLabel(chart.part)} ${difficultyLabel(chart.difficulty)} ${formatLevel(chart.level)}`;
  // aria-label은 버튼 안 글자를 덮어쓰므로, 화면에 보이는 값을 이름에도 모두 적는다.
  // 옛 응답처럼 값 자체가 없으면(undefined) `미정`으로 단정하지 않고 화면과 이름에서 모두 뺀다.
  const name = [
    added ? t("Setlist.addedAria", { title }) : t("Setlist.addAria", { title }),
    tier === undefined ? null : t("Chart.tierAria", { tier: formatTier(tier, t) }),
    patternType === undefined ? null : patternType ? t("Chart.patternValue", { pattern: patternLabel(patternType, t) }) : t("SongCreate.noPattern"),
    mine ? `${t("Setlist.myBest")} ${mine.stage} ${formatRate(mine.rate)}` : t("Progress.noRecord"),
  ]
    .filter((part) => part !== null)
    .join(", ");

  return (
    <button
      type="button"
      // 알약의 달성률 글자색(.stage-text)이 이 값을 물려받는다
      data-stage={mine?.stage}
      // 누른 버튼이 disabled가 되면 초점이 사라져서, 담긴 뒤에는 aria-disabled로만 막는다
      disabled={disabled}
      aria-disabled={added || undefined}
      onClick={onAdd}
      aria-label={name}
      className={`flex min-h-[46px] w-full min-w-0 items-center gap-2 rounded-[11px] border py-1.5 pl-2 pr-2.5 text-left ${
        added ? "cursor-default border-done" : "border-ctl enabled:hover:bg-table-head disabled:opacity-50"
      }`}
    >
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        <ChartBadge part={chart.part} difficulty={chart.difficulty} level={chart.level} compact />
        <span className="flex items-baseline gap-1.5 whitespace-nowrap text-xs text-fg-sub max-[359px]:basis-full">
          {tier === undefined ? null : <b className={`text-sm text-fg ${tier === null ? "" : "font-num"}`}>{formatTier(tier, t)}</b>}
          {patternType === undefined ? null : <span>{patternType ? patternLabel(patternType, t) : EMPTY_MARK}</span>}
        </span>
      </span>
      {mine ? <StageRatePill stage={mine.stage} rate={mine.rate} /> : <span className="shrink-0 text-xs text-fg-dim">{t("Progress.noRecord")}</span>}
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className={`h-4 w-4 shrink-0 ${added ? "text-done-text" : "text-fg"}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={added ? "M5 12l5 5 9-10" : "M12 5v14M5 12h14"} />
      </svg>
    </button>
  );
}
