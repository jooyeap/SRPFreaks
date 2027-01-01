"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ErrorRetry } from "@/components/ErrorRetry";
import { NextSeasonChangeForm } from "@/components/season/NextSeasonChangeForm";
import type { TableEntryResponse } from "@/lib/api-types";
import { fetchNextSeasonChangesOfSong, nextSeasonChangeKeys, type NextSeasonTarget } from "@/lib/next-season-changes";

/**
 * 곡 상세 `서열표 값 수정` 창의 `다음 시즌` 쪽(D135). 이미 넣어 둔 변경을 읽어 와 값 폼을 채운다.
 * 변경을 못 읽으면 폼을 열지 않는다: 넣어 둔 값을 모른 채 저장하면 덮어쓰기 때문이다.
 */
export function NextSeasonTableForm({
  viewerId,
  songId,
  target,
  entry,
  onDone,
}: {
  viewerId: number;
  songId: number;
  /** 지금 서열표의 값 */
  target: Pick<NextSeasonTarget, "songDifficultyId" | "title" | "part" | "difficulty" | "level" | "tier">;
  entry: Pick<TableEntryResponse, "pattern" | "recommend" | "ratingEnabled">;
  onDone: () => void;
}) {
  const t = useTranslations();
  const query = useQuery({
    queryKey: nextSeasonChangeKeys.song(viewerId, songId),
    queryFn: ({ signal }) => fetchNextSeasonChangesOfSong(songId, signal),
    // 다른 관리자가 방금 바꿨을 수 있어 열 때마다 새로 받는다
    staleTime: 0,
    gcTime: 0,
  });
  if (query.isError) {
    return (
      <ErrorRetry onRetry={() => void query.refetch()} retrying={query.isFetching}>
        {t("NextSeasonChanges.loadFailed")}
      </ErrorRetry>
    );
  }
  if (!query.data || (query.isFetching && !query.isFetchedAfterMount)) return <p className="text-sm text-fg-sub">{t("Common.loading")}</p>;
  const change = query.data.content.find((row) => row.songDifficultyId === target.songDifficultyId);
  return (
    <NextSeasonChangeForm
      viewerId={viewerId}
      target={{
        songDifficultyId: target.songDifficultyId,
        title: target.title,
        part: target.part,
        difficulty: target.difficulty,
        level: target.level,
        tier: target.tier,
        pattern: entry.pattern,
        recommend: entry.recommend,
        ratingEnabled: entry.ratingEnabled,
        changed: change !== undefined,
        nextTier: change ? change.afterTier : target.tier,
        nextPattern: change ? change.afterPattern : entry.pattern,
        nextRecommend: change ? change.afterRecommend : entry.recommend,
        nextRatingEnabled: change ? change.afterRatingEnabled : entry.ratingEnabled,
      }}
      submitLabel={t("Song.save")}
      onDone={onDone}
    />
  );
}
