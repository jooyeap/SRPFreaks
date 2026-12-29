import { SONG_CARD, SONG_CARD_TITLE } from "@/components/song/card-style";
import { StageBadge } from "@/components/table/StageBadge";
import { EMPTY_MARK, formatPlayedDate, formatRate, formatScore, partLabel, difficultyLabel, formatLevel, toHundredths } from "@/lib/format";
import { useSeasonMode } from "@/lib/season-mode";
import { STAGE_THRESHOLDS, stageGap } from "@/lib/stage";
import type { MyRecord } from "@/lib/api-types";
import type { RecordResponse } from "@/lib/records";
import type { DifficultyType, InstrumentPart } from "@/lib/types";
import { useTranslations } from "next-intl";
import { ArrivalBefore, ArrivalChip } from "@/components/song/ArrivalMarks";
import { formatScoreDiff } from "@/components/NotificationBell";
import type { TierArrival } from "@/lib/tier-arrival";

/**
 * 내 기록: SRN+ 최고 기록 1줄 (D25: 옵션별 5줄은 쓰지 않는다). 기록이 없으면 `–`.
 * 달성률과 단계는 서버가 계산한 최고 기록(mine)을, 날짜는 달성률이 가장 높은 기록(best)의 날짜를 쓴다.
 *
 * 이 화면에서 가장 먼저 볼 값이라 상자를 단계 색으로 강조한다(2026-12-24, 시안 B-2).
 * 왼쪽 막대·옅은 배경·테두리는 모든 단계에 있고, 글자에는 빛을 넣지 않는다.
 * 숫자는 FC/EXC만 그라데이션 글자이고 나머지는 기본 글자색이다.
 */
export function MyRecordCard({
  mine,
  best,
  noRecordKnown = false,
  chart,
  emphasizeSrn,
  arrival = null,
  onRecord,
}: {
  mine: MyRecord | null;
  best: RecordResponse | null;
  /** 기록이 없다고 확인됐을 때만 true. 불러오는 중이거나 실패했으면 `미플레이`라고 단정하지 않고 `–`로 둔다 */
  noRecordKnown?: boolean;
  chart: { part: InstrumentPart; difficulty: DifficultyType; level: number } | null;
  /** 서열표에서 들어온 화면: SRN+ 줄을 강조하고 "서열표는 SRN+, Premium Free 기준"이라고 적는다 */
  emphasizeSrn: boolean;
  /** 서열표 변경 알림(D61)에서 왔을 때: 카드를 잠깐 강조하고 알림의 내 점수 전 → 후(차이)를 한 줄 보여 준다 */
  arrival?: TierArrival | null;
  onRecord: () => void;
}) {
  const t = useTranslations();
  const seasonOn = useSeasonMode(); // 알림이 가져온 점수는 지금 시즌 값이다(D133)
  const scoreChanged = !seasonOn && arrival !== null && arrival.beforeScore !== arrival.afterScore;
  const stage = mine?.stage ?? null;
  const fancy = stage === "FC" || stage === "EXC";
  const gap = mine && stage ? stageGap(mine.rate, stage) : null;
  return (
    <section
      aria-label={t("Song.myRecord")}
      className={`flex flex-col gap-3 ${SONG_CARD} ${scoreChanged ? "arrive-glow" : ""}`}
    >
      <h2 className={SONG_CARD_TITLE}>
        {t("Song.myRecord")}
        {chart ? (
          <span className="ml-2 text-sm font-normal text-fg-dim">
            {t("Chart.chartBasis", { chart: `${partLabel(chart.part)} ${difficultyLabel(chart.difficulty)} ${formatLevel(chart.level)}` })}
          </span>
        ) : null}
      </h2>

      <div
        data-stage={stage ?? undefined}
        data-testid="my-record-box"
        className={`relative overflow-hidden rounded-xl border ${
          stage ? "stage-box pb-2.5 pl-[18px] pr-3.5 pt-3" : `px-4 py-3 ${emphasizeSrn ? "border-ctl" : "border-line"}`
        }`}
      >
        {stage ? <span className="stage-bar absolute inset-y-0 left-0 w-1" aria-hidden="true" /> : null}
        <div className="flex items-center gap-2">
          {emphasizeSrn ? <span className="shrink-0 text-xs font-semibold text-fg">SRN+</span> : null}
          <span
            className={`font-num text-[28px] font-bold leading-[1.1] ${
              fancy ? "stage-grad-text" : mine ? "text-fg" : "text-fg-faint"
            }`}
          >
            {formatRate(mine?.rate)}
          </span>
          {stage ? <StageBadge stage={stage} size="lg" /> : null}
          <span className="ml-auto flex shrink-0 flex-col items-end whitespace-nowrap text-xs leading-[1.35] text-fg-dim">
            {gap ? (
              <span className="text-fg-sub">
                {t.rich("Song.toNextStage", {
                  stage: gap.to,
                  gap: (gap.remainingHundredths / 100).toFixed(2),
                  b: (chunks) => <b className="font-num text-fg">{chunks}</b>,
                })}
              </span>
            ) : null}
            {!mine && noRecordKnown ? (
              <span>{t("TodaySong.unplayed")}</span>
            ) : (
              <span className="font-num">{best ? formatPlayedDate(best.playedAt) : EMPTY_MARK}</span>
            )}
          </span>
        </div>
        {mine ? <StageProgress rate={mine.rate} /> : null}
      </div>

      {scoreChanged ? <ArrivalScore before={arrival.beforeScore} after={arrival.afterScore} /> : null}

      {emphasizeSrn ? <p className="break-phrase break-keep text-xs text-fg-dim">{t("Song.tableBasis")}</p> : null}

      <button
        type="button"
        onClick={onRecord}
        disabled={!chart}
        className="h-11 w-full rounded-xl bg-chip-on-bg text-sm font-extrabold text-chip-on-fg disabled:opacity-50"
      >
        {t("Song.addRecord")}
      </button>
    </section>
  );
}

