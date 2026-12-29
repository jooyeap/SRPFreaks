"use client";

import { useQuery } from "@tanstack/react-query";
import { CandidateGroup } from "@/components/rating/CandidateGroup";
import { ErrorRetry } from "@/components/ErrorRetry";
import { Skeleton } from "@/components/Skeleton";
import { ApiError } from "@/lib/api";
import { fetchMyCandidates, skillKeys } from "@/lib/rating";
import { useTranslations } from "next-intl";

/**
 * `후보곡` 탭 본문 (시안 Me3, D112). 레이팅 목록 바로 다음 순위의 곡(단일 16–25위, 그 외 26–35위)을 보여 주고,
 * 점수가 레이팅 보더(그 그룹 목록 마지막 곡 점수)을 넘으면 레이팅 탭 목록에 들어간다는 안내를 둔다. 탭을 열 때 처음 받는다.
 * 점수·순위·보더까지의 차이는 모두 서버(GET /skills/me/candidates, D110)가 계산한 값이다. 화면은 다시 계산하지 않는다.
 */
export function RatingCandidates({ userId }: { userId: number }) {
  const t = useTranslations();
  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: skillKeys.candidates(userId),
    queryFn: ({ signal }) => fetchMyCandidates(signal),
  });
  if (isPending) {
    return <Skeleton label={t("Rating.candidatesLoading")} className="h-72" />;
  }
  if (isError) {
    return (
      <ErrorRetry onRetry={() => void refetch()} retrying={isFetching}>
        {error instanceof ApiError ? error.message : t("Rating.candidatesFailed")}
      </ErrorRetry>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-fg-sub">{t("Rating.candidatesLead")}</p>
      <CandidateGroup title={t("Chart.patternSingle")} rangeKey="Rating.candidatesSingle" group={data.single} />
      <CandidateGroup title={t("Rating.groupOther")} rangeKey="Rating.candidatesOther" group={data.other} />
    </div>
  );
}
