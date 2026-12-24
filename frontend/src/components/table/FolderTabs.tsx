"use client";

import { useRef, type KeyboardEvent } from "react";
import type { FolderTab } from "@/lib/folder-tab";
import { useTranslations } from "next-intl";

const TABS: readonly { key: FolderTab; labelKey: "Table.folderTabList" | "Table.folderTabDetail" }[] = [
  { key: "list", labelKey: "Table.folderTabList" },
  { key: "detail", labelKey: "Table.folderTabDetail" },
];

/** 탭과 패널이 서로를 가리키는 id (한 화면에 폴더 탭은 하나뿐) */
export const folderTabId = (key: FolderTab) => `folder-tab-${key}`;
export const folderPanelId = (key: FolderTab) => `folder-panel-${key}`;

/**
 * 서열표 폴더 화면의 `목록 | 현황` 전환(D113, 2026-12-24 개정: 머리 줄 오른쪽 끝의 작은 전환).
 * 어두운 판(`bg-table-head`) 안에서 선택한 칸은 `bg-chip-on-bg` + 굵은 글자라 색만으로 구분하지 않는다.
 * 보이는 칸은 작지만 누르는 칸(button)은 높이 44px다: 안쪽 span만 3px 들여서 칠한다.
 * 판의 윤곽도 높이를 늘리지 않게 border가 아니라 안쪽 ring으로 그린다.
 * role=tablist/tab: 좌우 화살표·Home·End로 옮기면 바로 선택된다(자동 활성). 패널(role=tabpanel)은 부모(TierFolderView)가 그린다.
 */
export function FolderTabs({ value, onChange }: { value: FolderTab; onChange: (tab: FolderTab) => void }) {
  const t = useTranslations();
  const refs = useRef<Partial<Record<FolderTab, HTMLButtonElement | null>>>({});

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
    <div role="tablist" aria-label={t("Table.folderTabsAria")} className="grid grid-cols-2 rounded-xl bg-table-head ring-1 ring-inset ring-line">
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
            id={folderTabId(tab.key)}
            aria-selected={selected}
            aria-controls={folderPanelId(tab.key)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.key)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className="motion-press group flex min-h-11 min-w-14 items-stretch rounded-xl p-[3px] text-[13px]"
          >
            <span
              className={`flex flex-1 items-center justify-center whitespace-nowrap rounded-[9px] px-2 ${
                selected ? "bg-chip-on-bg font-bold text-chip-on-fg" : "text-fg-sub group-hover:bg-card"
              }`}
            >
              {t(tab.labelKey)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
