"use client";

import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { useHistoryClose } from "@/lib/use-history-close";
import { ownEvent, useExitPresence, useHeldWhileOpen } from "@/lib/use-exit-presence";

/**
 * 다음 시즌 변경(D135)의 창 틀. 서열표 값 수정 창(TableEntryEditDialog)과 같은 모양과 규칙이다:
 * 브라우저 기본 <dialog>, 모바일은 아래 시트·md 이상은 가운데 창, 뒤로 가기·Esc·바깥 누르기로 닫힌다.
 * onBack을 주면 Esc·바깥 누르기가 창을 닫는 대신 앞 화면으로 돌아간다(뒤로 가기 한 칸은 앞 화면을 여는 쪽이 쌓는다).
 */
export function SeasonSheet({
  open,
  title,
  onClose,
  onBack,
  dialogRef,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onBack?: () => void;
  /** 스크롤 위치를 기억해야 하는 창이 넘긴다 */
  dialogRef?: RefObject<HTMLDialogElement | null>;
  children: ReactNode;
}) {
  const ownRef = useRef<HTMLDialogElement>(null);
  const ref = dialogRef ?? ownRef;
  const titleId = useId();
  const dismiss = onBack ?? onClose;
  useHistoryClose(open, onClose);
  const exit = useExitPresence(open, { onRequestClose: dismiss });
  const shownTitle = useHeldWhileOpen(open, { title }).title;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // 테스트용 가짜 브라우저에는 showModal이 없어서 open 속성으로 대신한다
    if (exit.present && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    } else if (!exit.present && dialog.open) {
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
    }
  }, [exit.present, ref]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={ownEvent(onClose)}
      {...exit.dialogProps}
      // 창 안쪽 여백을 눌러도 target이 dialog 자신이라 좌표로 바깥인지 가린다
      onClick={(event) => {
        if (event.target !== ref.current) return;
        const rect = ref.current.getBoundingClientRect();
        const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
        if (!inside) dismiss();
      }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90vh] w-full max-w-none overflow-y-auto rounded-t-[20px] border border-line bg-card px-5 pb-5 pt-2.5 text-fg backdrop:bg-black/60 md:inset-0 md:m-auto md:max-w-md md:rounded-xl"
    >
      {exit.present ? (
        <>
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-chip-line md:hidden" aria-hidden="true" />
          <h2 id={titleId} className="mb-3 text-lg font-extrabold">
            {shownTitle}
          </h2>
          {children}
        </>
      ) : null}
    </dialog>
  );
}
