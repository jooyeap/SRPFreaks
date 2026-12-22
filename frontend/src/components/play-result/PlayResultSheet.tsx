"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { PlayResultShare } from "@/components/play-result/PlayResultShare";
import { SongJacket } from "@/components/SongJacket";
import { TierChip } from "@/components/rating/TierChip";
import { ChartBadge } from "@/components/table/Badges";
import { StageRatePill } from "@/components/table/StageRatePill";
import { patternLabel } from "@/lib/chart-labels";
import { formatScore, formatTier } from "@/lib/format";
import { useJackets } from "@/lib/jackets";
import { playDayKey } from "@/lib/play-day";
import {
  elapsedMinutes,
  formatSigned,
  formatTotalScore,
  hasUpdates,
  settlementDayKey,
  tierWentUp,
  type PlayRow,
  type PlaySettlement,
} from "@/lib/play-result";
import { tierProgress } from "@/lib/rating";
import { achievementStage } from "@/lib/stage";
import { useHistoryClose } from "@/lib/use-history-close";
import { ownEvent } from "@/lib/use-exit-presence";

/**
 * 플레이 결산 시트(D129). 끝난 플레이 한 건(PlaySettlement)을 그리기만 한다. 값은 모두 lib/play-result.ts가 서버 값에서 만든 것이다.
 * 결산 직후와 기록 목록의 `카드 보기`가 같은 시트를 쓴다.
 * 숫자 드럼·게이지 연출·빛 효과는 없다(D119의 `.rs-score`와 달리 큰 숫자는 단순 표시). 닫는 모션도 없다.
 * <dialog>(showModal)를 쓴다: 포커스 가두기·Esc 닫기를 브라우저가 처리한다(ConfirmDialog와 같은 방식).
 * 단위는 `%`다(`%p`를 쓰지 않는다).
 */
export function PlayResultSheet({ settlement, saved = true, onClose }: { settlement: PlaySettlement; saved?: boolean; onClose: () => void }) {
  const t = useTranslations("PlayResult");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [sharing, setSharing] = useState(false);
  useHistoryClose(true, onClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    // 일부 환경(테스트용 가짜 브라우저)에는 showModal이 없어서 open 속성으로 대신한다
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    closeRef.current?.focus();
  }, []);

  const day = settlementDayKey(settlement);
  const isToday = day === playDayKey(new Date());
  const updated = hasUpdates(settlement);

  return (
    <dialog
      ref={dialogRef}
      aria-label={t("sheetAria")}
      onClose={ownEvent(onClose)}
      onClick={(event) => {
        // 창 바깥(::backdrop) 클릭은 dialog 자신이 target이 된다
        if (event.target === dialogRef.current) {
          onClose();
        }
      }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 mx-auto max-h-[92dvh] w-full max-w-[34rem] overflow-y-auto rounded-t-2xl border border-line bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-fg backdrop:bg-black/60"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-base font-bold text-fg">{isToday ? t("sheetTitleToday") : t("sheetTitle")}</h2>
        {updated ? (
          <p className="font-num text-xs text-fg-sub">
            {t("sheetMeta", { date: day, minutes: elapsedMinutes(settlement.startedAt, settlement.endedAt), count: settlement.improvedCount })}
          </p>
        ) : null}
      </div>

      {updated ? <Summary settlement={settlement} /> : <p className="py-8 text-center text-sm text-fg-sub">{t("noUpdates")}</p>}

      {updated ? (
        <ul aria-label={t("rowsAria")} className="mt-3 flex flex-col">
          {settlement.rows.map((row) => (
            <RowView key={row.chartId} row={row} />
          ))}
        </ul>
      ) : null}

      {/* 공유 시트(D130)는 갱신이 있을 때만 연다. 이미지는 이 기기의 브라우저에서만 만들어진다 */}
      {updated ? (
        <button type="button" onClick={() => setSharing(true)} className="mt-4 h-11 w-full rounded-xl border border-fg text-sm font-bold text-fg">
          {t("share")}
        </button>
      ) : null}
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        className="mt-2 h-11 w-full rounded-xl border border-ctl text-sm font-bold text-fg"
      >
        {t("close")}
      </button>
      {updated ? <p className="mt-2 text-center text-xs text-fg-dim">{saved ? t("footnote") : t("footnoteUnsaved")}</p> : null}
      {sharing ? <PlayResultShare settlement={settlement} onClose={() => setSharing(false)} /> : null}
    </dialog>
  );
}

