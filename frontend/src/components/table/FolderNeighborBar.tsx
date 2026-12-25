"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { folderHref } from "@/lib/difficulty-table";
import { requestFolderScrollAdjust } from "@/lib/folder-scroll";
import { folderProgressPercent, type FolderNeighbors, type SwipeDirection } from "@/lib/folder-nav";
import { formatTier } from "@/lib/format";
import type { TierGroupResponse } from "@/lib/api-types";
import { useTranslations } from "next-intl";

/**
 * 막대가 차지하는 높이: 위 여유 9px + 알약 48px + 아래 여백 10px = 67px.
 * 토스트와 푸터·본문 아래 여백이 이 값을 쓴다(--bottom-bar-h).
 * 위 여유는 맨 아래까지 내렸을 때 마지막 줄이 알약에 붙지 않게 하는 몫이다.
 */
export const FOLDER_BAR_HEIGHT = "67px";

/**
 * 폴더 화면 맨 아래의 이웃 난이도 이동 바(알약 스테퍼, 2026-11-07).
 * 높이 48px 알약 하나: [‹ 아이콘 + 이전 난이도] [지금 난이도 / 진행 막대 / n/전체] [다음 난이도 + 아이콘 ›].
 * 클릭 영역은 아이콘만이 아니라 알약의 왼쪽 끝~가운데 라벨 앞(이전), 가운데 라벨 뒤~오른쪽 끝(다음) 구역 전체다.
 * 구역 하나가 button 하나이고 안의 원형 아이콘은 장식이다(버튼을 중첩하지 않는다). 눌림 배경·포커스 링도 구역 전체에 그린다.
 * 맨 끝 난이도에서는 없는 쪽 구역을 숨기되(aria-hidden + inert) 자리는 남긴다: 그리드 `1fr auto 1fr`라 가운데 라벨이 항상 정중앙이다.
 * 하단 탭바 바로 위에 고정한다(--tabbar-h, 넓은 화면은 0). 이동은 replace(뒤로 가기 한 번이 서열표).
 * 가운데의 n/전체는 폴더 머리와 같은 값(같은 필터로 센 값)을 부모가 넘긴다.
 *
 * 2026-12-25 개정: 화면 폭 전체의 배경과 구분선을 없애고 알약만 띄운다.
 * 알약은 반투명 + 흐림이고, 불투명도와 글자 대비 근거는 globals.css의 .folder-pill-float에 있다.
 * 바탕(nav)은 누름을 통과시켜 알약 바깥의 곡 줄을 그대로 누를 수 있다.
 */
