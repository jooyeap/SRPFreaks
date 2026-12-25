"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { AverageLevelHelp } from "@/components/HelpTip";
import { Pager } from "@/components/Pager";
import { PeerReason } from "@/components/setlist/PeerReason";
import { RecommendRangeForm } from "@/components/setlist/RecommendRangeForm";
import { SetlistLine } from "@/components/setlist/SetlistLine";
import { SetlistSegment } from "@/components/setlist/SetlistSegment";
import { useToast } from "@/components/Toast";
import { ApiError } from "@/lib/api";
import type { RecommendationItem } from "@/lib/api-types";
import { formatTier } from "@/lib/format";
import { addToSetlist, fetchRecommendations, formatGoalRange, SETLIST_LIMIT, setlistKeys } from "@/lib/setlist";
import { ErrorRetry } from "@/components/ErrorRetry";
import { useTranslations } from "next-intl";

/**
 * 내 실력대 추천 (D37): 내 레이팅 목록의 평균 난이도를 기준으로 오늘 도전해 볼 채보를 `SS 목표 | S 목표`로 나눠 보여 준다(한 번에 한쪽, 2026-12-25).
 * - SS 목표: 평균보다 쉬운 쪽(ssMin~ssMax)에서 기록이 없거나 SS 미만인 채보
 * - S 목표: 평균 근처에서 위쪽(sMin~sMax)에서 기록이 없거나 S 미만인 채보
 * 상태별 화면: READY 두 목표 전환 / STARTER 기록이 없는 신규는 입문 난이도 이하의 S 목표만 / INSUFFICIENT 단일·그 외 데이터가 적다는 안내만.
 * 줄마다 `담기`를 누른다(한꺼번에 담는 버튼은 없다). 담으면 서버가 그 채보를 추천에서 빼므로 목록이 새로 채워진다.
 * 줄마다 근거(D89): 같은 티어대 공개 유저가 레이팅에 반영한 곡은 묶음 맨 앞에 `비슷한 실력대 N명이 레이팅에 반영`으로 보이고(반영 인원 순),
 * 기준 인원 미만이라 근거가 없는 곡은 그 아래 `내 평균 난이도 근처`로 이어진다. 순서·근거는 모두 서버가 정해 주고 화면은 나눠 그리기만 한다.
 * 범위 숫자와 개수는 서버 값이라 화면에 하드코딩하지 않는다. 전환 칸의 숫자는 그 목표로 추천하는 기준 난이도 범위다. `범위 조정`으로 사용자가 SS·S 범위를 직접 정할 수 있다(저장하면 내 설정, 기본값으로 되돌릴 수 있다).
 */
export function SetlistRecommend({ userId, addedIds, full, className = "" }: { userId: number; addedIds: ReadonlySet<number>; full: boolean; className?: string }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const toast = useToast();
  // SS 목표와 S 목표는 각자 자기 쪽을 넘긴다(한쪽을 넘겨도 다른 쪽 목록은 그대로)
  const [ssPage, setSsPage] = useState(0);
  const [sPage, setSPage] = useState(0);
  const [adjusting, setAdjusting] = useState(false);
  const [goal, setGoal] = useState<"ss" | "s">("ss");

  const result = useQuery({
    queryKey: setlistKeys.recommend(userId, ssPage, sPage),
    queryFn: ({ signal }) => fetchRecommendations(ssPage, sPage, signal),
    placeholderData: keepPreviousData, // 쪽을 넘기는 동안 이전 목록을 유지해 화면이 깜빡이지 않는다
  });

  const add = useMutation({
    mutationFn: (item: RecommendationItem) => addToSetlist(item.songDifficultyId),
    onSuccess: async () => {
      toast(t("Setlist.added"));
      await queryClient.invalidateQueries({ queryKey: setlistKeys.all });
    },
    onError: (error) => toast(error instanceof ApiError ? error.message : t("Common.actionFailed"), { kind: "error" }),
  });

  const data = result.data;
  const ready = data?.status === "READY";
  const starter = data?.status === "STARTER";
  // 신규(STARTER)는 S 목표만 있다
  const shown = starter ? "s" : goal;
  const goalLabel = (title: string, min: number, max: number) => (
    <>
      {title} {data?.baseTier != null ? <span className="font-num">{formatGoalRange(data.baseTier, min, max)}</span> : null}
    </>
  );

  return (
    <section aria-label={t("Setlist.recommendAria")} className={`rounded-2xl border border-line bg-card ${className}`}>
      <div className="flex min-h-12 flex-wrap items-center gap-x-2 border-b border-row-line pl-3.5 pr-1.5">
        <h2 className="flex min-h-11 items-center text-[15px] font-bold text-fg">{t("Setlist.recommendAria")}</h2>
        {ready ? (
          <>
            <p className="text-xs text-fg-sub">
              {t.rich("Setlist.averageShort", { n: (c) => <span className="font-num">{c}</span>, tier: formatTier(data.baseTier, t) })}
              <AverageLevelHelp />
            </p>
            <button type="button" aria-expanded={adjusting} onClick={() => setAdjusting((open) => !open)} className="ml-auto min-h-11 px-2 text-xs text-fg-sub hover:text-fg">
              {t("Setlist.adjustRange")} <span aria-hidden="true">{adjusting ? "\u25B4" : "\u25BE"}</span>
            </button>
          </>
        ) : null}
      </div>

      {result.isPending ? (
        <p className="p-3.5 text-sm text-fg-sub">{t("Setlist.recLoading")}</p>
      ) : result.isError ? (
        <ErrorRetry className="p-3.5" onRetry={() => void result.refetch()} retrying={result.isFetching}>
          {result.error instanceof ApiError ? result.error.message : t("Setlist.recFailed")}
        </ErrorRetry>
      ) : result.data.status === "UNAVAILABLE" ? (
        <p className="break-keep p-3.5 text-sm text-fg-sub">{t("Setlist.recNotYet")}</p>
      ) : result.data.status === "INSUFFICIENT" ? (
        <p className="break-keep p-3.5 text-sm text-fg-sub">
          {t("Setlist.insufficient", {
            ratedSingle: result.data.ratedSingle,
            requiredSingle: result.data.requiredSingle,
            ratedOther: result.data.ratedOther,
            requiredOther: result.data.requiredOther,
          })}
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-2 px-3 pb-2 pt-2.5">
            {starter ? (
              <p className="break-keep text-xs text-fg-sub">
                {t.rich("Setlist.starterNote", { n: (c) => <span className="font-num text-fg">{c}</span>, tier: formatTier(result.data.baseTier, t) })}
              </p>
            ) : (
              <>
                {adjusting ? <RecommendRangeForm current={result.data} onDone={() => setAdjusting(false)} /> : null}
                <SetlistSegment
                  label={t("Setlist.goalAria")}
                  value={goal}
                  onChange={setGoal}
                  items={[
                    { value: "ss", label: goalLabel(t("Setlist.ssBasis"), result.data.ssMin, result.data.ssMax) },
                    { value: "s", label: goalLabel(t("Setlist.sBasis"), result.data.sMin, result.data.sMax) },
                  ]}
                />
                {result.data.customRange && !adjusting ? <p className="text-xs text-fg-sub">{t("Setlist.customRange")}</p> : null}
              </>
            )}
            {full ? <p className="break-keep text-xs text-fg-sub">{t("Setlist.limitFull", { limit: SETLIST_LIMIT })}</p> : null}
          </div>
          <Group
            key={shown}
            title={shown === "ss" ? t("Setlist.ssBasis") : t("Setlist.sBasis")}
            items={shown === "ss" ? result.data.ssChallenge : result.data.sFill}
            page={shown === "ss" ? ssPage : sPage}
            totalPages={shown === "ss" ? result.data.ssTotalPages : result.data.sTotalPages}
            onPage={shown === "ss" ? setSsPage : setSPage}
            addedIds={addedIds}
            full={full}
            pendingId={add.isPending ? add.variables?.songDifficultyId : undefined}
            onAdd={(item) => add.mutate(item)}
          />
        </>
      )}
    </section>
  );
}

