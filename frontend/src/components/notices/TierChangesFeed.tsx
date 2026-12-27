"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { ErrorRetry } from "@/components/ErrorRetry";
import { TierChangeRow } from "@/components/TierChangeRow";
import type { TierChangeResponse } from "@/lib/api-types";
import { formatPlayedDate } from "@/lib/format";
import {
  fetchTierChanges,
  markTierChangesSeen,
  mergeSameChart,
  tierChangeKeys,
} from "@/lib/tier-changes";

/** 최신순 목록을 서울 날짜별로 묶는다(같은 날 바뀐 것끼리 한 덩어리). 순서는 그대로 둔다. */
function groupByDate(
  rows: readonly TierChangeResponse[],
): { date: string; rows: TierChangeResponse[] }[] {
  const groups: { date: string; rows: TierChangeResponse[] }[] = [];
  for (const row of rows) {
    const date = formatPlayedDate(row.changedAt);
    const last = groups[groups.length - 1];
    if (last && last.date === date) {
      last.rows.push(row);
    } else {
      groups.push({ date, rows: [row] });
    }
  }
  return groups;
}

/**
 * 공지 화면의 `서열표 변경` 탭(D58). 운영자가 공지를 따로 쓰지 않아도 서열표의 기준 난이도·속성·추천이 바뀐 기록을
 * 날짜별로 자동으로 보여 준다(audit_logs, 바꾼 사람은 서버가 내려 주지 않는다). 로그인 없이 보인다(공개 읽기 경로).
 * 줄은 홈 새소식과 같은 TierChangeRow다. 누르면 서열표에서 들어간 곡 상세로 간다.
 */
export function TierChangesFeed() {
  const t = useTranslations();
  const feed = useInfiniteQuery({
    queryKey: tierChangeKeys.all,
    queryFn: ({ pageParam, signal }) => fetchTierChanges(pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) =>
      last.page + 1 < last.totalPages ? last.page + 1 : undefined,
  });
  const rows = feed.data?.pages.flatMap((page) => page.content) ?? [];
  // 이 탭을 열면 "여기까지 확인함"을 이 기기에 남긴다 → 서열표 묶음의 `최근 변경` 칩이 사라진다
  useEffect(() => {
    if (feed.isSuccess) {
      markTierChangesSeen();
    }
  }, [feed.isSuccess]);

  if (feed.isPending) {
    return <p className="text-sm text-fg-sub">{t("Common.loading")}</p>;
  }
  if (feed.isError) {
    return (
      <ErrorRetry
        onRetry={() => void feed.refetch()}
        retrying={feed.isFetching}
      >
        {t("TierHistory.feedLoadFailed")}
      </ErrorRetry>
    );
  }
  if (rows.length === 0) {
    return <p className="text-sm text-fg-sub">{t("TierHistory.feedEmpty")}</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-fg-dim">{t("TierHistory.feedNote")}</p>
      {groupByDate(rows).map((group) => (
        <section
          key={group.date}
          aria-label={group.date}
          className="flex flex-col gap-2"
        >
          <h2 className="px-1 font-num text-sm font-bold text-fg-sub">
            <time dateTime={group.rows[0].changedAt}>{group.date}</time>
          </h2>
          <ul className="overflow-hidden rounded-2xl border border-line bg-card">
            {/* 같은 날 같은 채보가 여러 번 바뀌었으면 한 줄로 묶는다(2026-11-02) */}
            {mergeSameChart(group.rows).map((item) => (
              <li
                key={`${group.date}-${item.latest.songDifficultyId}`}
                className="border-t border-row-line first:border-t-0"
              >
                {/* 날짜는 위 제목에 있으므로 줄에는 쓰지 않는다 */}
                <TierChangeRow item={item} className="px-3" />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {feed.hasNextPage ? (
        <button
          type="button"
          onClick={() => void feed.fetchNextPage()}
          disabled={feed.isFetchingNextPage}
          className="min-h-10 self-center rounded-lg border border-ctl px-4 text-sm text-fg-sub enabled:hover:text-fg disabled:text-disabled"
        >
          {feed.isFetchingNextPage
            ? t("TierHistory.loadingMore")
            : t("TierHistory.loadMore")}
        </button>
      ) : null}
    </div>
  );
}
