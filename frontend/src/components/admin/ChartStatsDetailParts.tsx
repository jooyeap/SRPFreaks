"use client";

import { useTranslations } from "next-intl";
import { ChartStatsHelpButton } from "@/components/admin/ChartStatsHelpSheet";
import type { ChartStatsDetail, RateBinKey, RateBins } from "@/lib/chart-stats";
import { AXIS_TICKS, axisPoint, binHeights, binText, RATE_BIN_KEYS, RATE_BIN_LINES, rangeMarks, smallBinsText } from "@/lib/chart-stats-detail";

/**
 * 곡 상세(D123, 시안 ③·④·⑥)의 그림 조각 두 개: 범위 막대와 히스토그램.
 * 색은 토큰만 쓰고 판정을 뜻하는 색(좋음/나쁨)은 쓰지 않는다. 같은 막대 색(중립)이라 뜻은 글자(숫자·구간 이름)가 전한다.
 * 서버는 개별 유저 값을 주지 않으므로 사분위 박스·중앙값·평균·폴더 평균 표식만 그리고, 점으로 개별 값을 그리지 않는다.
 */

const AXIS_LABELS: readonly { value: number; text: string }[] = [
  { value: 80, text: "80" },
  { value: 87.5, text: "87.5" },
  { value: 95, text: "95" },
];

/** 눈금·라벨의 left(%): 표식과 같은 식(axisPoint) 하나로 구한다. */
function tickPercent(value: number): number {
  return axisPoint(value).percent;
}

/**
 * 범위 막대: 축 60~100, 눈금 80/87.5/95, 사분위 박스·중앙값·평균·폴더 평균(세로 점선).
 * 플레이어 5명 미만이면 박스 없이 평균·중앙값만 그리고 약하게(투명도) 보인다(시안 ⑥). 범위 밖(60 미만)은 왼쪽 끝에 붙고 축 라벨 `‹60`이 잘렸음을 알린다.
 */
export function RangeBar({ detail }: { detail: ChartStatsDetail }) {
  const t = useTranslations("ChartStats");
  const marks = rangeMarks(detail);
  const low = detail.lowSample;
  return (
    <div role="img" aria-label={t("rangeAria")} data-testid="range-bar" data-low={low ? "true" : "false"} className="relative mx-1 mt-1.5 h-[50px]">
      <div className="absolute inset-x-0 top-5 h-px bg-fg-faint" />
      {AXIS_TICKS.map((value) => (
        <div key={value} data-testid="range-tick" className="absolute top-3.5 h-[13px] w-px bg-fg-faint" style={{ left: `${tickPercent(value)}%` }} />
      ))}
      {marks.box ? (
        <div
          data-testid="range-box"
          data-clipped={marks.box.clipped ? "true" : "false"}
          className="absolute top-2.5 h-5 rounded-[3px] border-2 border-fg-dim bg-table-head"
          style={{ left: `${marks.box.left}%`, width: `${marks.box.width}%` }}
        />
      ) : null}
      {marks.median ? (
        <div
          data-testid="range-median"
          data-clipped={marks.median.clipped ?? "none"}
          className={`absolute top-2 h-6 w-[3px] rounded-[1px] bg-fg ${low ? "opacity-75" : ""}`}
          style={{ left: `${marks.median.percent}%` }}
        />
      ) : null}
      {marks.mean ? (
        <div
          data-testid="range-mean"
          data-clipped={marks.mean.clipped ?? "none"}
          className={`absolute top-3.5 h-2.5 w-2.5 -translate-x-1/2 rotate-45 bg-fg-sub ${low ? "opacity-75" : ""}`}
          style={{ left: `${marks.mean.percent}%` }}
        />
      ) : null}
      {marks.folder ? (
        <div
          data-testid="range-folder"
          data-clipped={marks.folder.clipped ?? "none"}
          className="absolute top-1.5 h-7 w-0 border-l-2 border-dotted border-fg"
          style={{ left: `${marks.folder.percent}%` }}
        />
      ) : null}
      <div aria-hidden="true" className="absolute left-0 top-8 -translate-x-1/2 whitespace-nowrap text-[10px] text-fg-dim">
        ‹60
      </div>
      {AXIS_LABELS.map((label) => (
        <div key={label.value} aria-hidden="true" className="absolute top-8 -translate-x-1/2 whitespace-nowrap text-[10px] text-fg-dim" style={{ left: `${tickPercent(label.value)}%` }}>
          {label.text}
        </div>
      ))}
      <div aria-hidden="true" className="absolute right-0 top-8 translate-x-1/2 whitespace-nowrap text-[10px] text-fg-dim">
        100
      </div>
    </div>
  );
}

