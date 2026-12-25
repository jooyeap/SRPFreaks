"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useHistoryClose } from "@/lib/use-history-close";
import { EXIT_FAST_MS, useExitPresence } from "@/lib/use-exit-presence";

/** 하단 탭바 높이쯤. 이 아래로 내려가면 상자를 위로 연다(px) */
const BOTTOM_SPACE = 72;

export interface RowAction {
  label: string;
  ariaLabel: string;
  onSelect: () => void;
  disabled?: boolean;
}

/**
 * 담은 곡 줄의 `⋮` 버튼과 그 안의 동작 목록(`수정`, `빼기`).
 *
 * 화면 읽기에서도 헷갈리지 않게 메뉴(role="menu") 대신 "펼치는 버튼 + 보통 버튼"으로 만든다.
 * 그래서 Tab으로 바로 안쪽 버튼에 가고, Esc·바깥 누르기·뒤로 가기로 닫힌다.
 * Esc로 닫거나 동작을 고르면 초점은 `⋮`로 돌아간다.
 */
export function SetlistRowMenu({
  label,
  actions,
  tight = false,
}: {
  label: string;
  actions: readonly RowAction[];
  /** 왼쪽 옆이 누를 수 없는 글자(완료한 줄의 알약)일 때. 누르는 칸을 그 위로 더 겹쳐 자리를 14px만 쓴다 */
  tight?: boolean;
}) {
  const t = useTranslations("Setlist");
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  useHistoryClose(open, () => setOpen(false));
  const exit = useExitPresence(open, { ms: EXIT_FAST_MS });

  // 목록 맨 아래 줄에서는 상자가 하단 탭바에 가리므로 위로 연다
  useLayoutEffect(() => {
    if (!open || !buttonRef.current || !panelRef.current) return;
    const below = window.innerHeight - BOTTOM_SPACE - buttonRef.current.getBoundingClientRect().bottom;
    setUp(panelRef.current.offsetHeight > below);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return (
    // 누르는 칸은 44px이고 자리는 24px만 쓴다(왼쪽으로 8px, 오른쪽으로 줄 여백 12px까지 넓힌다)
    <div ref={rootRef} className={`relative -mr-3 shrink-0 ${tight ? "-ml-[18px]" : "-ml-2"}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={t("moreAria", { title: label })}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
        className="grid h-11 w-11 place-items-center rounded-lg text-fg-sub hover:text-fg"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
          <circle cx="12" cy="5" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="12" cy="19" r="1.8" />
        </svg>
      </button>
      {exit.present ? (
        <div
          ref={panelRef}
          id={panelId}
          data-closing={exit.closing ? "true" : undefined}
          className={`motion-reveal absolute right-3 z-30 flex min-w-32 flex-col rounded-xl border border-chip-on-bg bg-table-head p-1 shadow-lg ${up ? "bottom-full" : "top-full"}`}
        >
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              disabled={action.disabled}
              aria-label={action.ariaLabel}
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
                action.onSelect();
              }}
              className="flex min-h-11 items-center rounded-lg px-3 text-left text-sm text-fg hover:bg-card disabled:opacity-60"
            >
              {action.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