export function FolderNeighborBar({
  neighbors,
  tier,
  recorded,
  total,
  selectedSide = null,
  onNavigate,
}: {
  neighbors: FolderNeighbors;
  /** 스와이프를 80px 넘게 끌고 있을 때 놓으면 가게 될 쪽(D68). 그쪽 이웃 숫자를 선택 상태(반전)로 보인다. higher = 오른쪽 구역, lower = 왼쪽 구역 */
  selectedSide?: SwipeDirection | null;
  /** 지금 보는 난이도(미정이면 null) */
  tier: number | null;
  recorded: number;
  total: number;
  /** 주면 이동을 이쪽에 맡긴다(필터를 싣고 가려고, D99). 안 주면 예전처럼 필터 없는 주소로 replace 한다 */
  onNavigate?: (tier: number | null) => void;
}) {
  const t = useTranslations();

  // 토스트가 이 바에 가려지지 않게 바 높이를 알린다(곡 상세 바와 같은 방식, Toast.tsx가 --bottom-bar-h를 읽는다)
  useEffect(() => {
    document.documentElement.style.setProperty("--bottom-bar-h", FOLDER_BAR_HEIGHT);
    return () => {
      document.documentElement.style.removeProperty("--bottom-bar-h");
    };
  }, []);

  return (
    <nav aria-label={t("Table.neighborTiers")} className="pointer-events-none fixed inset-x-0 bottom-[var(--tabbar-h)] z-30 pb-[10px] lg:pb-[calc(10px+env(safe-area-inset-bottom))]">
      {/* 넓은 화면의 왼쪽 아래에는 곡 검색 둥근 버튼(SearchFocusButton)이 떠 있어서 그만큼 비워 둔다 */}
      <div className="mx-auto w-full max-w-[1200px] px-4 lg:pl-20">
        <div
          data-testid="folder-pill"
          className="folder-pill-float pointer-events-auto mx-auto grid h-12 max-w-md grid-cols-[1fr_auto_1fr] items-stretch rounded-3xl border border-ctl p-1"
        >
          <Zone group={neighbors.lower} direction="prev" selected={selectedSide === "lower"} onNavigate={onNavigate} />
          <div data-testid="folder-pill-center" className="pointer-events-none flex flex-col items-center justify-center px-2">
            <span className="font-num text-[15px] font-bold leading-tight text-fg">{formatTier(tier, t)}</span>
            <span aria-hidden="true" data-testid="folder-pill-bar" className="my-0.5 block h-[3px] w-16 overflow-hidden rounded-full bg-line">
              <span
                data-testid="folder-pill-fill"
                className="block h-full bg-[var(--stage-ss-bar)]"
                style={{ width: `${folderProgressPercent(recorded, total)}%` }}
              />
            </span>
            {/* 반투명 바탕에서는 --fg-dim의 대비가 4.5에 못 미쳐 --fg-sub를 쓴다 */}
            <span className="font-num text-[9px] leading-tight text-fg-sub">
              {recorded}/{total}
            </span>
          </div>
          <Zone group={neighbors.higher} direction="next" selected={selectedSide === "higher"} onNavigate={onNavigate} />
        </div>
      </div>
    </nav>
  );
}

function Zone({
  group,
  direction,
  selected,
  onNavigate,
}: {
  group: TierGroupResponse | null;
  direction: "prev" | "next";
  selected: boolean;
  onNavigate?: (tier: number | null) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const prev = direction === "prev";
  // 바깥쪽 모서리는 알약 안쪽 반지름(24px - 여백 4px = 20px), 가운데 쪽은 작게
  const shape = prev ? "rounded-l-[20px] rounded-r-lg" : "rounded-l-lg rounded-r-[20px]";
  if (!group) {
    // 자리만 남긴다: 보이지 않고, 탭 순서와 접근성 트리에서도 빠진다
    return <div aria-hidden="true" inert data-testid={`folder-pill-${direction}-empty`} className="invisible" />;
  }
  const label = formatTier(group.tier, t);
  const icon = (
    <span aria-hidden="true" className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full border border-line bg-table-head text-fg-sub">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={prev ? "M10 3 5 8l5 5" : "M6 3l5 5-5 5"} />
      </svg>
    </span>
  );
  // 스와이프로 80px를 넘겨 끌면 이 숫자가 반전된다(놓으면 이 난이도로 간다). 숫자 글자는 그대로라 색만으로 알리지 않는다
  const number = (
    <span
      data-selected={selected ? "true" : undefined}
      className={`font-num text-[13px] font-bold tabular-nums ${selected ? "rounded-md bg-chip-on-bg px-1.5 py-0.5 text-chip-on-fg" : "text-fg-sub"}`}
    >
      {label}
    </span>
  );
  return (
    <button
      type="button"
      data-testid={`folder-pill-${direction}`}
      aria-label={t(prev ? "Table.neighborPrevTier" : "Table.neighborNextTier", { tier: label })}
      onClick={() => {
        if (onNavigate) {
          onNavigate(group.tier);
          return;
        }
        // 맨 위로 올리지 않는다(scroll: false). 이동 직후 목록 머리가 화면 위로 지나가 있으면 새 화면이 머리 위치로 맞춘다(folder-scroll)
        requestFolderScrollAdjust();
        router.replace(folderHref(group.tier), { scroll: false });
      }}
      className={`folder-pill-zone flex h-full min-w-0 items-center gap-2 ${shape} ${prev ? "justify-start pl-0 pr-2" : "justify-end pl-2 pr-0"} hover:bg-table-head active:bg-table-head`}
    >
      {prev ? icon : null}
      {number}
      {prev ? null : icon}
    </button>
  );
}
