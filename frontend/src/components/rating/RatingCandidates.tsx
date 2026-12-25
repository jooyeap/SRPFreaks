"use client";

import { useQuery } from "@tanstack/react-query";
import { RatingEntryCard } from "@/components/rating/RatingEntryCard";
import { ErrorRetry } from "@/components/ErrorRetry";
import { Skeleton } from "@/components/Skeleton";
import { ApiError } from "@/lib/api";
import type { RatingCandidateGroup } from "@/lib/api-types";
import { formatScore } from "@/lib/format";
import { fetchMyCandidates, skillKeys } from "@/lib/rating";
import { useTranslations } from "next-intl";

/**
 * 후보곡 한 그룹(접지 않고 바로 최대 10곡). 제목의 순위 범위는 서버가 준 곡의 rank(그룹 안 전체 순위)에서 읽는다(16–25 / 26–35를 코드에 쓰지 않는다).
 * 레이팅 보더(entryLine)이 없으면 그 그룹의 레이팅 목록이 아직 다 차지 않은 것이라 후보곡이 없다.
 */
function CandidateGroup({ kind, group }: { kind: "single" | "other"; group: RatingCandidateGroup }) {
  const t = useTranslations();
  const ranks = group.items.map((item) => item.entry.rank);
  const range = ranks.length > 0 ? { from: Math.min(...ranks), to: Math.max(...ranks) } : null;
  const plainTitle = kind === "single" ? t("Chart.patternSingle") : t("Rating.groupOther");
  const title = range ? t(kind === "single" ? "Rating.candidatesSingle" : "Rating.candidatesOther", range) : plainTitle;
  return (
    <section aria-label={plainTitle} className="flex flex-col gap-2">
      <h3 className="font-num text-[15px] font-bold text-fg">{title}</h3>
      {group.entryLine === null ? (
        <p className="text-sm text-fg-sub">{t("Rating.candidatesNotFull")}</p>
      ) : group.items.length === 0 ? (
        <p className="text-sm text-fg-sub">{t("Rating.candidatesNone")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {group.items.map(({ entry, gapToEntry }) => (
            <RatingEntryCard
              key={entry.songDifficultyId}
              entry={entry}
              leading={
                <span className="font-num w-5 shrink-0 text-center text-xs font-bold text-fg-dim">
                  <span aria-hidden="true">{entry.rank}</span>
                  <span className="sr-only">{t("Rating.candidateRankAria", { rank: entry.rank })}</span>
                </span>
              }
              footer={
                // 보더까지 남은 점수: 자리가 모자라면(일본어 360px, 큰 점수) 띄어쓴 곳에서만 두 줄로 꺾인다(break-keep). 숫자와 단위는 떨어지지 않는다
                <p className="font-num break-keep pr-1 text-right text-[10px] max-[359px]:max-w-[74px] leading-3 text-fg-dim">{t("Rating.candidatesGap", { gap: formatScore(gapToEntry) })}</p>
              }
            />
          ))}
        </ul>
      )}
    </section>
  );
}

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
      <CandidateGroup kind="single" group={data.single} />
      <CandidateGroup kind="other" group={data.other} />
    </div>
  );
}
