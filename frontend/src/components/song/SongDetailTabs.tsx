"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { SongDetailTab } from "@/lib/song-detail-tab";
import { useTranslations } from "next-intl";

export interface SongDetailTabItem {
  key: SongDetailTab;
  label: string;
  /** 처음 열 때 한 번 불린다. 열지 않은 탭은 그리지 않으므로 그 탭의 데이터도 부르지 않는다 */
  render: () => ReactNode;
}

const tabId = (key: SongDetailTab) => `song-tab-${key}`;
const panelId = (key: SongDetailTab) => `song-panel-${key}`;

/**
 * 곡 상세 `내 기록` 아래의 탭과 내용(2026-12-25, 시안 B안). 화면에 고정하지 않는다.
 *
 * - 접근성: role=tablist/tab/tabpanel. 고른 탭만 Tab 키로 들어가고, 좌우 화살표·Home·End로 옮기면 바로 선택된다(레이팅 탭과 같은 방식).
 *   선택은 굵은 글자와 아래 밑줄로도 보여 색에만 기대지 않는다.
 * - 데이터: 한 번 연 탭은 숨긴 채 남겨 둔다. 다시 열 때 기다리지 않고, 목표 달성률에 넣던 값도 그대로다.
 *   손가락이나 마우스가 탭에 닿는 순간 미리 그려서 누른 뒤의 기다림을 줄인다.
 * - 화면이 튀지 않게: 짧은 탭으로 바꾸면 페이지가 짧아져 브라우저가 스크롤을 위로 당긴다.
 *   바꾸는 순간의 높이를 잠깐 지켜서 지금 스크롤 위치에 필요한 만큼만 자리를 남긴다.
 */
export function SongDetailTabs({ tabs, value, onChange }: { tabs: readonly SongDetailTabItem[]; value: SongDetailTab; onChange: (tab: SongDetailTab) => void }) {
  const t = useTranslations("Song");
  const refs = useRef<Partial<Record<SongDetailTab, HTMLButtonElement | null>>>({});
  const boxRef = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState<readonly SongDetailTab[]>([value]);
  // 주소로 탭이 바뀌어도(뒤로 가기 등) 그 탭을 연다. 렌더 중에 맞추면 빈 화면이 한 번 그려지지 않는다
  if (!opened.includes(value)) setOpened([...opened, value]);
  const prepare = (key: SongDetailTab) => setOpened((list) => (list.includes(key) ? list : [...list, key]));

  const select = (key: SongDetailTab) => {
    const box = boxRef.current;
    if (box && key !== value) box.style.minHeight = `${box.offsetHeight}px`;
    onChange(key);
  };

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || box.style.minHeight === "") return;
    // 아래로 남는 길이만큼은 줄여도 스크롤 위치가 바뀌지 않는다
    const spare = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
    const keep = Math.ceil(parseFloat(box.style.minHeight) - Math.max(0, spare));
    box.style.minHeight = keep > 0 ? `${keep}px` : "";
  }, [value]);

  const move = (index: number) => {
    const next = tabs[(index + tabs.length) % tabs.length].key;
    select(next);
    refs.current[next]?.focus({ preventScroll: true });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const target = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    move(target);
  };

  return (
    <div className="flex min-w-0 flex-col gap-3.5">
      <div role="tablist" aria-label={t("tabsAria")} className="flex border-b border-line">
        {tabs.map((tab, index) => {
          const selected = tab.key === value;
          return (
            <button
              key={tab.key}
              ref={(el) => {
                refs.current[tab.key] = el;
              }}
              type="button"
              role="tab"
              id={tabId(tab.key)}
              aria-selected={selected}
              // 아직 열지 않은 탭은 내용이 없으므로 가리키지 않는다
              aria-controls={opened.includes(tab.key) ? panelId(tab.key) : undefined}
              tabIndex={selected ? 0 : -1}
              onPointerEnter={() => prepare(tab.key)}
              onClick={() => select(tab.key)}
              onKeyDown={(event) => onKeyDown(event, index)}
              // 칸마다 자기 밑줄을 그린다: 일본어 `レーティング`은 360px에서 그 칸만 조금 넓어져 막대 하나를 밀어 옮기는 방식이면 어긋난다
              className={`-mb-px h-[46px] flex-1 whitespace-nowrap border-b-2 px-1 text-sm ${
                selected ? "border-fg font-bold text-fg" : "border-transparent font-medium text-fg-sub hover:text-fg"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div ref={boxRef}>
        {tabs
          .filter((tab) => opened.includes(tab.key))
          .map((tab) => (
            <div
              key={tab.key}
              role="tabpanel"
              id={panelId(tab.key)}
              aria-labelledby={tabId(tab.key)}
              hidden={tab.key !== value}
              className={tab.key === value ? "motion-swap flex flex-col gap-3.5" : undefined}
            >
              {tab.render()}
            </div>
          ))}
      </div>
    </div>
  );
}