/** 합계 변화, 시작 → 종료 총점, 다음 티어까지, 새로 들어온 곡 수. */
function Summary({ settlement }: { settlement: PlaySettlement }) {
  const t = useTranslations("PlayResult");
  const tr = useTranslations();
  const progress = tierProgress(settlement.endTotal, settlement.endTier);
  const { delta } = settlement;
  return (
    <section data-tier={settlement.endTier.key} className="mt-3 flex flex-col gap-2">
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        {/* 큰 숫자는 단순 표시다(빛·글로우 없음). 부호와 ▲/▼ 글자로 증감을 전한다 */}
        <p className="font-num text-4xl font-bold leading-none text-done-text" data-testid="play-delta">
          {delta === 0 ? "± 0.00" : `${delta > 0 ? "▲" : "▼"} ${formatSigned(delta)}`}
        </p>
        <p className="font-num text-sm text-fg-sub" data-testid="play-totals">
          {formatTotalScore(settlement.startTotal)} → {formatTotalScore(settlement.endTotal)}
        </p>
      </div>

      {progress ? (
        <div
          role="progressbar"
          aria-label={tr("Rating.untilAria", { name: progress.nextDisplayName })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress.ratio * 100)}
          className="h-2 overflow-hidden rounded-full bg-table-head"
        >
          <div className="tier-bar h-full rounded-full" style={{ width: `${progress.ratio * 100}%` }} />
        </div>
      ) : null}
      <p className="text-sm text-fg-sub">
        {progress
          ? tr.rich("Rating.untilText", {
              n: (c) => <span className="font-num font-semibold text-fg">{c}</span>,
              name: progress.nextDisplayName,
              score: formatScore(progress.remaining),
            })
          : tr("Rating.topTier")}
        {" · "}
        {t("entered", { n: settlement.enteredCount })}
      </p>
      {tierWentUp(settlement) ? (
        <p className="flex items-center gap-2 text-sm font-semibold text-fg">
          <TierChip tier={settlement.startTier} />
          <span aria-hidden="true">→</span>
          <TierChip tier={settlement.endTier} />
          <span>{t("tierUp", { from: settlement.startTier.displayName, to: settlement.endTier.displayName })}</span>
        </p>
      ) : null}
    </section>
  );
}

/** 곡별 줄: 재킷 · 곡명 · 상위 진입 · 파트·난이도 · 서열표 정보 · 달성률 변화 · 레이팅 증감. */
function RowView({ row }: { row: PlayRow }) {
  const t = useTranslations("PlayResult");
  const tr = useTranslations();
  const jackets = useJackets();
  const startStage = row.startRate === null ? null : achievementStage(row.startRate, row.startFullCombo);
  const endStage = achievementStage(row.endRate, row.endFullCombo);

  const base = row.pattern
    ? t("chartBasePattern", { tier: formatTier(row.tier, tr), pattern: patternLabel(row.pattern, tr) })
    : t("chartBase", { tier: formatTier(row.tier, tr) });

  return (
    <li data-status={row.status} className="flex gap-3 border-t border-line py-3 first:border-t-0">
      {jackets.visible ? <SongJacket url={jackets.urlOf(row.songId)} title={row.title} className="size-10 rounded-lg" /> : null}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-fg">
              <span className="min-w-0 break-words">{row.title}</span>
              {row.entered ? (
                <span className="shrink-0 rounded-full border border-done px-1.5 text-[11px] font-semibold leading-4 text-done-text">
                  {t("badgeEntered")}
                </span>
              ) : null}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-1.5">
              <ChartBadge part={row.part} difficulty={row.difficulty} level={row.level} />
              <span className="rounded-lg border border-line px-1.5 text-[11px] leading-[18px] text-fg-sub">{base}</span>
            </p>
          </div>
          <div className="shrink-0 text-right">
            {row.ratingDelta === null ? (
              <p className="font-num text-sm font-semibold text-fg-sub">{t("ratingExcluded")}</p>
            ) : (
              <>
                <p className={`font-num text-base font-semibold ${row.ratingDelta > 0 ? "text-done-text" : "text-fg-sub"}`}>{formatSigned(row.ratingDelta)}</p>
                <p className="text-[11px] text-fg-dim">{t("ratingLabel")}</p>
              </>
            )}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {row.startRate === null ? (
            <span className="rounded-lg border border-line px-1.5 text-[11px] font-semibold leading-[18px] text-fg-sub">{t("firstRecord")}</span>
          ) : (
            <StageRatePill stage={startStage} rate={row.startRate} />
          )}
          <span aria-hidden="true" className="text-fg-dim">
            →
          </span>
          <StageRatePill stage={endStage} rate={row.endRate} />
          <span className="font-num text-xs font-semibold text-fg-sub">
            {row.status === "unchanged"
              ? t("noChange")
              : row.rateDelta === null
                ? null
                : row.rateDelta > 0
                  ? <span className="text-done-text">▲ {formatSigned(row.rateDelta)}%</span>
                  : t("stageUp")}
          </span>
        </div>
      </div>
    </li>
  );
}
