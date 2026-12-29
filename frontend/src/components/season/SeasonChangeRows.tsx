import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { PlayerTierResponse } from "@/lib/api-types";
import { chartTierAttrs } from "@/lib/chart-tier";
import { formatScore } from "@/lib/format";
import { SEASON_GROUP_TITLES } from "@/lib/next-season";
import { formatSigned } from "@/lib/play-result";
import { seasonDiff, type SeasonListChange, type SeasonSaveChange } from "@/lib/season-change";

const ROW = "flex min-h-12 items-center justify-between gap-3 border-b border-row-line last:border-b-0";
/** 가져오기 결과에 보일 곡 수. 나머지는 `외 n곡`으로 접는다 */
const MAX_ROWS = 5;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={ROW}>
      <dt className="shrink-0 text-sm text-fg-sub">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}

function NewMark() {
  return <span className="rounded bg-chip-on-bg px-1.5 py-0.5 font-num text-[11px] font-bold text-chip-on-fg">NEW</span>;
}

/** `228.00 → 245.00 +17.00`. 색은 다음 시즌 기준(÷ 50)이고, 오르내림은 부호 글자가 전한다. */
function ScoreChange({ before, after, chartCount }: { before: number | null; after: number; chartCount: number }) {
  const diff = before === null ? 0 : seasonDiff(before, after);
  return (
    <span className="inline-flex flex-wrap items-baseline justify-end gap-x-1.5 whitespace-nowrap font-num font-bold tabular-nums">
      {before !== null && diff !== 0 ? (
        <span className="text-[13px] font-medium text-fg-dim">
          {formatScore(before)} <span aria-hidden="true">→</span>
        </span>
      ) : null}
      <span {...chartTierAttrs(after, chartCount)} className="tier-score text-[17px]">
        {formatScore(after)}
      </span>
      {diff !== 0 ? <span className={`text-xs ${diff > 0 ? "text-done-text" : "text-danger"}`}>{formatSigned(diff)}</span> : null}
    </span>
  );
}

/** 총점 줄. 저장하기 전 값을 모르면 지금 총점만 보인다. */
function TotalRow({ before, after, tier }: { before: number | null; after: number; tier: PlayerTierResponse | null }) {
  const t = useTranslations();
  const diff = before === null ? null : seasonDiff(before, after);
  const total = (
    <span data-tier={tier?.key} className={`${tier ? "tier-score" : "text-fg"} font-bold`}>
      {formatScore(after)}
    </span>
  );
  return (
    <Row label={t("Record.ratingTotal")}>
      <span className="flex flex-col items-end gap-0.5 font-num">
        {diff === null ? null : diff === 0 ? (
          <span className="text-base font-bold text-fg">{t("Record.noChange")}</span>
        ) : (
          <b className={`text-lg leading-tight ${diff > 0 ? "text-done-text" : "text-danger"}`}>
            <span aria-hidden="true">{diff > 0 ? "▲ " : "▼ "}</span>
            {formatSigned(diff)}
          </b>
        )}
        <span className={diff === null ? "text-lg" : "text-xs text-fg-dim"}>
          {diff === null || before === null ? null : (
            <>
              {formatScore(before)} <span aria-hidden="true">→</span>{" "}
            </>
          )}
          {total}
        </span>
      </span>
    </Row>
  );
}

/** 저장 결과 카드의 다음 시즌 모드(D133): 곡 점수, 총점, 목록 안 자리의 앞뒤. */
export function SeasonSaveResult({ change, tier }: { change: SeasonSaveChange | null; /** 채보의 기준 난이도. 미정이면 null */ tier: number | null }) {
  const t = useTranslations();
  if (!change) {
    return <p className="break-keep text-xs text-fg-sub">{t("Season.changeFailed")}</p>;
  }
  const { before, after } = change;
  const chart = after.chart;
  const entered = before !== null && chart !== null && chart.inList && before.chart?.inList !== true;
  return (
    <>
      <p className="text-xs text-fg-sub">{t("Season.changeBasis")}</p>
      <dl className="-mt-1.5 flex flex-col">
        {chart ? (
          <Row label={t("Record.songScore")}>
            <ScoreChange before={before?.chart?.score ?? null} after={chart.score} chartCount={after.chartCount} />
          </Row>
        ) : null}
        <TotalRow before={before?.total ?? null} after={after.total} tier={after.tier} />
        {chart ? (
          <Row label={t("Record.ratingList")}>
            <span className="inline-flex flex-wrap items-center justify-end gap-x-2 text-[13px] font-bold text-fg">
              {entered ? <NewMark /> : null}
              {t(chart.inList ? "Season.rankInList" : "Season.outOfList", { group: t(SEASON_GROUP_TITLES[chart.group]), rank: chart.rank })}
            </span>
          </Row>
        ) : null}
      </dl>
      {chart === null ? (
        <p className="break-keep text-xs text-fg-dim">{t(tier === null ? "Record.tierUndecidedNote" : "Record.excludedNote")}</p>
      ) : chart.gapToEntry !== null ? (
        <p className="font-num text-xs text-fg-dim">{t("Record.pointsToList", { points: formatScore(chart.gapToEntry) })}</p>
      ) : null}
    </>
  );
}

/** 가져오기 결과의 다음 시즌 모드(D133): 총점의 앞뒤와 목록에서 바뀐 곡. */
export function SeasonImportResult({ change }: { change: SeasonListChange | null }) {
  const t = useTranslations();
  const title = t("Season.changeTitle");
  return (
    <section aria-label={title} className="flex flex-col gap-1.5 rounded-xl border border-line p-3">
      <h3 className="text-sm font-bold text-fg">{title}</h3>
      {change ? (
        <>
          <p className="text-xs text-fg-sub">{t("Season.changeBasis")}</p>
          <dl className="flex flex-col">
            <TotalRow before={change.totalBefore} after={change.totalAfter} tier={change.tier} />
          </dl>
          {change.rows.length > 0 ? (
            <ul aria-label={t("Season.changedSongs")} className="flex flex-col border-t border-row-line">
              {change.rows.slice(0, MAX_ROWS).map((row) => (
                <li key={row.item.songDifficultyId} className={ROW}>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] text-fg">{row.item.title}</span>
                    <span className="block text-[11px] text-fg-dim">
                      {t("Season.rankInList", { group: t(SEASON_GROUP_TITLES[row.group]), rank: row.item.rank })}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {row.before === null ? <NewMark /> : null}
                    <ScoreChange before={row.before} after={row.item.score} chartCount={change.chartCount} />
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {change.rows.length > MAX_ROWS ? <p className="text-xs text-fg-dim">{t("Season.moreSongs", { count: change.rows.length - MAX_ROWS })}</p> : null}
        </>
      ) : (
        <p className="break-keep text-xs text-fg-sub">{t("Season.changeFailed")}</p>
      )}
    </section>
  );
}
