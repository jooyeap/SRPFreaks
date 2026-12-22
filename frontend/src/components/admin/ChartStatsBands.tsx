"use client";

import { useTranslations } from "next-intl";
import type { BandKey, BandSummary, ChartBands } from "@/lib/chart-stats";
import {
  bandBarMarks,
  bandOfScore,
  bandRangeText,
  bandRateText,
  scatterX,
  scatterY,
  scatterYRange,
  SCATTER_BOUNDARIES,
  SCATTER_LINES,
} from "@/lib/chart-stats-bands";

/**
 * 곡 상세 `플레이어 구간별`(D124, 시안 ⑨)의 그림 조각: 구간 3줄 카드와 산점도, 입구 카드의 구간 칩.
 * 구간은 레이팅 점수 합계(저·중·고, 폴더 분포의 티어군과 같은 정의)다. 색은 토큰만 쓰고 판정을 뜻하는 색은 없다(막대·점은 중립색, 뜻은 글자와 숫자가 전한다).
 * 요약(평균·중앙값·막대)은 서버가 곡 전체 기준으로 한 번만 준다. 구간 칩을 골라도 이 값은 그대로이고 강조만 바뀐다(구간 평균·SE를 새로 계산하지 않는다).
 */

const BAND_NAME_KEY = { low: "bandLow", mid: "bandMid", high: "bandHigh" } as const;

/** 카드: 제목 → 구간 3줄 → 안내 → (플레이어가 충분하면) 산점도. 점이 없으면(서버가 null) 산점도 블록 자체를 그리지 않는다. */
export function BandsCard({ data, selected, minPlayers }: { data: ChartBands; selected: BandKey | null; minPlayers: number }) {
  const t = useTranslations("ChartStats");
  return (
    <section aria-label={t("bandsTitle")} data-testid="bands-card" className="rounded-xl border border-line bg-card p-3">
      <h2 className="mb-1 text-xs text-fg-dim">
        <b className="font-semibold text-fg">{t("bandsTitle")}</b> <span className="text-[11px] text-fg-faint">{t("bandsBasis")}</span>
      </h2>
      <ul aria-label={t("bandsTitle")}>
        {data.bands.map((row) => (
          <BandRow key={row.band} row={row} on={selected === row.band} />
        ))}
      </ul>
      <p className="mt-1.5 text-[11px] text-fg-faint">{t("bandsNote", { min: minPlayers })}</p>
      {data.points !== null ? <Scatter points={data.points} min={data.scatterMinPlayers} selected={selected} /> : null}
    </section>
  );
}

function BandRow({ row, on }: { row: BandSummary; on: boolean }) {
  const t = useTranslations("ChartStats");
  const marks = bandBarMarks(row);
  const insufficient = row.avgRate === null || row.medianRate === null;
  return (
    <li
      data-testid={`band-row-${row.band}`}
      data-selected={on ? "true" : "false"}
      className={`grid grid-cols-[64px_1fr_auto] items-center gap-2 border-t border-line py-2 text-xs first:border-t-0 ${insufficient ? "text-fg-faint" : "text-fg"} ${on ? "bg-table-head" : ""}`}
    >
      <div>
        <b className={`block text-[13px] ${insufficient ? "text-fg-faint" : "text-fg"}`}>{t(BAND_NAME_KEY[row.band])}</b>
        <span className="text-[10px] text-fg-dim">{bandRangeText(row.band)}</span>
      </div>
      <div aria-hidden="true" data-testid={`band-bar-${row.band}`} className="relative h-2.5 rounded-[3px] bg-table-head">
        {marks ? (
          <>
            <i className="absolute inset-y-0 rounded-[3px] bg-fg-dim" style={{ left: `${marks.left}%`, width: `${marks.width}%` }} />
            <u data-testid={`band-mean-${row.band}`} className="absolute -inset-y-0.5 w-0.5 bg-fg no-underline" style={{ left: `${marks.mean}%` }} />
          </>
        ) : null}
      </div>
      <div className="whitespace-nowrap text-right font-num tabular-nums">
        {row.avgRate === null || row.medianRate === null
          ? t("bandRowInsufficient", { n: row.players })
          : t("bandRowStats", { n: row.players, avg: bandRateText(row.avgRate), median: bandRateText(row.medianRate) })}
      </div>
    </li>
  );
}