/** 막대의 왼쪽 끝(70.00, 100배 정수). 63(B)부터 그리면 자주 보는 80~95 구간이 좁아져 70에서 시작한다 */
const BAR_FROM = 7000;
/** 막대의 오른쪽 끝 = EXC 문턱(100.00) */
const BAR_TO = STAGE_THRESHOLDS[0].hundredths;
/** 막대를 끊는 단계(A·S·S+·SS). 문턱 숫자는 STAGE_THRESHOLDS에서만 가져온다 */
const BAR_TICKS = STAGE_THRESHOLDS.filter((s) => s.hundredths > BAR_FROM && s.hundredths < BAR_TO).reverse();
const barPercent = (hundredths: number) => `${((hundredths - BAR_FROM) * 100) / (BAR_TO - BAR_FROM)}%`;

/**
 * 70~100 사이에서 내 달성률이 어디쯤인지 보여 주는 막대. 실제 비율 그대로다.
 * 70 미만이면 채울 곳이 없어 그리지 않고, 100.00이면 끊지 않은 가득 찬 막대만 둔다.
 * 남은 달성률이 글자로 있으므로 막대와 단계 글자는 장식이다(aria-hidden).
 *
 * `keepEmpty`: 기록 창 입력칸은 치는 동안 높이가 흔들리지 않게 빈칸·70 미만에도 빈 막대를 둔다.
 */
export function StageProgress({ rate, keepEmpty = false }: { rate: number | null; keepEmpty?: boolean }) {
  const hundredths = rate === null ? 0 : (toHundredths(rate) ?? 0);
  if (hundredths < BAR_FROM && !keepEmpty) {
    return null;
  }
  const max = hundredths >= BAR_TO;
  return (
    <div aria-hidden="true" data-testid="stage-progress" className={max ? "mb-0.5" : undefined}>
      <div className="stage-track relative mt-2.5 h-[5px] overflow-hidden rounded-full">
        <span data-testid="stage-progress-fill" className="stage-fill block h-full" style={{ width: barPercent(Math.min(Math.max(hundredths, BAR_FROM), BAR_TO)) }} />
        {max
          ? null
          : BAR_TICKS.map((tick) => (
              <span key={tick.stage} data-tick={tick.stage} className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-card" style={{ left: barPercent(tick.hundredths) }} />
            ))}
      </div>
      {max ? null : (
        <div className="relative mt-[3px] h-3.5 font-num text-[11px] leading-[14px]">
          {BAR_TICKS.map((tick) => (
            <span
              key={tick.stage}
              className={`absolute -translate-x-1/2 ${hundredths >= tick.hundredths ? "text-fg-sub" : "text-fg-dim"}`}
              style={{ left: barPercent(tick.hundredths) }}
            >
              {tick.stage}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * 알림에 있던 내 점수 전 → 후. 미정(기준 난이도 없음)이면 `미정`으로 쓰고 차이는 둘 다 있을 때만.
 * 오르내림은 색과 함께 `+`/`−` 글자로도 보인다(색만으로 전달하지 않는다).
 */
function ArrivalScore({ before, after }: { before: number | null; after: number | null }) {
  const t = useTranslations();
  const text = (v: number | null) => (v === null ? t("Common.undecided") : formatScore(v));
  const diff = before !== null && after !== null ? after - before : null;
  return (
    <div className="flex items-center gap-1.5 text-xs text-fg-dim">
      <span>{t("Song.arriveScore")}</span>
      <span className="ml-auto flex items-baseline gap-1 font-num">
        <ArrivalBefore text={text(before)} />
        <span className="text-base font-bold text-fg">{text(after)}</span>
        {diff !== null ? (
          <span className={`text-xs font-bold ${diff >= 0 ? "text-done-text" : "text-danger"}`}>{formatScoreDiff(diff)}</span>
        ) : null}
        <ArrivalChip />
      </span>
    </div>
  );
}
