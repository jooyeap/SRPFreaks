"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Skeleton } from "@/components/Skeleton";
import { useSkeletonFade } from "@/lib/use-skeleton-fade";
import { RatingEntryCard } from "@/components/rating/RatingEntryCard";
import { RatingSummary } from "@/components/rating/RatingSummary";
import { SkillSnapshotPanel } from "@/components/rating/SkillSnapshotPanel";
import { ScrollTopButton } from "@/components/ScrollTopButton";
import { TermHelp } from "@/components/TermHelp";
import { RatingInsights } from "@/components/rating/RatingInsights";
import { RatingToolChips } from "@/components/rating/RatingToolChips";
import { RatingCandidates } from "@/components/rating/RatingCandidates";
import { PlayResultLog } from "@/components/play-result/PlayResultLog";
import { RATING_PANEL_ID, RatingTabs, ratingTabId } from "@/components/rating/RatingTabs";
import { ApiError } from "@/lib/api";
import type { SkillEntryResponse, SkillResponse } from "@/lib/api-types";
import { formatScore } from "@/lib/format";
import type { RatingTabKey } from "@/lib/my-page";
import { fetchMySkill, skillKeys } from "@/lib/rating";
import { ErrorRetry } from "@/components/ErrorRetry";
import { useTranslations } from "next-intl";