/** 범위 막대 범례 한 줄: `? ▭ 사분위 ▌ 중앙값 ◆ 평균 ┆ 폴더 평균 89.5`. 표식이 없는(표본 부족) 항목은 뺀다. `?`가 읽는 법 시트를 연다. */
export function RangeLegend({ detail, helpOpen, onToggleHelp, helpId }: { detail: ChartStatsDetail; helpOpen: boolean; onToggleHelp: () => void; helpId: string }) {
  const t = useTranslations("ChartStats");
  const marks = rangeMarks(detail);
  return (
    <div className="mb-2.5 mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-fg-dim">
      <ChartStatsHelpButton open={helpOpen} onToggle={onToggleHelp} controls={helpId} />
      {marks.box ? (
        <span>
          <span aria-hidden="true">▭ </span>
          {t("legendBox")}
        </span>
      ) : null}
      {marks.median ? (
        <span>
          <span aria-hidden="true">▌ </span>
          {t("median")}
        </span>
      ) : null}
      {marks.mean ? (
        <span>
          <span aria-hidden="true">◆ </span>
          {t("colAvg")}
        </span>
      ) : null}
      {marks.folder && detail.folderAvgRate !== null ? (
        <span>
          <span aria-hidden="true">┆ </span>
          {t("legendFolder", { avg: detail.folderAvgRate.toFixed(1) })}
        </span>
      ) : null}
    </div>
  );
}

/**
 * 히스토그램: 달성 단계 경계 5구간의 인원. 막대 높이 = 가장 큰 구간 대비 비율, 개수는 숫자로도 쓴다(색·높이만으로 뜻을 전하지 않는다).
 * 구간을 누르면 선택(다시 누르면 해제)되고, 선택한 구간은 윤곽선으로 강조된다. 구간 폭은 같지 않고 높이가 인원이라는 안내를 단다.
 */
export function Histogram({
  bins,
  selected,
  onSelect,
  compact = false,
  note,
}: {
  bins: RateBins;
  selected: RateBinKey | null;
  onSelect: (next: RateBinKey | null) => void;
  /** 미정 곡 상세(시안 ④)는 낮은 막대(64px) */
  compact?: boolean;
  /** 막대 아래 안내 문장(없으면 그리지 않는다) */
  note?: string;
}) {
  const t = useTranslations("ChartStats");
  const heights = binHeights(bins);
  return (
    <div>
      <ul aria-label={t("histAria")} className={`flex items-end gap-1.5 px-0.5 ${compact ? "h-16" : "h-24"}`}>
        {RATE_BIN_KEYS.map((key) => {
          const on = selected === key;
          return (
            <li key={key} className="h-full flex-1">
              <button
                type="button"
                data-testid={`hist-${key}`}
                aria-pressed={on}
                aria-label={t("binAria", { label: binText(key), n: bins[key] })}
                onClick={() => onSelect(on ? null : key)}
                className="relative flex h-full w-full flex-col items-center justify-end gap-[3px] after:absolute after:-inset-x-0.5 after:inset-y-0 after:content-['']"
              >
                <b className="font-num text-xs tabular-nums text-fg">{bins[key]}</b>
                <i
                  data-testid={`hist-bar-${key}`}
                  data-selected={on ? "true" : "false"}
                  className={`block min-h-[2px] w-full rounded-t-[3px] bg-fg-dim ${on ? "outline outline-2 outline-offset-1 outline-fg" : ""}`}
                  style={{ height: `${heights[key]}%` }}
                />
              </button>
            </li>
          );
        })}
      </ul>
      <ul aria-hidden="true" className="flex gap-1.5 px-0.5 pt-1">
        {RATE_BIN_KEYS.map((key) => (
          <li key={key} className="flex-1 text-center text-[10px] leading-tight text-fg-dim">
            {RATE_BIN_LINES[key].map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </li>
        ))}
      </ul>
      {note ? <p className="mt-1.5 text-center text-[11px] text-fg-dim">{note}</p> : null}
    </div>
  );
}

/** 소표본(n<5, 시안 ⑥): 막대 대신 구간 개수만 한 줄로. 숫자는 그대로, 시각 무게만 약하게(점선 테두리). */
export function SmallBins({ bins }: { bins: RateBins }) {
  const t = useTranslations("ChartStats");
  return (
    <p data-testid="small-bins" className="my-2 rounded-lg border border-dashed border-line p-2 text-xs text-fg-dim">
      {t("smallBinsNote")}
      <br />
      <span className="font-num font-semibold tabular-nums text-fg">{smallBinsText(bins)}</span>
    </p>
  );
}
