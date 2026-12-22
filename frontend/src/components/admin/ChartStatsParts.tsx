"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ErrorRetry } from "@/components/ErrorRetry";

/**
 * 서열표 분석(D77) 화면들이 같이 쓰는 작은 조각. 색은 토큰만 쓰고, 판정을 뜻하는 색(경고·좋음/나쁨)은 쓰지 않는다:
 * 값은 글자(숫자와 +/− 부호)가 전하고, 막대는 장식(aria-hidden)이다.
 */

/** 숫자 칸: 모바일에서는 앞에 이름이 붙고(작은 글자), 1024px 이상 표에서는 머리 줄이 이름을 맡아 숨긴다. stacked(PC 오른쪽 좁은 칸)는 표가 없으므로 늘 이름을 붙인다. */
export function StatCell({ label, children, muted = false, stacked = false }: { label: string; children: ReactNode; muted?: boolean; stacked?: boolean }) {
  return (
    <span className={`font-num text-xs tabular-nums ${muted ? "text-fg-dim" : "text-fg"}`}>
      <span className={stacked ? "text-fg-dim" : "text-fg-dim lg:hidden"}>{label} </span>
      {children}
    </span>
  );
}

/** 표 머리 줄(1024px 이상에서만 보인다). 열 크기는 줄과 같은 grid 값을 받는다. */
export function TableHead({ columns, labels }: { columns: string; labels: readonly string[] }) {
  return (
    <div aria-hidden="true" className={`hidden gap-3 border-b border-line bg-table-head px-4 py-2 text-[11px] font-bold text-fg-sub lg:grid ${columns}`}>
      {labels.map((label, index) => (
        <span key={`${label}-${index}`}>{label}</span>
      ))}
    </div>
  );
}

/** 목록 상태: 불러오는 중 / 실패(다시 시도) / 비었음. 내용이 있으면 children. */
export function ListState({
  pending,
  error,
  onRetry,
  retrying,
  empty,
  emptyText,
  children,
}: {
  pending: boolean;
  error: boolean;
  onRetry: () => void;
  retrying: boolean;
  empty: boolean;
  emptyText: string;
  children: ReactNode;
}) {
  const t = useTranslations("ChartStats");
  if (pending) {
    return <p className="text-sm text-fg-sub">{t("loading")}</p>;
  }
  if (error) {
    return (
      <ErrorRetry onRetry={onRetry} retrying={retrying}>
        {t("loadFailed")}
      </ErrorRetry>
    );
  }
  if (empty) {
    return <p className="rounded-2xl border border-line bg-card p-4 text-sm text-fg-sub">{emptyText}</p>;
  }
  return <>{children}</>;
}