function Group({
  title,
  entries,
  limit,
  score,
  emptyText,
  onDeleteEntry,
}: {
  title: string;
  entries: SkillEntryResponse[];
  limit: number;
  /** 이 구역 채보의 점수 합계 (서버가 계산한 singleScore/otherScore) */
  score: number;
  emptyText: string;
  onDeleteEntry?: (entry: SkillEntryResponse) => void;
}) {
  const t = useTranslations();
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-num text-[17px] font-bold text-fg">
          {title}{" "}
          <TermHelp term={title === t("Chart.patternSingle") ? "single" : "other"} label={title} />{" "}
          <span className="font-num text-sm font-normal text-fg-sub">
            {entries.length}/{limit}
          </span>
        </h2>
        {/* 구역 합산: 위 요약 카드의 단일/복합·이중·삼중 소계와 같은 값이다 */}
        <p className="shrink-0 text-xs text-fg-dim">
          {t.rich("Rating.sectionSum", { n: (c) => <span className="font-num text-sm font-semibold text-fg">{c}</span>, score: formatScore(score) })}
        </p>
      </div>
      {entries.length === 0 ? (
        <p className="text-sm text-fg-sub">{emptyText}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {entries.map((entry) => (
            <RatingEntryCard key={entry.songDifficultyId} entry={entry} onDelete={onDeleteEntry} />
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * 단일 / 복합·이중·삼중 목록과 안내(목록이 모두 비었을 때의 안내 + 제외 안내). 내 화면의 `레이팅` 탭과 유저 상세(RatingBody)가 함께 쓴다.
 * emptyHint: 목록이 모두 비었을 때의 안내. 내 화면은 서열표 링크, 남의 화면은 단순 문구를 넘긴다.
 */
function RatingLists({
  skill,
  emptyHint,
  onDeleteEntry,
}: {
  skill: SkillResponse;
  emptyHint: ReactNode;
  onDeleteEntry?: (entry: SkillEntryResponse) => void;
}) {
  const t = useTranslations();
  const empty = skill.single.length === 0 && skill.other.length === 0;
  return (
    <>
      {empty ? <p className="text-sm text-fg-sub">{emptyHint}</p> : null}
      <Group
        title={t("Chart.patternSingle")}
        entries={skill.single}
        limit={skill.singleLimit}
        score={skill.singleScore}
        emptyText={t("Rating.emptySingle")}
        onDeleteEntry={onDeleteEntry}
      />
      <Group
        title={t("Rating.groupOther")}
        entries={skill.other}
        limit={skill.otherLimit}
        score={skill.otherScore}
        emptyText={t("Rating.emptyOther")}
        onDeleteEntry={onDeleteEntry}
      />
      <p className="text-xs text-fg-dim">{t("Rating.excludeNote")}</p>
    </>
  );
}

/**
 * 레이팅 본문(요약 카드 + 단일 / 복합·이중·삼중 목록 + 안내). 유저 상세(읽기 전용)가 쓴다. 내 화면은 RatingView가 탭으로 나눠 그린다.
 * 합계와 목록은 모두 서버가 계산한 값을 그대로 보여 준다 (화면에서 다시 계산하지 않는다).
 */
export function RatingBody({
  skill,
  emptyHint,
  onDeleteEntry,
  afterSummary,
  footer,
}: {
  skill: SkillResponse;
  emptyHint: ReactNode;
  /** 요약 카드 바로 아래에 끼워 넣을 것 */
  afterSummary?: ReactNode;
  /** 목록과 안내 문구 맨 아래에 끼워 넣을 것 */
  footer?: ReactNode;
  /** 있으면 카드마다 `삭제` 버튼이 생긴다(유저 상세에서 관리자만, D29) */
  onDeleteEntry?: (entry: SkillEntryResponse) => void;
}) {
  return (
    <>
      <RatingSummary skill={skill} />
      {afterSummary}
      <RatingLists skill={skill} emptyHint={emptyHint} onDeleteEntry={onDeleteEntry} />
      {footer}
    </>
  );
}

/**
 * 마이페이지의 레이팅 탭 본문(제목과 탭은 MyPageView가 그린다). 로그인한 사용자만 이 컴포넌트를 그린다. 서버는 항상 토큰의 사용자 본인 목록만 돌려준다.
 */
export function RatingView({
  userId,
  tab: tabProp,
  onTabChange,
}: {
  userId: number;
  /** 고른 탭. 마이페이지가 주소(`?sub=`)에서 읽어 넘긴다. 주지 않으면 이 화면이 스스로 갖는다(처음은 `레이팅`) */
  tab?: RatingTabKey;
  onTabChange?: (tab: RatingTabKey) => void;
}) {
  const t = useTranslations();
  // 주소를 바꾸는 일은 페이지가 맡는다. 이 화면만 따로 그릴 때(테스트 등)는 아래 상태를 쓴다.
  // Hook이라 early return 앞에 둔다.
  const [localTab, setLocalTab] = useState<RatingTabKey>("list");
  const tab = tabProp ?? localTab;
  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: skillKeys.me(userId),
    queryFn: ({ signal }) => fetchMySkill(signal),
  });

  const fade = useSkeletonFade(isPending);

  if (isPending) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton label={t("Common.loading")} className="h-[7.5rem]" />
        <Skeleton label={t("Rating.listLoading")} className="h-72" />
      </div>
    );
  }
  if (isError) {
    return (
      <ErrorRetry onRetry={() => void refetch()} retrying={isFetching}>
        {error instanceof ApiError ? error.message : t("Home.ratingLoadFailed")}
      </ErrorRetry>
    );
  }

  // 탭을 요약 카드 바로 아래에 둔다(D112 개정, 2026-12-24).
  // 전에는 상태 줄·도구 칩이 탭 위에 있어서, 360px에서 탭을 눌러도 바뀐 내용이 화면 밖에 있었다.
  // 상태 줄·도구 칩은 `레이팅` 탭 내용의 맨 위에 있고 다른 탭에서는 그리지 않는다.
  // 그래서 다른 탭에 다녀오면 펼친 도구와 목표 점수 입력값은 처음 상태로 돌아간다.
  //
  // gap-3: 요약·탭·탭 내용 사이 간격(첫 화면에 목록이 더 올라오게, 2026-11-13).
  // 내 레이팅 화면 전용이다.
  return (
    <div className={`flex flex-col gap-3 ${fade}`}>
      <RatingSummary skill={data} />
      <RatingTabs value={tab} onChange={(next) => (onTabChange ? onTabChange(next) : setLocalTab(next))} />
      <div role="tabpanel" id={RATING_PANEL_ID} aria-labelledby={ratingTabId(tab)} className="flex flex-col gap-3">
        {tab === "list" ? (
          <>
            <RatingInsights userId={userId} />
            <RatingToolChips userId={userId} skill={data} />
            <RatingLists
              skill={data}
              emptyHint={
                <>
                  {t("Rating.noRatedRecords")}{" "}
                  <Link href="/table" className="underline">
                    {t("Home.tableTitle")}
                  </Link>
                  {t("Rating.enterRecordsAt")}
                </>
              }
            />
          </>
        ) : tab === "candidates" ? (
          <RatingCandidates userId={userId} />
        ) : tab === "history" ? (
          <SkillSnapshotPanel userId={userId} current={data.totalScore} />
        ) : (
          <PlayResultLog userId={userId} />
        )}
      </div>
      <ScrollTopButton />
    </div>
  );
}
