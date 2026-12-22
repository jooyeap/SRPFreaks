import type { ChartStatsDetail, DeviationBasis, LevelPeers, RateBinKey, RateBins } from "@/lib/chart-stats";
import { LIST_BASES } from "@/lib/chart-stats-list";

/**
 * 서열표 분석 곡 상세(D123, ROOT·ADMIN)의 표시 규칙: 범위 막대 좌표, 히스토그램 구간·높이, 비교 기준 주소 값.
 * 서버가 달성 단계 규칙으로 구간을 나누고 개수만 내려 주므로(RateBin), 화면은 경계를 다시 계산하지 않는다 — 여기 있는 숫자(60·80·87.5·95·100)는
 * 막대의 눈금 위치일 뿐이다. 판정(쉬움/어려움 같은 말)은 어디에도 없다.
 */

/** 범위 막대 축: 달성률 60~100. 이보다 낮은 값은 왼쪽 끝에 붙이고 `‹60`으로 잘렸음을 알린다. */
export const AXIS_MIN = 60;
export const AXIS_MAX = 100;
/** 막대 눈금: S(80)·S+(87.5)·SS(95) 단계 경계(달성 단계 규칙, D83). */
export const AXIS_TICKS: readonly number[] = [80, 87.5, 95];

export interface AxisPoint {
  /** 축 위의 위치(0~100, %). 소수 둘째 자리로 맞춘다(부동소수 꼬리를 스타일에 쓰지 않으려고) */
  percent: number;
  /** 축 밖이라 끝에 붙였으면 어느 쪽인가 */
  clipped: "left" | "right" | null;
}

/** 달성률 → 축 위치. 60 미만은 0%(왼쪽, 잘림), 100 초과는 100%. */
export function axisPoint(value: number): AxisPoint {
  const raw = ((value - AXIS_MIN) / (AXIS_MAX - AXIS_MIN)) * 100;
  const percent = Math.round(Math.min(Math.max(raw, 0), 100) * 100) / 100;
  return { percent, clipped: value < AXIS_MIN ? "left" : value > AXIS_MAX ? "right" : null };
}

export interface RangeMarks {
  /** 사분위 박스(플레이어 5명 이상일 때만). left·width는 축 폭 대비 % */
  box: { left: number; width: number; clipped: boolean } | null;
  median: AxisPoint | null;
  mean: AxisPoint | null;
  folder: AxisPoint | null;
}

/** 범위 막대에 그릴 표식들. 값이 없는(표본 부족) 표식은 null이라 그리지 않는다. 개별 유저 값은 서버가 주지 않으므로 점은 없다. */
export function rangeMarks(detail: Pick<ChartStatsDetail, "q1Rate" | "q3Rate" | "medianRate" | "avgRate" | "folderAvgRate">): RangeMarks {
  const point = (value: number | null) => (value === null ? null : axisPoint(value));
  let box: RangeMarks["box"] = null;
  if (detail.q1Rate !== null && detail.q3Rate !== null) {
    const q1 = axisPoint(detail.q1Rate);
    const q3 = axisPoint(detail.q3Rate);
    box = { left: q1.percent, width: Math.round((q3.percent - q1.percent) * 100) / 100, clipped: q1.clipped !== null || q3.clipped !== null };
  }
  return { box, median: point(detail.medianRate), mean: point(detail.avgRate), folder: point(detail.folderAvgRate) };
}

/** 히스토그램 구간 순서(낮은 쪽부터)와 라벨. 라벨은 단계 이름이라 번역하지 않는다(시안 ③: ~80 / S 80~ / S+ 87.5~ / SS 95~ / MAX 100). */
export const RATE_BIN_KEYS: readonly RateBinKey[] = ["lt80", "s", "sp", "ss", "max"];

export const RATE_BIN_LINES: Record<RateBinKey, readonly [string] | readonly [string, string]> = {
  lt80: ["~80"],
  s: ["S", "80~"],
  sp: ["S+", "87.5~"],
  ss: ["SS", "95~"],
  max: ["MAX", "100"],
};

/** 한 줄 라벨: `SS 95~`, `~80`. */
export function binText(key: RateBinKey): string {
  return RATE_BIN_LINES[key].join(" ");
}

/** 소표본 한 줄의 짧은 이름: `~80`, `S`, `S+`, `SS`, `MAX`. */
export function binShortText(key: RateBinKey): string {
  return RATE_BIN_LINES[key][0];
}

/** 막대 높이(0~100, %): 가장 큰 구간 대비 비율. 개수가 0이면 0(막대는 최소 높이만 보인다). */
export function binHeights(bins: RateBins): Record<RateBinKey, number> {
  const max = Math.max(...RATE_BIN_KEYS.map((key) => bins[key]));
  const result = {} as Record<RateBinKey, number>;
  for (const key of RATE_BIN_KEYS) {
    result[key] = max > 0 ? Math.round((bins[key] / max) * 10000) / 100 : 0;
  }
  return result;
}

/** 소표본(n<5) 곡의 구간 개수 한 줄: `~80: 2 · S: 1 · S+: 0 · SS: 0 · MAX: 0`. */
export function smallBinsText(bins: RateBins): string {
  return RATE_BIN_KEYS.map((key) => `${binShortText(key)}: ${bins[key]}`).join(" · ");
}

/** 평균·중앙값·사분위 숫자(소수 둘째 자리, % 없이). 없으면 `–`. */
export function rateNumberText(value: number | null): string {
  return value === null ? "–" : value.toFixed(2);
}

/** 서열표 기준 난이도(같은 레벨 요약용): 소수 첫째 자리, 중앙값이 짝수 개의 평균이라 둘째 자리가 있으면 그대로(6.45). */
export function peerTierText(value: number): string {
  const two = value.toFixed(2);
  return two.endsWith("0") ? two.slice(0, -1) : two;
}

/** 같은 레벨 확정 채보 요약이 있으면 `최소·중앙·최대` 글자. */
export function levelPeersTexts(peers: LevelPeers): { min: string; median: string; max: string } {
  return { min: peerTierText(peers.min), median: peerTierText(peers.median), max: peerTierText(peers.max) };
}

/** 주소의 `basis` 값: 화이트리스트에 있는 것만 받고 이상한 값·없는 값은 all. */
export function parseBasis(raw: string | null): DeviationBasis {
  return LIST_BASES.find((value) => value === raw) ?? "all";
}
