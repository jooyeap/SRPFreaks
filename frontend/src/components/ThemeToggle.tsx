"use client";

import { oppositeTheme, parseTheme, THEME_STORAGE_KEY, type Theme } from "@/lib/theme";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

/** 지금 화면에 적용된 테마. data-theme이 없으면 브라우저(시스템) 설정을 따른다. */
export function currentTheme(): Theme {
  const fromAttribute = parseTheme(document.documentElement.getAttribute("data-theme"));
  if (fromAttribute) {
    return fromAttribute;
  }
  const prefersLight =
    typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: light)").matches;
  return prefersLight ? "light" : "dark";
}

const themeListeners = new Set<() => void>();

function subscribeTheme(listener: () => void): () => void {
  themeListeners.add(listener);
  return () => {
    themeListeners.delete(listener);
  };
}

/**
 * 지금 테마를 상태로 읽는다(분할 버튼의 눌림 표시용).
 * PC 설정 화면은 헤더의 테마 스위치와 같이 보이므로, 어느 쪽을 눌러도 둘이 함께 바뀌어야 한다.
 * 서버는 사용자의 선택을 모르므로 null이고, 브라우저에서 실제 값으로 바뀐다(하이드레이션 오류 방지).
 */
export function useCurrentTheme(): Theme | null {
  return useSyncExternalStore<Theme | null>(subscribeTheme, currentTheme, () => null);
}

/** 테마를 화면(<html data-theme>)에 적용하고 선택을 저장한다. 헤더 스위치, 더보기 시트의 설정 띠, 설정 화면이 같이 쓴다. */
export function applyTheme(next: Theme): void {
  document.documentElement.setAttribute("data-theme", next);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // 저장소를 못 쓰는 환경이어도 이번 화면에서는 바뀐다 (새로고침하면 시스템 설정으로 돌아감)
  }
  themeListeners.forEach((listener) => listener());
}

/**
 * 다크/라이트 전환 스위치: 해(라이트) · 달(다크) 아이콘이 있는 둥근 스위치.
 * 상태(useState)를 쓰지 않고 클릭할 때마다 DOM에서 현재 값을 읽는다.
 * 서버에서는 사용자의 선택을 알 수 없어서, 상태로 모양을 바꾸면 서버/브라우저 화면이 달라져 하이드레이션 오류가 나기 때문이다.
 * 그래서 마크업은 항상 같게 두고, 손잡이 위치와 아이콘 색은 <html data-theme>을 보는 CSS(.theme-switch, globals.css)가 정한다.
 * 색만으로 의미를 전달하지 않도록 해/달 모양을 같이 둔다.
 */
export function ThemeToggle() {
  const t = useTranslations("Common");
  function toggle() {
    applyTheme(oppositeTheme(currentTheme()));
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={t("themeToggle")}
      title={t("themeToggle")}
      className="theme-switch relative grid h-7 w-14 shrink-0 grid-cols-2 items-center rounded-lg border border-ctl bg-table-head"
    >
      <span className="theme-thumb absolute left-0.5 top-0.5 h-5 w-6 rounded-full bg-chip-on-bg" aria-hidden="true" />
      <svg className="theme-sun relative mx-auto h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
      <svg className="theme-moon relative mx-auto h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
      </svg>
    </button>
  );
}
