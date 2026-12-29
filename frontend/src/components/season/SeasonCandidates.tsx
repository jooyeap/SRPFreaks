"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ErrorRetry } from "@/components/ErrorRetry";
import { CandidateGroup } from "@/components/rating/CandidateGroup";
import { Skeleton } from "@/components/Skeleton";
import { ApiError } from "@/lib/api";
import { fetchNextSeasonCandidates, nextSeasonKeys, SEASON_GROUP_TITLES, type NextSeasonGroupKey } from "@/lib/next-season";

const RANGE_KEYS = {
  SINGLE: "Rating.candidatesSingle",
  COMPOSITE_SINGLE: "Season.candidatesCompositeSingle",
  OTHER: "Rating.candidatesOther",
} as const satisfies Record<NextSeasonGroupKey, string>;

/** `후보곡` 탭의 다음 시즌 모드(D133). 단일 21위, 복합(단일) 6위, 그 외 26위부터 10곡씩. 순위·점수·보더까지의 차이는 서버 값이다. */
export function SeasonCandidates({ userId }: { userId: number }) {
  const t = useTranslations();
  const { data, isError, error, refetch, isFetching } = useQuery({
    queryKey: nextSeasonKeys.candidates(userId),
    queryFn: ({ signal }) => fetchNextSeasonCandidates(signal),
  });
  if (isError) {
    return (
      <ErrorRetry onRetry={() => void refetch()} retrying={isFetching}>
        {error instanceof ApiError ? error.message : t("Rating.candidatesFailed")}
      </ErrorRetry>
    );
  }
  if (!data) {
    return <Skeleton label={t("Rating.candidatesLoading")} className="h-72" />;
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-fg-sub">{t("Rating.candidatesLead")}</p>
      {data.groups.map((group) => (
        <CandidateGroup key={group.key} title={t(SEASON_GROUP_TITLES[group.key])} rangeKey={RANGE_KEYS[group.key]} group={group} chartCount={data.chartCount} />
      ))}
    </div>
  );
}
