"use client";

import { useEffect, useRef } from "react";
import { RateBox } from "@/components/record/RateBox";
import { ratePercent } from "@/components/record/RecordList";
import { StageProgress } from "@/components/song/MyRecordCard";
import { SeasonSaveResult } from "@/components/season/SeasonChangeRows";
import { StageBadge } from "@/components/table/StageBadge";
import { chartTierAttrs, previewScore } from "@/lib/chart-tier";
import { formatRate, formatScore, MINUS } from "@/lib/format";
import { notBestText, ratingChangeText, type RatingChange } from "@/lib/records";
import type { EntryGroup } from "@/lib/rating-preview";
import type { RatingSheetData } from "@/lib/rating-sheet";
import type { SeasonSaveChange } from "@/lib/season-change";
import { useSeasonMode } from "@/lib/season-mode";
import { achievementStage, isHigherStage } from "@/lib/stage";
import { useTranslations } from "next-intl";

/**
 * 저장 직후 결과. 폼이 저장 응답과 저장 전 값(수정일 때만)을 모아 만든다.
 * 단계·곡 점수·티어 색은 저장하지 않고 이 값들로 화면에서 계산한다(서버와 같은 식, lib/chart-tier.ts).
 */
export interface SaveOutcome {
  /** 수정 전 달성률/풀콤보. 새 기록 등록이면 null (이전 기록을 이 폼은 모른다) */
  before: { rate: number; fullCombo: boolean } | null;
  /**
   * 저장하기 전의 이 채보 최고 기록. 새 기록 등록에서 `이전 94.10%`와 `단계 상승`을 보이는 데 쓴다.
   * null이면 기록이 없던 채보(`첫 기록`)이고, 생략하면 모르는 것이라 아무것도 단정하지 않는다.
   */
  previousBest?: { rate: number; fullCombo: boolean } | null;
  after: { rate: number; fullCombo: boolean };
  /** 채보의 레이팅 상수 난이도. 없으면(미정) 곡 점수 줄을 그리지 않는다 */
  tier: number | null;
  ratingChange: RatingChange | null;
  /**
   * 이 채보가 들어가는 그룹(단일 15 / 그 외 25). 속성과 설정 개수로 프론트가 정한다. 판정할 수 없으면 null이라 기존 문구를 쓴다.
   * 서버가 그룹(ratingChange.group)·곡 점수 전후·남은 점수·최고 기록 아님을 주면 그 값이 이긴다(2단계). 서버 값이 없을 때(구버전 응답)만 이 값과 화면 계산을 쓴다.
   */
  entry?: EntryGroup | null;
  /** 레이팅 변화 결과 시트(D119)에 그릴 값. 시트를 띄울 조건이 아니거나 값을 만들 수 없으면 없다(결과 카드만 보인다) */
  ratingSheet?: RatingSheetData | null;
  /** 다음 시즌 모드(D133)의 저장 앞뒤 값. 모드가 꺼져 있거나 받지 못했으면 null */
  season?: SeasonSaveChange | null;
}

const ROW = "flex min-h-12 items-center justify-between gap-3 border-b border-row-line last:border-b-0";

/**
 * onNext: 세트리스트에서 입력 중일 때만 넘긴다. 있으면 `다음 곡 ›` 버튼이 보이고, 누르면 다음 곡 입력 창으로 바뀐다. 없으면 [닫기]만 보인다.
 */
