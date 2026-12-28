"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { visibleTestFeatures } from "@/lib/admin";

/**
 * PC 헤더의 `시험 기능`(D132). 테스터에게만 보이고, 누르면 아래로 목록이 펼쳐진다.
 * ADMIN 이상에게 `관리`가 놓이는 자리를 쓴다. 둘은 함께 보이지 않으므로 메뉴 줄이 길어지지 않는다.
 * 링크를 바로 늘어놓지 않는 이유: 시험 기능이 늘어도 헤더 폭이 그대로여야 한다.
 */
export function TestFeaturesMenu({ idleClass, activeClass }: { idleClass: string; activeClass: string }) {
  const t = useTranslations();
  const pathname = usePathname();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const features = visibleTestFeatures(user);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  if (features.length === 0) {
    return null;
  }
  const active = features.some((feature) => pathname === feature.href);
  return (
    <div
      ref={rootRef}
      className="relative"
      // Tab으로 목록을 벗어나면 닫는다
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button ref={buttonRef} type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)} className={`${active ? activeClass : idleClass} gap-1`}>
        {t("Nav.testFeatures")}
        <svg className="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={open ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
        </svg>
      </button>
      <ul id={listId} hidden={!open} className="absolute left-0 top-full z-30 mt-1 min-w-full rounded-xl border border-line bg-card p-1 shadow-lg">
        {features.map((feature) => (
          <li key={feature.href}>
            <Link
              href={feature.href}
              aria-current={pathname === feature.href ? "page" : undefined}
              onClick={() => setOpen(false)}
              className={`flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 text-sm hover:bg-table-head compact:min-h-9 ${pathname === feature.href ? "font-bold text-fg" : "text-fg-sub hover:text-fg"}`}
            >
              {t(feature.titleKey)}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
