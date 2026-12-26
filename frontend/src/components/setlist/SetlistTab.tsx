"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type MouseEvent } from "react";
import { Pager, usePaged } from "@/components/Pager";
import { useToast } from "@/components/Toast";
import { SetlistRecommend } from "@/components/setlist/SetlistRecommend";
import { SetlistAddSheet } from "@/components/setlist/SetlistAddSheet";
import { SetlistLine } from "@/components/setlist/SetlistLine";
import { SetlistRowMenu } from "@/components/setlist/SetlistRowMenu";
import { SetlistSegment } from "@/components/setlist/SetlistSegment";
import { RecordDialog } from "@/components/record/RecordDialog";
import type { RecordChart } from "@/components/record/RecordForm";
import { StageRatePill } from "@/components/table/StageRatePill";
import { ApiError } from "@/lib/api";
import type { SetlistItemResponse } from "@/lib/api-types";
import type { SetlistTabKey } from "@/lib/my-page";
import {
  clearDoneSetlist,
  doneCount,
  fetchSetlist,
  removeFromSetlist,
  SETLIST_LIMIT,
  SETLIST_PAGE_SIZE,
  setlistKeys,
} from "@/lib/setlist";
import { ErrorRetry } from "@/components/ErrorRetry";
import { useTranslations } from "next-intl";
import type { Translator } from "@/i18n/translator";

const BUTTON = "flex min-h-11 min-w-[52px] shrink-0 items-center justify-center whitespace-nowrap rounded-[11px] px-2.5 text-[13px] font-bold";
const PRIMARY_BUTTON = `motion-press ${BUTTON} bg-chip-on-bg text-chip-on-fg`;
const SECONDARY_BUTTON = `motion-press ${BUTTON} border border-ctl text-fg hover:bg-table-head`;

/** 세트리스트 줄을 기록 창이 받는 채보 정보로 바꾼다 */
function toRecordChart(item: SetlistItemResponse): RecordChart {
  return {
    songDifficultyId: item.songDifficultyId,
    songId: item.songId,
    title: item.title,
    part: item.part,
    difficulty: item.difficulty,
    level: item.level,
    tier: item.tier,
  };
}

function errorText(error: unknown, t: Translator): string {
  return error instanceof ApiError ? error.message : t("Common.actionFailed");
}

/**
 * 마이페이지 `세트리스트` (D36): 게임장에 가기 전에 담아 둔 오늘 칠 채보 목록.
 * 위에 `담은 곡 | 추천` 전환과 `+ 곡 담기` 버튼이 있다(2026-12-25, 시안 setlist-final). lg 이상은 두 칸을 나란히 보여 주고 전환은 숨긴다.
 *
 * 두 칸은 늘 함께 그려 두고 좁은 화면에서 고르지 않은 칸만 CSS로 숨긴다. 전환할 때 추천의 쪽 번호와 열어 둔 범위 조정이 남는다.
 * 담은 곡 줄의 `입력`은 기존 기록 창을 열고, 저장하면 서버가 계산한 `완료` 표시가 붙는다(줄은 지워지지 않는다).
 * `완료한 곡 비우기`로 다음 방문 전에 한 번에 정리한다. 30곡까지 담을 수 있어 10개씩 나눠 보인다.
 */