export function SaveResultCard({
  outcome,
  titleId,
  onClose,
  onNext,
}: {
  outcome: SaveOutcome;
  /** 제목의 id. 기록 창이 이 제목을 창 이름으로 쓴다 */
  titleId?: string;
  onClose: () => void;
  onNext?: () => void;
}) {
  const t = useTranslations();
  const seasonOn = useSeasonMode();
  const { before, after, tier, ratingChange, entry } = outcome;
  // 서버가 레이팅 대상이 아닌 이유를 주면 그것이 이긴다. 없으면(구버전 응답) 기준 난이도 유무로 1단계처럼 판정한다.
  const reason = ratingChange?.notRatedReason ?? null;
  const excluded = reason === "EXCLUDED" || reason === "NOT_RATED"; // 속성 제외 등: 점수·목록 줄 대신 안내 한 줄
  const undecided = reason === "TIER_UNDECIDED" || (reason === null && tier === null); // 기준 난이도 미정: 같은 방식
  const notRated = undecided || excluded;
  const previous = before ?? outcome.previousBest ?? null;
  const first = before === null && outcome.previousBest === null;
  const beforeStage = previous ? achievementStage(previous.rate, previous.fullCombo) : null;
  const afterStage = achievementStage(after.rate, after.fullCombo);
  const stageUp = beforeStage && afterStage && isHigherStage(afterStage, beforeStage);

  // 곡 점수: 서버 값(scoreAfter)이 있으면 전/후 모두 서버 값(전이 null이면 처음 기록한 채보). 없으면 1단계의 화면 계산
  const serverScore = ratingChange?.scoreAfter !== undefined && ratingChange?.scoreAfter !== null;
  const afterScore = serverScore ? (ratingChange?.scoreAfter ?? null) : tier === null ? null : previewScore(tier, after.rate);
  const beforeScore = serverScore
    ? (ratingChange?.scoreBefore ?? null)
    : before && tier !== null
      ? previewScore(tier, before.rate)
      : null;
  const scoreDiff = afterScore !== null && beforeScore !== null ? Math.round((afterScore - beforeScore) * 100) / 100 : null;

  const total = ratingChange && ratingChange.inList ? ratingChange : null;
  const notice = ratingChangeText(ratingChange, t);
  const notBest = notBestText(ratingChange, after.rate, t); // 이전 최고 기록 이하라 레이팅 그대로 (서버 값이 있을 때만)
  // 서버가 그룹을 주면 진입 안내도 서버의 그룹·한도를 쓴다
  const entryGroup: EntryGroup | null =
    ratingChange?.group && ratingChange.groupLimit
      ? { group: ratingChange.group === "SINGLE" ? "single" : "other", limit: ratingChange.groupLimit }
      : (entry ?? null);
  const pointsToList = ratingChange && !ratingChange.inList ? (ratingChange.pointsToList ?? null) : null;
  const pointsText = pointsToList !== null && pointsToList > 0 ? t("Record.pointsToList", { points: formatScore(pointsToList) }) : null;

  // 저장 버튼이 사라져 초점이 갈 곳을 잃으므로 제목으로 옮긴다(결과 시트가 뜨면 시트가 다시 가져간다)
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => titleRef.current?.focus({ preventScroll: true }), []);

  return (
    <section aria-label={t("Record.resultAria")} role="group" className="flex flex-col gap-[11px]">
      <h2 ref={titleRef} id={titleId} tabIndex={-1} className="flex items-center gap-1.5 text-[15px] font-bold text-done-text outline-none">
        <span aria-hidden="true">✓</span>
        {t("Record.resultSaved")}
      </h2>
      <RateBox
        stage={afterStage}
        value={formatRate(after.rate)}
        right={
          previous ? (
            <>
              <span className="flex items-center gap-1">
                {t("Record.previous")} <b className="font-num text-fg">{ratePercent(previous.rate)}</b>
                {beforeStage && beforeStage !== afterStage ? <StageBadge stage={beforeStage} /> : null}
              </span>
              {stageUp ? <b className="mt-0.5 text-done-text">{t("Record.stageUp")}</b> : null}
            </>
          ) : first ? (
            t("Record.firstResult")
          ) : null
        }
        progress={<StageProgress rate={after.rate} />}
      />
      {seasonOn ? (
        <SeasonSaveResult change={outcome.season ?? null} tier={tier} />
      ) : (
        <>
          <dl className="flex flex-col">
            {afterScore !== null ? (
              <div className={ROW}>
                <dt className="text-sm text-fg-sub">{t("Record.songScore")}</dt>
                <dd className="flex items-baseline gap-1.5 font-num text-[17px] font-bold">
                  {beforeScore !== null ? (
                    <>
                      <span className="text-[13px] font-medium text-fg-dim">{formatScore(beforeScore)}</span>
                      <span aria-hidden="true" className="text-[13px] text-fg-dim">
                        →
                      </span>
                    </>
                  ) : null}
                  <span className="tier-score" {...chartTierAttrs(afterScore)}>
                    {formatScore(afterScore)}
                  </span>
                  {scoreDiff !== null && scoreDiff !== 0 ? (
                    <span className="motion-delta text-xs text-done-text">
                      {scoreDiff > 0 ? "+" : MINUS}
                      {formatScore(Math.abs(scoreDiff))}
                    </span>
                  ) : null}
                </dd>
              </div>
            ) : null}
            {total ? (
              <div className={ROW}>
                <dt className="text-sm text-fg-sub">{t("Record.ratingTotal")}</dt>
                <dd className="flex flex-col items-end gap-0.5 font-num">
                  {total.change === 0 ? (
                    <span className="text-base font-bold text-fg">{t("Record.noChange")}</span>
                  ) : (
                    <b className={`motion-delta text-lg leading-tight ${total.change > 0 ? "text-done-text" : "text-danger"}`}>
                      <span aria-hidden="true">{total.change > 0 ? "▲ " : "▼ "}</span>
                      <span>{`${total.change > 0 ? "+" : MINUS}${formatScore(Math.abs(total.change))}`}</span>
                    </b>
                  )}
                  <span className="text-xs text-fg-dim">
                    {formatScore(total.totalBefore)} <span aria-hidden="true">→</span>{" "}
                    <span className="tier-score font-bold" {...chartTierAttrs(total.totalAfter)}>
                      {formatScore(total.totalAfter)}
                    </span>
                  </span>
                </dd>
              </div>
            ) : null}
            {ratingChange && !notRated ? (
              <div className={ROW}>
                <dt className="text-sm text-fg-sub">{t("Record.ratingList")}</dt>
                <dd className="flex items-center gap-2 text-[13px] font-bold text-fg">
                  {ratingChange.entered ? (
                    <span className="rounded bg-chip-on-bg px-1.5 py-0.5 font-num text-[11px] text-chip-on-fg">NEW</span>
                  ) : null}
                  {ratingChange.entered
                    ? entryGroup
                      ? t(entryGroup.group === "single" ? "Record.enteredSingle" : "Record.enteredOther", { limit: entryGroup.limit })
                      : t("Record.entered")
                    : ratingChange.inList ? t("Record.inList") : t("Record.notInList")}
                </dd>
              </div>
            ) : null}
          </dl>
          {undecided ? (
            <p className="break-keep text-xs text-fg-dim">{t("Record.tierUndecidedNote")}</p>
          ) : excluded ? (
            <p className="break-keep text-xs text-fg-dim">{t("Record.excludedNote")}</p>
          ) : (
            <>
              {/* 최고 기록 아님 안내가 있으면 `레이팅은 그대로입니다.` 계열 문구를 대신한다 */}
              {notBest ? <p className="text-xs text-fg-dim">{notBest}</p> : notice && !ratingChange?.inList ? <p className="text-xs text-fg-dim">{notice}</p> : null}
              {pointsText ? <p className="font-num text-xs text-fg-dim">{pointsText}</p> : null}
            </>
          )}
        </>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={onClose} className="h-12 flex-1 rounded-xl border border-ctl text-[15px] font-semibold text-fg">
          {t("Common.close")}
        </button>
        {onNext ? (
          <button type="button" onClick={onNext} className="h-12 flex-1 rounded-xl bg-chip-on-bg text-[15px] font-extrabold text-chip-on-fg">
            {t("Record.nextSong")}
          </button>
        ) : null}
      </div>
    </section>
  );
}
