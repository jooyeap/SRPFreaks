"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useVisibleRecords } from "@/components/RecordDeleteProvider";
import { RecentCharts } from "@/components/record/RecentCharts";
import { RecordForm, type RecordChart } from "@/components/record/RecordForm";
import { RecordHead } from "@/components/record/RecordHead";
import { SaveResultCard, type SaveOutcome } from "@/components/record/SaveResultCard";
import { RatingChangeSheet } from "@/components/rating/RatingChangeSheet";
import { ratePercent } from "@/components/record/RecordList";
import { EMPTY_MARK, formatPlayedDate } from "@/lib/format";
import { useWakeLock } from "@/lib/wake-lock";
import { fetchRecordsOfChart, recordKeys, type RecordResponse } from "@/lib/records";
import { useTranslations } from "next-intl";
import { useHistoryClose } from "@/lib/use-history-close";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { EXIT_MS, prefersReducedMotion, useExitPresence, useHeldWhileOpen } from "@/lib/use-exit-presence";

/**
 * 기록 등록 창. 브라우저 기본 <dialog>를 쓴다.
 * showModal()을 쓰면 브라우저가 (1) 창 밖을 클릭할 수 없게 막고 (2) 포커스를 창 안에 가두고 (3) Esc로 닫는 동작을
 * 직접 처리해 준다. 이 세 가지를 직접 만들면 접근성 버그가 생기기 쉬워서 기본 기능에 맡겼다.
 * 모바일은 아래에서 올라오는 시트, 데스크톱(md 이상)은 가운데 창이다 (DESIGN-UI 10장).
 * 휴대폰 키보드가 뜨면 창 바닥을 키보드 위로 올린다(useKeyboardInset). 줄은 숨기지 않고 창 안에서 스크롤된다.
 */
