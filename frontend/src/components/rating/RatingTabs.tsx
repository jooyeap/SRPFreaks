"use client";

import { useRef, type KeyboardEvent } from "react";
import type { RatingTabKey } from "@/lib/my-page";
import { useTranslations } from "next-intl";

/**
 * 마이페이지 레이팅 화면 탭(시안 Me3, D112): `레이팅 | 후보곡 | 저장 내역 | 플레이 결산`(플레이 결산은 D129).
 * 선택은 주소 쿼리(`?sub=`)가 쥔다(2026-12-24 개정). 값 목록과 검사는 lib/my-page.ts에 있다.
 */
const TABS: readonly { key: RatingTabKey; labelKey: "Rating.tabList" | "Rating.tabCandidates" | "Rating.tabHistory" | "Rating.tabPlayResult" }[] = [
  { key: "list", labelKey: "Rating.tabList" },
  { key: "candidates", labelKey: "Rating.tabCandidates" },
  { key: "history", labelKey: "Rating.tabHistory" },
  { key: "playResult", labelKey: "Rating.tabPlayResult" },
];

export const RATING_PANEL_ID = "rating-tabpanel";
export const ratingTabId = (key: RatingTabKey) => `rating-tab-${key}`;

/**
 * 알약 한 줄 세그먼트 탭. 접근성: role=tablist/tab, 선택된 탭만 Tab 키로 들어가고(roving tabindex),
 * 좌우 화살표·Home·End로 옮기면 바로 선택된다(자동 활성). 선택은 굵은 글씨 + 배경 반전이라 색만으로 구분하지 않는다.
 * 탭 글자는 한 줄로 고정한다(whitespace-nowrap).
 * 일본어 `レーティング`이 360px에서 칸보다 조금 넓어 꺾였다.
 * 한 줄로 고정하면 그 칸만 글자만큼 넓어지고 나머지 칸이 남은 폭을 나눠 갖는다.
 * 패널(role=tabpanel)은 부모(RatingView)가 그린다. 위 상위 탭(`레이팅 | 통계 | …`, 밑줄)과 모양이 달라 헷갈리지 않는다.
 */
export function RatingTabs({ value, onChange }: { value: RatingTabKey; onChange: (key: RatingTabKey) => void }) {
  const t = useTranslations();
  const refs = useRef<Partial<Record<RatingTabKey, HTMLButtonElement | null>>>({});

  const move = (index: number) => {
    const next = TABS[(index + TABS.length) % TABS.length].key;
    onChange(next);
    refs.current[next]?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    switch (event.key) {
      case "ArrowRight":
        event.preventDefault();
        move(index + 1);
        break;
      case "ArrowLeft":
        event.preventDefault();
        move(index - 1);
        break;
      case "Home":
        event.preventDefault();
        move(0);
        break;
      case "End":
        event.preventDefault();
        move(TABS.length - 1);
        break;
    }
  };

  return (
    <div role="tablist" aria-label={t("Rating.tabsAria")} className="flex gap-0.5 rounded-xl border border-line bg-card p-0.5">
      {TABS.map((tab, index) => {
        const selected = tab.key === value;
        return (
          <button
            key={tab.key}
            ref={(el) => {
              refs.current[tab.key] = el;
            }}
            type="button"
            role="tab"
            id={ratingTabId(tab.key)}
            aria-selected={selected}
            aria-controls={RATING_PANEL_ID}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.key)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-1 text-[13px] ${selected ? "bg-chip-on-bg font-bold text-chip-on-fg" : "text-fg-sub hover:text-fg"}`}
          >
            {t(tab.labelKey)}
          </button>
        );
      })}
    </div>
  );
}
