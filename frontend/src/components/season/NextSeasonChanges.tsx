"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ErrorRetry } from "@/components/ErrorRetry";
import { NextSeasonChangeDialog, type ChangeDialogStart } from "@/components/season/NextSeasonChangeDialog";
import { Skeleton } from "@/components/Skeleton";
import { TierChangeRow } from "@/components/TierChangeRow";
import type { TierChangeResponse } from "@/lib/api-types";
import { difficultyLabel, formatLevel, formatPlayedDate, partLabel } from "@/lib/format";
import {
  asMergedChange,
  CHANGE_FILTERS,
  changeMark,
  fetchNextSeasonChanges,
  nextSeasonChangeKeys,
  targetOfChange,
  type ChangeFilter,
  type NextSeasonChangeCounts,
} from "@/lib/next-season-changes";

/** 최근에 고친 순서를 지키며 서울 날짜별로 묶는다. */
function groupByDate(rows: readonly TierChangeResponse[]): { date: string; rows: TierChangeResponse[] }[] {
  const groups: { date: string; rows: TierChangeResponse[] }[] = [];
  for (const row of rows) {
    const date = formatPlayedDate(row.changedAt);
    const last = groups[groups.length - 1];
    if (last?.date === date) last.rows.push(row);
    else groups.push({ date, rows: [row] });
  }
  return groups;
}

/**
 * 다음 시즌 미리보기의 `변경` 탭(D135, 시안 최종-1의 1번·최종-2의 1번). 줄은 공지의 서열표 변경과 같은 TierChangeRow이고
 * 표시만 `▼ 0.1`처럼 바뀐 폭이다. ADMIN 이상에게만 `+ 채보 추가`와 `수정`이 보인다(서버가 다시 검사한다).
 * 지금 시즌에 적용하는 버튼은 이 화면에 두지 않는다. 실수로 누르지 않게 ROOT의 설정 화면에만 둔다.
 */
export function NextSeasonChanges({
  viewerId,
  isAdmin,
  filter,
  onFilterChange,
  counts,
}: {
  viewerId: number;
  isAdmin: boolean;
  filter: ChangeFilter;
  onFilterChange: (filter: ChangeFilter) => void;
  /** 아직 못 받았으면 null. 칩에 숫자 없이 글자만 보인다 */
  counts: NextSeasonChangeCounts | null;
}) {
  const t = useTranslations();
  const [dialog, setDialog] = useState<ChangeDialogStart>(null);
  const list = useInfiniteQuery({
    queryKey: nextSeasonChangeKeys.list(viewerId, filter),
    queryFn: ({ pageParam, signal }) => fetchNextSeasonChanges(filter, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
  });
  const rows = list.data?.pages.flatMap((page) => page.content) ?? [];
  const nothing = counts?.all === 0;

  return (
    <div className="flex flex-col gap-3">
      <p className="break-keep text-xs text-fg-sub">{t("NextSeasonChanges.lead")}</p>
      {isAdmin ? (
        <button type="button" onClick={() => setDialog("find")} className="min-h-11 rounded-xl bg-chip-on-bg text-sm font-bold text-chip-on-fg">
          {t("NextSeasonChanges.add")}
        </button>
      ) : null}
      {nothing ? null : (
        <div role="group" aria-label={t("NextSeasonChanges.filterAria")} className="flex flex-wrap gap-1.5">
          {CHANGE_FILTERS.map((x) => {
            const on = filter === x.param;
            return (
              <button
                key={x.param}
                type="button"
                aria-pressed={on}
                onClick={() => onFilterChange(x.param)}
                className={`inline-flex min-h-11 items-center gap-1 rounded-lg border px-2.5 text-[13px] compact:min-h-9 ${on ? "border-check-line bg-check-bg font-bold text-check-fg" : "border-ctl text-fg-sub hover:text-fg"}`}
              >
                {t(x.labelKey)} {counts ? <span className="font-num">{counts[x.count]}</span> : null}
              </button>
            );
          })}
        </div>
      )}
      {list.isPending ? (
        <Skeleton label={t("NextSeasonChanges.loading")} className="h-72" />
      ) : list.isError ? (
        <ErrorRetry onRetry={() => void list.refetch()} retrying={list.isFetching}>
          {t("NextSeasonChanges.loadFailed")}
        </ErrorRetry>
      ) : rows.length === 0 ? (
        <p className="break-keep py-4 text-center text-sm text-fg-sub">{filter === "all" || nothing ? t("NextSeasonChanges.empty") : t("NextSeasonChanges.filterEmpty")}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {groupByDate(rows).map((group) => (
            <section key={group.date} aria-label={group.date} className="flex flex-col gap-2">
              <h2 className="px-1 font-num text-sm font-bold text-fg-sub">
                <time dateTime={group.rows[0].changedAt}>{group.date}</time>
              </h2>
              <ul className="overflow-hidden rounded-2xl border border-line bg-card">
                {group.rows.map((row) => (
                  <li key={row.songDifficultyId} className="flex items-center border-t border-row-line first:border-t-0">
                    <div className="min-w-0 flex-1">
                      <TierChangeRow item={asMergedChange(row)} mark={changeMark(row, t)} className="px-3" />
                    </div>
                    {isAdmin ? (
                      <button
                        type="button"
                        aria-label={t("NextSeasonChanges.editAria", { title: row.title, chart: `${partLabel(row.part)} ${difficultyLabel(row.difficulty)} ${formatLevel(row.level)}` })}
                        onClick={() => setDialog(targetOfChange(row))}
                        className="relative mr-3 min-h-9 shrink-0 rounded-lg border border-ctl px-2.5 text-xs text-fg-sub after:absolute after:-inset-x-1 after:-inset-y-1.5 after:content-[''] hover:text-fg"
                      >
                        {t("NextSeasonChanges.edit")}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {list.hasNextPage ? (
            <button
              type="button"
              onClick={() => void list.fetchNextPage()}
              disabled={list.isFetchingNextPage}
              className="min-h-11 self-center rounded-lg border border-ctl px-4 text-sm text-fg-sub enabled:hover:text-fg disabled:text-disabled"
            >
              {list.isFetchingNextPage ? t("TierHistory.loadingMore") : t("TierHistory.loadMore")}
            </button>
          ) : null}
        </div>
      )}
      {isAdmin ? <NextSeasonChangeDialog viewerId={viewerId} start={dialog} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}