export function RecordDialog({
  chart,
  onClose,
  nextChartAfterSave,
}: {
  chart: RecordChart | null;
  onClose: () => void;
  /**
   * 세트리스트에서 입력 중일 때 저장한 뒤 이어서 입력할 다음 채보를 돌려준다. 돌려주면 결과 카드에 `다음 곡 ›` 버튼이 생기고,
   * 누르면 창을 닫지 않고 그 채보의 입력으로 바뀐다. 생략하거나 null이면 버튼이 없고 [닫기]만 있다. 삭제는 항상 창을 닫는다.
   */
  nextChartAfterSave?: (saved: RecordChart) => RecordChart | null;
}) {
  const t = useTranslations();
  const ref = useRef<HTMLDialogElement>(null);
  // 입력하거나 고친 값이 있는지. 있으면 닫기 전에 확인을 받는다(requestClose)
  const dirtyRef = useRef(false);
  const onDirtyChange = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);
  // "최근 입력한 곡"으로 옮겨 간 채보. 창을 닫으면 비워서 다음에 열 때는 부모가 준 채보로 열린다
  const [switched, setSwitched] = useState<RecordChart | null>(null);
  // 저장 직후 결과 카드와, 세트리스트에서 입력 중일 때 카드의 `다음 곡 ›`이 열 다음 채보(없으면 버튼을 숨긴다)
  const [outcome, setOutcome] = useState<SaveOutcome | null>(null);
  const [nextChart, setNextChart] = useState<RecordChart | null>(null);
  // 저장 직후 레이팅 변화 결과 시트(D119). 한 번만 뜨고 닫으면 끝이다(다시 열지 않는다)
  const [sheetOpen, setSheetOpen] = useState(false);
  // 입력을 버릴지 묻는 확인 창. 값은 `입력 버리기`를 눌렀을 때 할 일이고, null이면 창이 없다
  const [discard, setDiscard] = useState<{ run: () => void } | null>(null);
  const active = chart ? (switched ?? chart) : null;
  // 기록 창이 열려 있는 동안 화면이 꺼지지 않게 한다(게임 사이에 달성률을 옮겨 적는 동안)
  useWakeLock(active !== null);
  const close = useCallback(() => {
    setSwitched(null);
    setOutcome(null);
    setNextChart(null);
    setSheetOpen(false);
    setDiscard(null);
    onClose();
  }, [onClose]);
  /** 입력 중인 값이 있으면 확인 창을 띄우고 true. 없으면 false(바로 해도 된다) */
  const askBeforeDiscard = useCallback((run: () => void) => {
    if (!dirtyRef.current) {
      return false;
    }
    setDiscard({ run });
    return true;
  }, []);
  // 사용자가 창을 닫으려는 동작(Esc·X 버튼·바깥 누르기)은 모두 여기로 모은다. 저장·삭제 뒤에는 close를 바로 부른다
  const requestClose = useCallback(() => {
    if (!askBeforeDiscard(close)) {
      close();
    }
  }, [askBeforeDiscard, close]);
  const askBeforeClose = useCallback(() => askBeforeDiscard(close), [askBeforeDiscard, close]);
  /** 창 안에서 다른 입력으로 옮기기(수정 ↔ 새 기록 ↔ 최근 입력한 곡). 닫을 때와 같은 확인을 거친다 */
  const requestSwitch = useCallback(
    (move: () => void) => {
      const asked = askBeforeDiscard(() => {
        setDiscard(null);
        move();
        // 확인 창이 떠 있는 동안에는 바깥 칸에 초점을 줄 수 없어서, 확인 창이 사라진 뒤에 새 폼의 달성률 칸으로 옮긴다
        window.setTimeout(
          () => ref.current?.querySelector<HTMLInputElement>("#achievementRate")?.focus(),
          prefersReducedMotion() ? 0 : EXIT_MS + 60,
        );
      });
      if (!asked) {
        move();
      }
    },
    [askBeforeDiscard],
  );
  // 뒤로 가기를 누르면 이 창만 닫힌다(lib/history-layers.ts). 입력 중인 값이 있으면 닫지 않고 같은 확인을 거친다
  useHistoryClose(chart !== null, close, askBeforeClose);
  // 닫힘 모션(D82, 모션 PR 4): open이 false가 된 뒤에도 나가는 모션이 끝날 때까지 창을 남긴다. history·포커스 판단은 계속 open 기준이다
  const exit = useExitPresence(chart !== null, { onRequestClose: requestClose });
  useKeyboardInset(ref, exit.present);
  // close()가 입력 상태를 비우고 부모가 chart를 비워도, 나가는 동안은 닫히기 직전 화면(폼 또는 결과 카드) 그대로 둔다
  const shown = useHeldWhileOpen(chart !== null, { active, outcome, nextChart });
  const handleSaved = useCallback(
    (_saved: RecordResponse, result: SaveOutcome) => {
      // 창을 닫지 않고 같은 창에서 결과를 보여 준다. 입력 중인 값은 없다(저장됨)
      // 세트리스트의 다음 곡은 저장 직후 정해 두고, 카드의 `다음 곡 ›`을 눌렀을 때만 그 곡으로 넘어간다(예전에는 카드 없이 자동으로 넘어갔다)
      dirtyRef.current = false;
      setDiscard(null); // 저장하는 동안 닫으려 했다면, 저장이 끝난 지금은 물을 것이 없다
      setNextChart(active && nextChartAfterSave ? nextChartAfterSave(active) : null);
      setOutcome(result);
      setSheetOpen(result.ratingSheet != null);
    },
    [active, nextChartAfterSave],
  );
  const closeSheet = useCallback(() => {
    setSheetOpen(false);
    // 제출 버튼이 사라진 뒤라 포커스가 body로 간다. 결과 카드의 첫 버튼으로 돌려 준다
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>("section[role=\"group\"] button")?.focus());
  }, []);
  const goNext = useCallback(() => {
    if (nextChart) {
      // RecordDialogBody의 key가 바뀌어 폼이 새로 만들어진다
      setSwitched(nextChart);
    }
    setNextChart(null);
    setOutcome(null);
    setSheetOpen(false);
  }, [nextChart]);
  // 최근 입력한 곡으로 옮긴다. 저장 결과 화면에서 누르면 결과를 치우고 그 곡의 입력 화면이 된다
  const switchTo = useCallback(
    (next: RecordChart) =>
      requestSwitch(() => {
        setSwitched(next);
        setNextChart(null);
        setOutcome(null);
        setSheetOpen(false);
      }),
    [requestSwitch],
  );

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) {
      return;
    }
    if (exit.present && !dialog.open) {
      // 일부 환경(테스트용 가짜 브라우저)에는 showModal이 없어서 open 속성으로 대신한다
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
      // 열 때 달성률 칸으로 커서를 둔다(브라우저 기본은 첫 버튼). 폼이 아직 없으면(기록을 불러오는 중) 폼이 직접 맞춘다
      dialog.querySelector<HTMLInputElement>("#achievementRate")?.focus();
    } else if (!exit.present && dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [exit.present]);

  // 브라우저가 창을 직접 닫았을 때(close 이벤트) 부모 상태를 맞춘다.
  // Esc나 휴대폰 뒤로 가기를 연달아 누르면 브라우저는 cancel을 막아도 창을 닫아 버린다(페이지가 사용자를 가두지 못하게 하는 규칙).
  // 그때 입력 중인 값이 있으면 버리지 않고 창을 다시 연다. 다음에 닫으려 할 때 확인을 받는다.
  const handleNativeClose = () => {
    const dialog = ref.current;
    if (chart !== null && dirtyRef.current && dialog && typeof dialog.showModal === "function") {
      setDiscard(null);
      if (!dialog.open) {
        dialog.showModal();
      }
      dialog.querySelector<HTMLInputElement>("#achievementRate")?.focus();
      return;
    }
    close();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby="record-dialog-title"
      // 안쪽 창의 close가 React 트리를 타고 올라온 것이면 무시한다(ownEvent와 같은 뜻. ref를 읽는 함수라 감싸지 않고 직접 쓴다)
      onClose={(event) => {
        if (event.target === event.currentTarget) handleNativeClose();
      }}
      {...exit.dialogProps}
      // 창 바깥(::backdrop) 클릭은 dialog 자신이 target이 된다
      onClick={(event) => {
        if (event.target === ref.current) {
          requestClose();
        }
      }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90vh] w-full max-w-none scroll-pb-20 overflow-y-auto rounded-t-[20px] border border-line bg-card p-0 text-fg backdrop:bg-black/60 md:inset-0 md:m-auto md:max-w-md md:rounded-2xl"
    >
      {exit.present && shown.active ? (
        // 여백을 dialog가 아니라 안쪽에 둔다. dialog에 두면 바닥에 붙는 저장 버튼 아래로 내용이 비쳐 보인다
        <div className="flex flex-col gap-[11px] px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-2 md:px-5 md:pb-[18px] md:pt-4">
          <div className="mx-auto -mb-[3px] h-1 w-10 rounded-full bg-chip-line md:hidden" aria-hidden="true" />
          <RecordHead chart={shown.active} onClose={requestClose} />
          {shown.outcome ? (
            <SaveResultCard outcome={shown.outcome} titleId="record-dialog-title" onClose={close} onNext={shown.nextChart ? goNext : undefined} />
          ) : (
            <RecordDialogBody
              key={shown.active.songDifficultyId}
              chart={shown.active}
              onClose={close}
              onSwitch={requestSwitch}
              onSaved={handleSaved}
              onDirtyChange={onDirtyChange}
            />
          )}
          <RecentCharts currentChartId={shown.active.songDifficultyId} onPick={switchTo} />
        </div>
      ) : null}
      <ConfirmDialog
        open={discard !== null}
        title={t("Record.discardTitle")}
        message={t("Record.discardMessage")}
        confirmLabel={t("Record.discardConfirm")}
        onConfirm={() => discard?.run()}
        onCancel={() => setDiscard(null)}
      />
      {/* 레이팅 변화 결과 시트(D119): 결과 카드 위에 겹쳐 열린다. 닫으면 결과 카드(닫기·다음 곡)가 그대로 남는다 */}
      {sheetOpen && outcome?.ratingSheet ? (
        <RatingChangeSheet
          data={outcome.ratingSheet}
          onClose={closeSheet}
          onViewRating={close}
        />
      ) : null}
    </dialog>
  );
}

