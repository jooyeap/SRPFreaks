import { ChartRow, ROW_COLUMNS } from "@/components/songs/ChartRow";
import { PageSizeSelect } from "@/components/PageSizeSelect";
import type { ChartRowResponse } from "@/lib/api-types";
import { DEFAULT_PAGE_SIZE_OPTIONS } from "@/lib/page-size";
import { useTranslations } from "next-intl";

/** 채보 행 목록 + `더 보기`(20개씩 이어 붙임, 모바일·데스크톱 공통). 총 개수는 서버가 준 값을 그대로 쓴다. */
export function ChartList({
  label,
  rows,
  hasMore,
  loadingMore,
  onMore,
  hrefOf,
  noRecord,
  paging,
}: {
  label: string;
  rows: ChartRowResponse[];
  hasMore: boolean;
  loadingMore: boolean;
  onMore: () => void;
  /** 곡 상세 주소를 바꿀 때 */
  hrefOf?: (row: ChartRowResponse) => string;
  /** 기록 없는 줄의 오른쪽 칸 (ChartRow) */
  noRecord?: "pill" | "text" | "hidden";
  /** 주면 목록 아래 줄에 `20개씩` 선택과 `지금/전체` 개수를 같이 둔다(곡 목록, 2026-12-25) */
  paging?: { total: number; size: number; onSizeChange: (size: number) => void };
}) {
  const t = useTranslations();
  const more = hasMore ? (
    <button
      type="button"
      disabled={loadingMore}
      onClick={onMore}
      className="min-h-11 rounded-[10px] border border-ctl px-4 py-1 text-sm text-fg-sub enabled:hover:text-fg disabled:text-disabled"
    >
      {loadingMore ? t("Songs.loadingMore") : t("Songs.loadMore")}
    </button>
  ) : null;
  return (
    <>
      {/* 데스크톱 열 머리글. 행(ChartRow)과 같은 열 너비·좌우 여백을 쓴다. 장식이라 화면 읽기 프로그램에는 숨기고(aria-hidden) 모바일에는 없다 */}
      <div
        aria-hidden="true"
        className={`hidden border-t border-row-line py-1.5 pl-4 pr-3 text-xs text-fg-dim md:grid ${ROW_COLUMNS} md:gap-x-3`}
      >
        <span>{t("Songs.colTitle")}</span>
        <span>{t("Songs.colChart")}</span>
        <span>
          {t("Songs.colRank")} · {t("Songs.colRate")}
        </span>
      </div>
      <ul aria-label={label}>
        {rows.map((row, i) => (
          <ChartRow key={row.songDifficultyId} row={row} href={hrefOf?.(row)} index={i} noRecord={noRecord} />
        ))}
      </ul>
      {paging ? (
        // 가장 작은 선택(10개)보다 채보가 적으면 고를 것이 없어 줄을 그리지 않는다
        paging.total > Math.min(...DEFAULT_PAGE_SIZE_OPTIONS) ? (
          <div className="flex min-h-15 items-center justify-between gap-2 border-t border-row-line py-2 pl-5 pr-3 text-xs text-fg-sub">
            <PageSizeSelect value={paging.size} onChange={paging.onSizeChange} tall />
            <span className="font-num">
              {rows.length} / {paging.total}
            </span>
            {more}
          </div>
        ) : null
      ) : more ? (
        <div className="border-t border-row-line p-2 text-center">{more}</div>
      ) : null}
    </>
  );
}