/**
 * 산점도: 가로 = 레이팅 점수 합계(구간 3칸, 경계선이 위 구간 줄의 경계), 세로 = 이 곡의 최고 달성률(80/95 기준선).
 * 점은 익명 좌표라 누를 수 없고 누구인지 알 수 없다. 구간을 고르면 그 구간의 점은 진하게(윤곽 포함), 나머지는 흐리게 한다.
 */
function Scatter({ points, min, selected }: { points: ChartBands["points"] & object; min: number; selected: BandKey | null }) {
  const t = useTranslations("ChartStats");
  const range = scatterYRange(points);
  return (
    <div>
      <div className="mb-0.5 mt-3 text-xs text-fg-dim">{t("scatterTitle", { min })}</div>
      <div
        role="img"
        aria-label={t("scatterAria", { n: points.length })}
        data-testid="scatter"
        className="relative ml-[26px] h-[150px] border-b border-l border-fg-faint"
      >
        {SCATTER_LINES.map((rate) => (
          <div key={rate} data-testid={`scatter-line-${rate}`} className="absolute inset-x-0 border-t border-dashed border-fg-faint" style={{ top: `${scatterY(rate, range)}%` }}>
            <span className="absolute -left-[26px] -top-2 text-[10px] text-fg-dim">{rate}</span>
          </div>
        ))}
        {SCATTER_BOUNDARIES.map((x) => (
          <div key={x} data-testid="scatter-boundary" className="absolute inset-y-0 border-l border-dotted border-fg-faint" style={{ left: `${x}%` }} />
        ))}
        {points.map((point, index) => {
          const band = bandOfScore(point.score);
          const state = selected === null ? "plain" : band === selected ? "on" : "off";
          return (
            <i
              key={index}
              data-testid="scatter-dot"
              data-band={band}
              data-state={state}
              className={`absolute h-2 w-2 -translate-x-1/2 translate-y-1/2 rounded-full bg-fg-dim ${state === "on" ? "outline outline-2 outline-offset-1 outline-fg" : ""} ${state === "off" ? "opacity-30" : ""}`}
              style={{ left: `${scatterX(point.score)}%`, bottom: `${100 - scatterY(point.rate, range)}%` }}
            />
          );
        })}
      </div>
      <div className="ml-[26px] mt-1 grid grid-cols-3 text-center text-[10px] text-fg-dim">
        {(["low", "mid", "high"] as const).map((band) => (
          <span key={band} data-testid={`scatter-tick-${band}`}>
            {bandRangeText(band)}
          </span>
        ))}
      </div>
      <div className="mt-0.5 text-right text-[10px] text-fg-dim">{t("scatterAxis")}</div>
    </div>
  );
}

const CHIP = "min-h-8 rounded-full border px-3 text-xs";
const CHIP_ON = "border-chip-on-bg bg-chip-on-bg font-semibold text-chip-on-fg";
const CHIP_OFF = "border-ctl bg-table-head text-fg";

/** 입구 카드 안의 구간 필터 칩: 전체 / 저 / 중 / 고. 다시 누르면 전체로 돌아온다(구간 한 개만 고른다). */
export function BandChips({ value, onChange }: { value: BandKey | null; onChange: (next: BandKey | null) => void }) {
  const t = useTranslations("ChartStats");
  const items: { key: BandKey | null; text: string }[] = [
    { key: null, text: t("bandAll") },
    { key: "low", text: t("bandLow") },
    { key: "mid", text: t("bandMid") },
    { key: "high", text: t("bandHigh") },
  ];
  return (
    <div className="border-t border-row-line px-3 py-2">
      <div role="group" aria-label={t("bandChipsAria")} className="flex flex-wrap gap-1.5">
        {items.map((item) => {
          const on = value === item.key;
          return (
            <button key={item.key ?? "all"} type="button" aria-pressed={on} onClick={() => onChange(item.key)} className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}>
              {item.text}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-[11px] text-fg-faint">{t("bandFilterHint")}</p>
    </div>
  );
}