function Group({
  title,
  items,
  page,
  totalPages,
  onPage,
  addedIds,
  full,
  pendingId,
  onAdd,
}: {
  title: string;
  items: readonly RecommendationItem[];
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
  addedIds: ReadonlySet<number>;
  full: boolean;
  pendingId: number | undefined;
  onAdd: (item: RecommendationItem) => void;
}) {
  const t = useTranslations();
  // 서버가 근거 있는 줄을 앞에 두고 준다. 근거 있는 줄이 이 쪽에 하나라도 있을 때만 두 소제목으로 나눈다
  const hasPeer = items.some((item) => item.reason === "PEER_TIER");
  return (
    <>
      {items.length === 0 ? (
        <p className="px-3.5 pb-4 pt-1 text-sm text-fg-sub">{t("Setlist.recEmpty")}</p>
      ) : (
        <ul aria-label={t("Setlist.recGroupAria", { title })}>
          {items.map((item, index) => {
            const added = addedIds.has(item.songDifficultyId);
            const peer = item.reason === "PEER_TIER";
            // 소제목은 목록 항목이 아니라서 role="presentation"(세는 줄 수에 들지 않는다)
            const subHead = !hasPeer ? null : index === 0 && peer ? "peer" : !peer && items[index - 1]?.reason === "PEER_TIER" ? "near" : null;
            return (
              <Fragment key={item.songDifficultyId}>
                {subHead ? (
                  <li role="presentation" className="border-t border-row-line px-3.5 pb-0.5 pt-2 text-[11px] font-bold text-fg-sub first:border-t-0 first:pt-0">
                    {subHead === "peer" ? t("Setlist.peerGroupTitle") : t("Setlist.nearGroupTitle")}{" "}
                    <span className="font-normal text-fg-dim">· {subHead === "peer" ? t("Setlist.peerGroupNote") : t("Setlist.nearGroupNote")}</span>
                  </li>
                ) : null}
                <SetlistLine
                  chart={item}
                  // 곡명을 누르면 곡 상세(그 채보)로 간다. 담기 전에 곡 정보를 볼 수 있게(2026-10-27)
                  href={`/songs/${item.songId}?from=table&chart=${item.songDifficultyId}`}
                  showMine
                  foot={item.reason ? <PeerReason item={item} plain /> : undefined}
                  aside={
                    <button
                      type="button"
                      disabled={added || full || pendingId === item.songDifficultyId}
                      onClick={() => onAdd(item)}
                      aria-label={added ? t("Setlist.addedAria", { title: item.title }) : t("Setlist.addAria", { title: item.title })}
                      className={`motion-press flex min-h-11 min-w-[52px] shrink-0 items-center justify-center whitespace-nowrap rounded-[11px] px-2.5 text-[13px] font-bold ${
                        added ? "border border-ctl text-fg" : "bg-chip-on-bg text-chip-on-fg disabled:border disabled:border-ctl disabled:bg-transparent disabled:text-disabled"
                      }`}
                    >
                      {added ? t("Setlist.addedMark") : t("Setlist.addBtn")}
                    </button>
                  }
                />
              </Fragment>
            );
          })}
        </ul>
      )}
      {totalPages > 1 ? (
        <div className="border-t border-row-line py-3">
          <Pager page={page} totalPages={totalPages} onChange={onPage} />
        </div>
      ) : null}
    </>
  );
}
