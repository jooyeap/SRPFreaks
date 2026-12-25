"use client";

import type { ReactNode, Ref } from "react";
import type { TableViewMode } from "@/lib/table-view-state";
import type { TileOrder } from "@/lib/table-tiles";
import { useTranslations } from "next-intl";

/**
 * 서열표 첫 화면의 버튼 한 줄(2026-12-25, 시안 table-B-color): `폴더 | 속성별` + 검색 · 정렬 · 필터 아이콘.
 *
 * 아이콘만 보이므로 이름을 글자로 갖는다.
 *  - 검색: 펼침 여부(aria-expanded)
 *  - 정렬: 지금 순서(`정렬: 어려운 순`). 누르면 반대 순서가 되고, 바꾼 순서는 아래 안내 줄에 글자로 나온다
 *  - 필터: 처음 값과 다르게 건 조건 수. 숫자 배지로도 보이고, 처음 값이면 배지가 없다
 * 모두 44px로 눌린다.
 * 넓은 화면(1024px 이상)에서는 요약 카드 오른쪽에 놓이므로 보기 칸 폭을 176px로 고정한다.
 */
export function TableToolbar({
  mode,
  onModeChange,
  searchOpen,
  onSearch,
  order,
  onOrderChange,
  filterCount,
  filtersOpen,
  onFilters,
  filterButtonRef,
}: {
  mode: TableViewMode;
  onModeChange: (mode: TableViewMode) => void;
  searchOpen: boolean;
  onSearch: () => void;
  order: TileOrder;
  onOrderChange: (order: TileOrder) => void;
  filterCount: number;
  filtersOpen: boolean;
  onFilters: () => void;
  filterButtonRef: Ref<HTMLButtonElement>;
}) {
  const t = useTranslations();
  const other: TileOrder = order === "hard" ? "easy" : "hard";
  const name = (value: TileOrder) => t(value === "hard" ? "Table.tilesOrderHard" : "Table.tilesOrderEasy");
  const orderLabel = t("Table.orderButton", { order: name(order), next: name(other) });
  const filterLabel = filterCount > 0 ? t("Table.filterButtonCount", { count: filterCount }) : t("Songs.filter");
  return (
    <div className="flex items-center gap-2 lg:shrink-0">
      <div role="group" aria-label={t("Table.viewLabel")} className="grid min-w-0 flex-1 grid-cols-2 rounded-xl bg-table-head ring-1 ring-inset ring-line md:max-w-56 lg:w-44 lg:flex-none">
        {(["folder", "pattern"] as const).map((value) => {
          const on = mode === value;
          return (
            // 보이는 칸은 38px이지만 누르는 칸은 44px다(안쪽 span만 3px 들여 칠한다, 폴더 화면의 `목록 | 현황`과 같은 방식)
            <button key={value} type="button" aria-pressed={on} onClick={() => onModeChange(value)} className="motion-press group flex min-h-11 min-w-0 items-stretch rounded-xl p-[3px] text-[13px]">
              <span
                className={`flex flex-1 items-center justify-center whitespace-nowrap rounded-[9px] px-1 ${
                  on ? "bg-chip-on-bg font-bold text-chip-on-fg" : "text-fg-sub group-hover:bg-card"
                }`}
              >
                {t(value === "folder" ? "Table.viewFolder" : "Table.viewPattern")}
              </span>
            </button>
          );
        })}
      </div>
      <IconButton label={t("Table.searchTitle")} expanded={searchOpen} controls="table-search" onClick={onSearch}>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </IconButton>
      <IconButton label={orderLabel} onClick={() => onOrderChange(other)}>
        <path d="M8 20V4M4 8l4-4 4 4M16 4v16M12 16l4 4 4-4" />
      </IconButton>
      <IconButton label={filterLabel} expanded={filtersOpen} controls="table-filters" onClick={onFilters} buttonRef={filterButtonRef} badge={filterCount}>
        <path d="M4 6h16M7 12h10M10 18h4" />
      </IconButton>
    </div>
  );
}

function IconButton({
  label,
  expanded,
  controls,
  onClick,
  buttonRef,
  badge = 0,
  children,
}: {
  label: string;
  /** 펼치는 버튼일 때만 준다 */
  expanded?: boolean;
  controls?: string;
  onClick: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
  badge?: number;
  children: ReactNode;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      onClick={onClick}
      className={`motion-press relative grid min-h-11 w-11 shrink-0 compact:w-9 place-items-center rounded-xl border text-fg hover:bg-table-head ${
        expanded ? "border-chip-on-bg bg-table-head" : "border-ctl"
      }`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
      {badge > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-chip-on-bg px-1 font-num text-[11px] font-bold leading-none text-chip-on-fg"
        >
          {badge}
        </span>
      ) : null}
    </button>
  );
}