/**
 * 입력 화면(수정 안내 줄 + 폼). chart가 있을 때만 그려져서 AuthProvider·쿼리가 필요한 코드는 여기에만 있다.
 * 어느 기록을 고치는지(picked)는 이 컴포넌트의 상태라서 창이 닫히거나 다른 채보로 열리면(key) 저절로 초기화된다.
 * 2026-10-22: 기록이 이미 있어도 선택 화면 없이 빈 `기록 등록` 폼으로 바로 열린다(신규 우선).
 * 고쳐야 할 때만 `내 기록` 줄을 펼쳐 그 기록의 `수정`을 누른다(2026-12-25).
 */
function RecordDialogBody({
  chart,
  onClose,
  onSwitch,
  onSaved,
  onDirtyChange,
}: {
  chart: RecordChart;
  /** 바로 닫는다(삭제한 뒤) */
  onClose: () => void;
  /** 다른 입력으로 옮긴다. 입력 중인 값이 있으면 확인을 거친 뒤에 move를 부른다 */
  onSwitch: (move: () => void) => void;
  onSaved: (saved: RecordResponse, outcome: SaveOutcome) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const t = useTranslations();
  const chartId = chart.songDifficultyId;
  const { user } = useAuth();
  const userId = user?.id ?? 0;
  const [picked, setPicked] = useState<RecordResponse | "new">("new");
  const records = useQuery({
    queryKey: recordKeys.ofChart(userId, chartId),
    queryFn: ({ signal }) => fetchRecordsOfChart(chartId, signal),
    enabled: user !== null,
  });
  const loadingRecords = user !== null && records.isPending; // 불러오는 동안 폼을 먼저 그리면 입력이 사라진다
  const visibleRecords = useVisibleRecords(records.data?.content); // 삭제 대기 중인 기록은 뺀다
  const editing = picked === "new" ? null : picked; // null이면 새 기록 등록

  return (
    <>
      {editing ? (
        <div className="-my-1.5 flex min-h-11 flex-wrap items-center gap-x-1.5 text-[13px] text-fg-sub">
          <h2 id="record-dialog-title" className="font-bold text-fg">
            {t("Record.dialogEdit")}
          </h2>
          <span className="font-num">
            {[ratePercent(editing.achievementRate), editing.fullCombo ? "FC" : null, formatPlayedDate(editing.playedAt)]
              .filter((part) => part !== null && part !== EMPTY_MARK)
              .join(" · ")}
          </span>
          <button
            type="button"
            onClick={() => onSwitch(() => setPicked("new"))}
            className="ml-auto min-h-11 text-fg underline underline-offset-[3px]"
          >
            {t("Record.addNew")}
          </button>
        </div>
      ) : (
        <h2 id="record-dialog-title" className="sr-only">
          {t("Record.dialogAdd")}
        </h2>
      )}
      {loadingRecords ? (
        <p className="text-sm text-fg-sub">{t("Common.loading")}</p>
      ) : (
        // key: 수정 대상이 바뀌면 폼을 새로 만들어 입력 초기값이 맞게 한다
        <RecordForm
          key={editing?.id ?? "new"}
          chart={chart}
          record={editing ?? undefined}
          userId={user?.id}
          myRecords={records.isSuccess ? visibleRecords : undefined}
          onEditRecord={(record) => onSwitch(() => setPicked(record))}
          onSaved={onSaved}
          onDeleted={onClose}
          onDirtyChange={onDirtyChange}
        />
      )}
    </>
  );
}
