"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ErrorRetry } from "@/components/ErrorRetry";
import { RatingGroup } from "@/components/rating/RatingGroup";
import { RATING_PANEL_ID, RatingTabs, ratingTabId } from "@/components/rating/RatingTabs";
import { ScrollTopButton } from "@/components/ScrollTopButton";
import { SeasonCardButton } from "@/components/season/SeasonCardButton";
import { SeasonCandidates } from "@/components/season/SeasonCandidates";
import { SeasonPending } from "@/components/season/SeasonPending";
import { SeasonRatingSummary } from "@/components/season/SeasonRatingSummary";
import { Skeleton } from "@/components/Skeleton";
import { TermHelp } from "@/components/TermHelp";
import { ApiError } from "@/lib/api";
import type { RatingTabKey } from "@/lib/my-page";
import { SEASON_GROUP_TITLES, type NextSeasonGroup, type NextSeasonGroupKey, type NextSeasonRatingResponse } from "@/lib/next-season";
import type { TermKey } from "@/lib/term-help";
import { useSeasonRating } from "@/lib/use-season-rating";
import { useSkeletonFade } from "@/lib/use-skeleton-fade";

const GROUPS = {
  SINGLE: { emptyKey: "Rating.emptySingle", term: "nextSingle" },
  // `?`가 없다: 복합(단일)이 어떤 채보인지 정해 둔 설명 문구가 없다
  COMPOSITE_SINGLE: { emptyKey: "Season.emptyCompositeSingle", term: null },
  OTHER: { emptyKey: "Rating.emptyOther", term: "nextOther" },
} as const satisfies Record<NextSeasonGroupKey, { emptyKey: string; term: TermKey | null }>;

/**
 * 마이페이지 레이팅 탭의 다음 시즌 모드(D133). 지금 화면과 같은 부품에 서버의 다음 시즌 값(`/next-season-rating`)을 넣는다.
 * 지금 시즌 레이팅(`/skills/me`)은 요청하지 않는다. 아직 다음 시즌 기준이 없는 탭은 `준비 중` 안내다.
 */
export function SeasonRatingView({
  userId,
  tab: tabProp,
  onTabChange,
}: {
  userId: number;
  tab?: RatingTabKey;
  onTabChange?: (tab: RatingTabKey) => void;
}) {
  const t = useTranslations();
  const [localTab, setLocalTab] = useState<RatingTabKey>("list");
  const tab = tabProp ?? localTab;
  const { data, isPending, isError, error, refetch, isFetching } = useSeasonRating(userId, true);
  const fade = useSkeletonFade(isPending);

  if (isPending) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton label={t("NextSeason.loading")} className="h-[7.5rem]" />
        <Skeleton label={t("Rating.listLoading")} className="h-72" />
      </div>
    );
  }
  if (isError) {
    return (
      <ErrorRetry onRetry={() => void refetch()} retrying={isFetching}>
        {error instanceof ApiError ? error.message : t("NextSeason.loadFailed")}
      </ErrorRetry>
    );
  }
  return (
    <div className={`flex flex-col gap-3 ${fade}`}>
      <SeasonRatingSummary data={data} />
      <RatingTabs value={tab} onChange={(next) => (onTabChange ? onTabChange(next) : setLocalTab(next))} />
      <div role="tabpanel" id={RATING_PANEL_ID} aria-labelledby={ratingTabId(tab)} className="flex flex-col gap-3">
        {tab === "list" ? <Lists data={data} /> : tab === "candidates" ? <SeasonCandidates userId={userId} /> : <SeasonPending />}
      </div>
      <ScrollTopButton />
    </div>
  );
}

function Lists({ data }: { data: NextSeasonRatingResponse }) {
  const t = useTranslations();
  return (
    <>
      {/* 저장 줄과 도구 칩 둘(목표 추산, 예상 값)은 지금 시즌 값이라 숨기고 이유를 한 줄로 알린다. 카드 이미지는 다음 시즌 값으로 그린다 */}
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 break-keep px-1 text-xs text-fg-sub">{t("Season.toolsPending")}</p>
        <SeasonCardButton data={data} />
      </div>
      {data.next.chartCount === 0 ? (
        <p className="text-sm text-fg-sub">
          {t("Rating.noRatedRecords")}{" "}
          <Link href="/table" className="underline">
            {t("Home.tableTitle")}
          </Link>
          {t("Rating.enterRecordsAt")}
        </p>
      ) : null}
      {data.groups.map((group) => (
        <SeasonGroup key={group.key} group={group} chartCount={data.next.limit} />
      ))}
      <p className="text-xs text-fg-dim">{t("Rating.excludeNote")}</p>
    </>
  );
}

function SeasonGroup({ group, chartCount }: { group: NextSeasonGroup; chartCount: number }) {
  const t = useTranslations();
  const { emptyKey, term } = GROUPS[group.key];
  const title = t(SEASON_GROUP_TITLES[group.key]);
  return (
    <RatingGroup
      title={title}
      help={term ? <TermHelp term={term} label={title} count={group.limit} /> : null}
      entries={group.items}
      limit={group.limit}
      score={group.score}
      emptyText={t(emptyKey)}
      chartCount={chartCount}
    />
  );
}
