"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/components/Toast";
import { useVisibleRecords } from "@/components/RecordDeleteProvider";
import { RecentCharts } from "@/components/record/RecentCharts";
import { RecordForm, type RecordChart } from "@/components/record/RecordForm";
import { SaveResultCard, type SaveOutcome } from "@/components/record/SaveResultCard";
import { RatingChangeSheet } from "@/components/rating/RatingChangeSheet";
import { RecordList } from "@/components/record/RecordList";
import { formatRate } from "@/lib/format";
import { useWakeLock } from "@/lib/wake-lock";
import { fetchRecordsOfChart, recordKeys, recordOriginText, type RecordResponse } from "@/lib/records";
import { useTranslations } from "next-intl";
import { useHistoryClose } from "@/lib/use-history-close";
import { useExitPresence, useHeldWhileOpen } from "@/lib/use-exit-presence";

/** 달성률이 가장 높은 기록(서열표에 보이는 기록). 같으면 목록 앞(더 최근) */
function bestOf(records: readonly RecordResponse[] | undefined): RecordResponse | null {
  return (records ?? []).reduce<RecordResponse | null>(
    (best, r) => (best === null || r.achievementRate > best.achievementRate ? r : best),
    null,
  );
}

/**
 * 기록 등록 창. 브라우저 기본 <dialog>를 쓴다.
 * showModal()을 쓰면 브라우저가 (1) 창 밖을 클릭할 수 없게 막고 (2) 포커스를 창 안에 가두고 (3) Esc로 닫는 동작을
 * 직접 처리해 준다. 이 세 가지를 직접 만들면 접근성 버그가 생기기 쉬워서 기본 기능에 맡겼다.
 * 모바일은 아래에서 올라오는 시트, 데스크톱(md 이상)은 가운데 창이다 (DESIGN-UI 10장).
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
  const toast = useToast();
  // "최근 입력한 곡"으로 옮겨 간 채보. 창을 닫으면 비워서 다음에 열 때는 부모가 준 채보로 열린다
  const [switched, setSwitched] = useState<RecordChart | null>(null);
  // 저장 직후 결과 카드와, 세트리스트에서 입력 중일 때 카드의 `다음 곡 ›`이 열 다음 채보(없으면 버튼을 숨긴다)
  const [outcome, setOutcome] = useState<SaveOutcome | null>(null);
  const [nextChart, setNextChart] = useState<RecordChart | null>(null);
  // 저장 직후 레이팅 변화 결과 시트(D119). 한 번만 뜨고 닫으면 끝이다(다시 열지 않는다)
  const [sheetOpen, setSheetOpen] = useState(false);
  // 입력을 버리고 닫을지 묻는 확인 창
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const active = chart ? (switched ?? chart) : null;
  // 기록 창이 열려 있는 동안 화면이 꺼지지 않게 한다(게임 사이에 달성률을 옮겨 적는 동안)
  useWakeLock(active !== null);
  const close = useCallback(() => {
    setSwitched(null);
    setOutcome(null);
    setNextChart(null);
    setSheetOpen(false);
    setConfirmingDiscard(false);
    onClose();
  }, [onClose]);
  /** 입력 중인 값이 있으면 확인 창을 띄우고 true. 없으면 false(바로 닫아도 된다) */
  const askBeforeDiscard = useCallback(() => {
    if (!dirtyRef.current) {
      return false;
    }
    setConfirmingDiscard(true);
    return true;
  }, []);
  // 사용자가 창을 닫으려는 동작(Esc·취소 버튼·바깥 누르기)은 모두 여기로 모은다. 저장·삭제 뒤에는 close를 바로 부른다
  const requestClose = useCallback(() => {
    if (!askBeforeDiscard()) {
      close();
    }
  }, [askBeforeDiscard, close]);
  // 뒤로 가기를 누르면 이 창만 닫힌다(lib/history-layers.ts). 입력 중인 값이 있으면 닫지 않고 같은 확인을 거친다
  useHistoryClose(chart !== null, close, askBeforeDiscard);
  // 닫힘 모션(D82, 모션 PR 4): open이 false가 된 뒤에도 나가는 모션이 끝날 때까지 창을 남긴다. history·포커스 판단은 계속 open 기준이다
  const exit = useExitPresence(chart !== null, { onRequestClose: requestClose });
  // close()가 입력 상태를 비우고 부모가 chart를 비워도, 나가는 동안은 닫히기 직전 화면(폼 또는 결과 카드) 그대로 둔다
  const shown = useHeldWhileOpen(chart !== null, { active, outcome, nextChart });
  const handleSaved = useCallback(
    (_saved: RecordResponse, result: SaveOutcome) => {
      // 창을 닫지 않고 같은 창에서 결과를 보여 준다. 입력 중인 값은 없다(저장됨)
      // 세트리스트의 다음 곡은 저장 직후 정해 두고, 카드의 `다음 곡 ›`을 눌렀을 때만 그 곡으로 넘어간다(예전에는 카드 없이 자동으로 넘어갔다)
      dirtyRef.current = false;
      setConfirmingDiscard(false); // 저장하는 동안 닫으려 했다면, 저장이 끝난 지금은 물을 것이 없다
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
  const switchTo = useCallback(
    (next: RecordChart) => {
      // 입력 중인 값이 있으면 옮기지 않는다 (바깥 클릭으로 닫히지 않게 하는 것과 같은 이유)
      if (dirtyRef.current) {
        toast(t("Record.hasInput"), { kind: "info" });
        return;
      }
      setSwitched(next);
    },
    [toast, t],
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
      setConfirmingDiscard(false);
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
      className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90vh] w-full max-w-none overflow-y-auto rounded-t-[20px] border border-line bg-card px-5 pb-5 pt-2.5 text-fg backdrop:bg-black/60 md:inset-0 md:m-auto md:max-w-md md:rounded-xl"
    >
      {exit.present && shown.active ? (
        <>
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-chip-line md:hidden" aria-hidden="true" />
          {shown.outcome ? (
            <SaveResultCard outcome={shown.outcome} onClose={close} onNext={shown.nextChart ? goNext : undefined} />
          ) : (
            <>
              <RecentCharts currentChartId={shown.active.songDifficultyId} onPick={switchTo} />
              <RecordDialogBody key={shown.active.songDifficultyId} chart={shown.active} onClose={close} onCancel={requestClose} onSaved={handleSaved} onDirtyChange={onDirtyChange} />
            </>
          )}
        </>
      ) : null}
      <ConfirmDialog
        open={confirmingDiscard}
        title={t("Record.discardTitle")}
        message={t("Record.discardMessage")}
        confirmLabel={t("Record.discardConfirm")}
        onConfirm={close}
        onCancel={() => setConfirmingDiscard(false)}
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
 * 창 안쪽(제목 줄 + 기록 목록 + 폼). chart가 있을 때만 그려져서 AuthProvider·쿼리가 필요한 코드는 여기에만 있다.
 * 어느 기록을 고치는지(picked)는 이 컴포넌트의 상태라서 창이 닫히거나 다른 채보로 열리면(key) 저절로 초기화된다.
 * 2026-10-22: 기록이 이미 있어도 선택 화면 없이 빈 `기록 등록` 폼으로 바로 열린다(신규 우선).
 * 고쳐야 할 때만 제목 줄 `기존 기록 수정`(가장 높은 기록)이나 목록의 `수정`으로 넘어간다.
 */
function RecordDialogBody({
  chart,
  onClose,
  onCancel,
  onSaved,
  onDirtyChange,
}: {
  chart: RecordChart;
  /** 바로 닫는다(삭제한 뒤) */
  onClose: () => void;
  /** 취소 버튼. 입력 중인 값이 있으면 확인을 거친다 */
  onCancel: () => void;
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
  const best = bestOf(visibleRecords);
  const editing = picked === "new" ? null : picked; // null이면 새 기록 등록
  const hasRecords = visibleRecords.length > 0;

  return (
    <>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="record-dialog-title" className="text-lg font-extrabold">
              {editing ? t("Record.dialogEdit") : t("Record.dialogAdd")}
            </h2>
            {/* 기본은 새 기록 등록이다. 고쳐야 할 때만 `기존 기록 수정`으로 넘어가고, 수정 중에는 `새 기록 추가`로 돌아온다 */}
            {editing ? (
              <button
                type="button"
                onClick={() => setPicked("new")}
                className="min-h-9 shrink-0 rounded-lg border border-ctl px-3.5 text-sm text-fg-sub hover:text-fg"
              >
                {t("Record.addNew")}
              </button>
            ) : hasRecords ? (
              <button
                type="button"
                onClick={() => best && setPicked(best)}
                className="min-h-9 shrink-0 rounded-lg border border-ctl px-3.5 text-sm text-fg-sub hover:text-fg"
              >
                {t("Record.editExisting")}
              </button>
            ) : null}
          </div>
          <p className="break-keep mb-3 text-xs leading-relaxed text-fg-sub">
            {editing
              ? t("Record.editingBanner", { rate: formatRate(editing.achievementRate), fc: editing.fullCombo ? " · FC" : "", origin: recordOriginText(editing, t) })
              : hasRecords
                ? t("Record.newKeepsOld")
                : t("Record.firstRecord")}
          </p>
          <RecordList songDifficultyId={chartId} editingId={editing?.id ?? null} onEdit={setPicked} />
          {loadingRecords ? (
            <p className="text-sm text-fg-sub">{t("Common.loading")}</p>
          ) : (
            // key: 수정 대상이 바뀌면 폼을 새로 만들어 입력 초기값이 맞게 한다
            <RecordForm
              key={editing?.id ?? "new"}
              chart={chart}
              record={editing ?? undefined}
              userId={user?.id}
              onSaved={onSaved}
              onDeleted={onClose}
              onCancel={onCancel}
              onDirtyChange={onDirtyChange}
            />
          )}
    </>
  );
}
