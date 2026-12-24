"use client";

import Link from "next/link";
import type { MouseEvent } from "react";
import type { FolderNeighbors } from "@/lib/folder-nav";
import { formatTier } from "@/lib/format";
import { useTranslations } from "next-intl";

/**
 * 폴더 화면 맨 아래의 이웃 난이도 링크 한 줄: `‹ 5.6` … `5.8 ›` (D68 개정, 2026-12-24).
 * 화면을 가리던 하단 고정 막대(FolderNeighborBar)를 빼면서, 목록 끝에서도 옮겨 갈 수 있게 둔다.
 * 고정하지 않으므로 곡 줄을 가리지 않는다.
 *
 * 그냥 누르면 onNavigate가 옮긴다: 필터·탭을 싣고 스크롤을 맞추는 일이 그 함수에 모여 있다.
 * 새 탭으로 열기(Ctrl·⌘·Shift·Alt)는 막지 않고 링크 주소(hrefFor)를 그대로 쓴다.
 * 끝 난이도에서는 없는 쪽 링크를 그리지 않는다. 남은 쪽은 제자리(왼쪽 = 낮은 쪽)를 지킨다.
 */
export function FolderNeighborLinks({
  neighbors,
  hrefFor,
  onNavigate,
}: {
  neighbors: FolderNeighbors;
  hrefFor: (tier: number | null) => string;
  onNavigate: (tier: number | null) => void;
}) {
  const t = useTranslations();
  const { lower, higher } = neighbors;
  if (!lower && !higher) return null;

  const link = (tier: number | null, prev: boolean) => {
    const label = formatTier(tier, t);
    return (
      <Link
        href={hrefFor(tier)}
        replace
        scroll={false}
        aria-label={t(prev ? "Table.neighborPrevTier" : "Table.neighborNextTier", { tier: label })}
        onClick={(event: MouseEvent<HTMLAnchorElement>) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          onNavigate(tier);
        }}
        className={`inline-flex min-h-11 min-w-16 items-center whitespace-nowrap rounded-lg px-2 font-num text-sm font-semibold text-fg-sub hover:text-fg ${
          prev ? "justify-start" : "ml-auto justify-end"
        }`}
      >
        {prev ? `‹ ${label}` : `${label} ›`}
      </Link>
    );
  };

  return (
    <nav aria-label={t("Table.neighborTiers")} className="flex items-center justify-between">
      {lower ? link(lower.tier, true) : null}
      {higher ? link(higher.tier, false) : null}
    </nav>
  );
}
