"use client";

import { useSearchPlaceholder } from "@/lib/search-placeholder";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

const DEBOUNCE_MS = 300;

/**
 * 검색창. 입력할 때마다 서버를 부르지 않도록 입력이 멈춘 뒤(300ms) 값을 올려 보낸다.
 * 값(value)이 밖에서 바뀌면(뒤로 가기 등) 입력칸도 맞춘다. 검색어를 비우면 폴더 목록으로 돌아간다 (DESIGN-UI 9장).
 */
export function SongSearchBox({
  value,
  onCommit,
  id,
  withIcon = false,
}: {
  value: string;
  onCommit: (q: string) => void;
  id?: string;
  /** 입력칸 안 왼쪽에 돋보기를 그린다(곡 목록, 2026-12-25). 높이도 옆 아이콘 버튼과 같은 44px이 된다 */
  withIcon?: boolean;
}) {
  const t = useTranslations();
  const placeholder = useSearchPlaceholder();
  const [text, setText] = useState(value);
  // 밖의 값이 바뀌었을 때만 입력칸을 맞춘다. effect 대신 렌더 중에 이전 값과 비교하는 방식(React 권장)을 쓴다.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(value);
  }

  useEffect(() => {
    if (text === value) {
      return;
    }
    const timer = setTimeout(() => onCommit(text), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text, value, onCommit]);

  const input = (
    <input
      id={id}
      type="search"
      value={text}
      maxLength={100}
      onChange={(e) => setText(e.target.value)}
      placeholder={placeholder}
      aria-label={t("Songs.searchAria")}
      className={
        withIcon
          ? "min-h-11 w-full min-w-0 rounded-xl border border-ctl bg-card py-2 pl-10 pr-3 text-[15px] text-fg placeholder:text-fg-dim"
          : "min-h-12 min-w-0 flex-1 rounded-[10px] border border-ctl bg-card px-4 py-2 text-[15px] text-fg placeholder:text-fg-dim md:basis-[280px]"
      }
    />
  );
  if (!withIcon) return input;
  return (
    <div className="relative min-w-0 flex-1 md:basis-[280px]">
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-fg-dim"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </svg>
      {input}
    </div>
  );
}