export function SetlistTab({ userId, tab, onTabChange }: { userId: number; tab: SetlistTabKey; onTabChange: (tab: SetlistTabKey) => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [recording, setRecording] = useState<RecordChart | null>(null);
  const [adding, setAdding] = useState(false);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const openSheet = (event: MouseEvent<HTMLButtonElement>) => {
    openerRef.current = event.currentTarget;
    setAdding(true);
  };
  /** 창이 닫히면 연 버튼으로 초점을 돌린다. 빈 화면의 버튼은 곡을 담으면 사라지므로 그때는 위쪽 버튼으로 간다 */
  const returnFocus = () => {
    (openerRef.current?.isConnected ? openerRef.current : addButtonRef.current)?.focus();
  };

  const list = useQuery({ queryKey: setlistKeys.list(userId), queryFn: ({ signal }) => fetchSetlist(signal) });
  const items = list.data?.content ?? [];
  const { page, totalPages, pageItems, setPage } = usePaged(items, SETLIST_PAGE_SIZE);

  const refresh = () => queryClient.invalidateQueries({ queryKey: setlistKeys.all });

  /**
   * 세트리스트에서 기록을 저장하면 결과 카드에 `다음 곡 ›` 버튼이 생기고, 누르면 창을 닫지 않고 세트리스트의 다음 곡 입력으로 넘어간다(게임장에서 곡마다 창을 다시 여는 수고를 줄인다).
   * 지금 곡 뒤쪽에서 아직 완료하지 않은 첫 줄, 없으면 앞쪽의 첫 미완료 줄이다. 방금 저장한 곡은 서버의 완료 표시가 아직 안 바뀌었을 수 있어 직접 뺀다.
   * 더 입력할 곡이 없으면 null을 돌려줘서 창이 평소처럼 닫힌다. 
   */
  const nextChartAfterSave = (saved: RecordChart): RecordChart | null => {
    const index = items.findIndex((item) => item.songDifficultyId === saved.songDifficultyId);
    const order = [...items.slice(index + 1), ...items.slice(0, Math.max(index, 0))];
    const next = order.find((item) => !item.done && item.songDifficultyId !== saved.songDifficultyId);
    return next ? toRecordChart(next) : null;
  };
  const remove = useMutation({
    mutationFn: (id: number) => removeFromSetlist(id),
    onSuccess: async () => {
      toast(t("Setlist.removed"));
      await refresh();
    },
    onError: (error) => toast(errorText(error, t), { kind: "error" }),
  });
  const clear = useMutation({
    mutationFn: () => clearDoneSetlist(),
    onSuccess: async (result) => {
      toast(t("Setlist.clearedToast", { count: result.removed }));
      await refresh();
    },
    onError: (error) => toast(errorText(error, t), { kind: "error" }),
  });

  if (list.isPending) {
    return <p className="text-sm text-fg-sub">{t("Common.loading")}</p>;
  }
  if (list.isError) {
    return (
      <ErrorRetry onRetry={() => void list.refetch()} retrying={list.isFetching}>
        {list.error instanceof ApiError ? list.error.message : t("Setlist.loadFailed")}
      </ErrorRetry>
    );
  }

  const done = doneCount(items);
  const addedIds = new Set(items.map((i) => i.songDifficultyId));
  const full = items.length >= SETLIST_LIMIT;
  return (
    <div className="flex flex-col gap-3">
      {/* lg 이상은 전환이 없어 버튼만 남으므로, 위의 `세트리스트 · 내 리스트` 줄 오른쪽 끝에 올려 둔다(높이 0, 아래 끝을 그 줄에 맞춤) */}
      <div className="flex items-center gap-2 lg:-mt-2 lg:h-0 lg:items-end lg:justify-end">
        <SetlistSegment
          label={t("Setlist.tabsAria")}
          className="flex-1 lg:hidden"
          value={tab}
          onChange={onTabChange}
          items={[
            { value: "mine", label: t.rich("Setlist.tabMine", { n: (c) => <span className="font-num">{c}</span>, count: items.length }) },
            { value: "recommend", label: t("Setlist.tabRecommend") },
          ]}
        />
        <button ref={addButtonRef} type="button" aria-haspopup="dialog" onClick={openSheet} className={PRIMARY_BUTTON}>
          {t("Setlist.addSong")}
        </button>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2 lg:items-start">
        <section aria-label={t("Setlist.mineTitle")} className={`rounded-2xl border border-line bg-card ${tab === "mine" ? "" : "max-lg:hidden"}`}>
          {items.length === 0 ? (
            <div className="flex flex-col items-center px-4 py-10 text-center">
              <h2 className="text-[15px] font-bold text-fg">{t("Setlist.emptyTitle")}</h2>
              <p className="mt-2 max-w-[15.5rem] break-keep text-[13px] leading-relaxed text-fg-sub">{t("Setlist.emptyLead")}</p>
              <div className="mt-[18px] flex justify-center gap-2">
                <button type="button" onClick={() => onTabChange("recommend")} className={`${SECONDARY_BUTTON} lg:hidden`}>
                  {t("Setlist.seeRecommend")}
                </button>
                <button type="button" aria-haspopup="dialog" onClick={openSheet} className={PRIMARY_BUTTON}>
                  {t("Setlist.addSong")}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-2.5 pl-3.5 pr-1.5">
                <h2 className="flex min-h-11 items-center text-[15px] font-bold text-fg">{t("Setlist.mineTitle")}</h2>
                <p className="text-xs text-fg-sub">
                  {t.rich("Setlist.doneTotal", { n: (c) => <span className="font-num font-bold text-fg">{c}</span>, done, total: items.length })}
                </p>
                <button
                  type="button"
                  disabled={done === 0 || clear.isPending}
                  onClick={() => clear.mutate()}
                  className="ml-auto min-h-11 px-2 text-xs font-semibold text-fg underline underline-offset-[3px] disabled:text-disabled disabled:no-underline"
                >
                  {clear.isPending ? t("Setlist.clearing") : t("Setlist.clearDone")}
                </button>
              </div>
              {/* 완료 비율 막대. 같은 값이 위에 글자로 있어 장식이다 */}
              <div aria-hidden="true" className="stage-track h-1">
                <div className="h-full bg-done-text" style={{ width: `${(done / items.length) * 100}%` }} />
              </div>
              <ul aria-label={t("Setlist.title")}>
                {pageItems.map((item) => (
                  <SetlistRow
                    key={item.id}
                    item={item}
                    removing={remove.isPending && remove.variables === item.id}
                    onRecord={() => setRecording(toRecordChart(item))}
                    onRemove={() => remove.mutate(item.id)}
                  />
                ))}
              </ul>
              {totalPages > 1 ? (
                <div className="border-t border-row-line py-3">
                  <Pager page={page} totalPages={totalPages} onChange={setPage} />
                </div>
              ) : null}
            </>
          )}
        </section>
        <SetlistRecommend userId={userId} addedIds={addedIds} full={full} className={tab === "recommend" ? "" : "max-lg:hidden"} />
      </div>

      <SetlistAddSheet open={adding} userId={userId} addedIds={addedIds} count={items.length} onClose={() => setAdding(false)} returnFocus={returnFocus} />
      <RecordDialog chart={recording} onClose={() => setRecording(null)} nextChartAfterSave={nextChartAfterSave} />
    </div>
  );
}

/**
 * 담은 곡 한 줄. 오른쪽은 미완료면 `입력` 버튼, 완료면 `[S+ | 93.12]` 알약과 `완료` 글자다.
 * 나머지 동작(완료한 곡의 `수정`, `빼기`)은 `⋮` 안에 있다.
 * 완료는 계산된 값(item.done)이다. 재킷 위 ✓와 `완료` 글자를 같이 써서 색만으로 구분하지 않는다.
 */
function SetlistRow({
  item,
  removing,
  onRecord,
  onRemove,
}: {
  item: SetlistItemResponse;
  removing: boolean;
  onRecord: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations();
  const removeAction = { label: t("Setlist.removeBtn"), ariaLabel: t("Setlist.removeAria", { title: item.title }), onSelect: onRemove, disabled: removing };
  const editAction = { label: t("Record.edit"), ariaLabel: t("Setlist.editAria", { title: item.title }), onSelect: onRecord };
  return (
    <SetlistLine
      chart={item}
      href={`/songs/${item.songId}?chart=${item.songDifficultyId}`}
      done={item.done}
      showMine={!item.done}
      aside={
        <>
          {item.done ? (
            // 알약의 달성률 색(.stage-text)은 바깥의 data-stage에서 온다.
            // 줄(li)이 아니라 이 칸에만 붙여, 줄 배경이나 막대에는 영향이 없다.
            <span data-stage={item.mine?.stage} className="flex shrink-0 flex-col items-end gap-1">
              <StageRatePill stage={item.mine?.stage ?? null} rate={item.mine?.rate} />
              <span className="text-xs font-bold leading-4 text-done-text">{t("Setlist.doneMark")}</span>
            </span>
          ) : (
            <button type="button" onClick={onRecord} aria-label={t("Setlist.recordAria", { title: item.title })} className={SECONDARY_BUTTON}>
              {t("Setlist.inputBtn")}
            </button>
          )}
          <SetlistRowMenu label={item.title} tight={item.done} actions={item.done ? [editAction, removeAction] : [removeAction]} />
        </>
      }
    />
  );
}
