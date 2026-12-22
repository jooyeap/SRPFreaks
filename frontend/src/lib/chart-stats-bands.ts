import { BAND_KEYS, type BandKey, type BandSummary, type ScatterPoint } from "@/lib/chart-stats";
import { axisPoint } from "@/lib/chart-stats-detail";
import { PLAYER_TIER_MINS } from "@/lib/chart-tier";
import { S_LINE, SS_LINE, tierGroupRange, yPercent } from "@/lib/folder-distribution";

/**
 * 서열표 분석 곡 상세 `플레이어 구간별`(D124, 시안 ⑨)의 표시 규칙: 구간 경계·산점도 좌표·구간 막대.
 * 구간(저·중·고)은 폴더 분포의 티어군(`tierGroupRange`, D88)과 같은 정의다. 경계 숫자(7,000·10,000)를 여기에 적지 않고 티어 표(PLAYER_TIER_MINS)에서 읽는다.
 * 서버(PlayerBand)는 같은 정의를 구간표(DB)에서 읽는다. 둘이 같은지는 chart-stats-bands.test.ts가 확인한다.
 * 판정(좋음/나쁨, 쉬움/어려움)은 어디에도 없다. 숫자와 모양뿐이다.
 */

export interface BandBounds {
  /** 중 구간의 시작 점수(이상) */
  midMin: number;
  /** 고 구간의 시작 점수(이상) */
  highMin: number;
  /** 산점도 가로축 오른쪽 끝: 맨 위 티어의 시작 점수 + 그 티어의 폭(바로 아래 티어와의 간격). 이보다 높은 점은 오른쪽 끝에 붙는다. */
  highTop: number;
}

/** 구간 경계. 티어 표의 순서(tierGroupRange)에서 읽는다: 중 = Bronze~Iridescent, 고 = Iridescent 다음 티어~끝. */
export function bandBounds(): BandBounds {
  const last = PLAYER_TIER_MINS[PLAYER_TIER_MINS.length - 1];
  const previous = PLAYER_TIER_MINS[PLAYER_TIER_MINS.length - 2];
  return {
    midMin: PLAYER_TIER_MINS[tierGroupRange("mid").from].min,
    highMin: PLAYER_TIER_MINS[tierGroupRange("high").from].min,
    highTop: last.min + (last.min - previous.min),
  };
}

/** 점수(레이팅 합계)가 속한 구간. 서버와 같이 소수는 버리고 정수부로 비교한다(6,999.99 → 저, 7,000.00 → 중). */
export function bandOfScore(score: number): BandKey {
  const whole = Math.floor(score);
  const { midMin, highMin } = bandBounds();
  if (whole >= highMin) {
    return "high";
  }
  return whole >= midMin ? "mid" : "low";
}

/** 주소의 `band` 값: 화이트리스트(low|mid|high)만 받고 이상한 값·없는 값은 null(전체). */
export function parseBand(raw: string | null): BandKey | null {
  return BAND_KEYS.find((key) => key === raw) ?? null;
}

/**
 * 구간(band)을 바꾼 새 주소 쿼리 글자. 다른 쿼리(basis 등)는 그대로 두고 band만 바꾼다. 전체(null)는 주소에 쓰지 않는다.
 * 원래 주소의 이상한 band 값은 어차피 읽을 때 무시되므로(parseBand) 여기서도 새 값으로 덮거나 지운다.
 */
export function bandQuery(current: string, next: BandKey | null): string {
  const params = new URLSearchParams(current);
  if (next === null) {
    params.delete("band");
  } else {
    params.set("band", next);
  }
  return params.toString();
}

/** 천 단위 쉼표(7,000). 로케일에 따라 달라지지 않게 en-US로 고정한다. */
export function scoreText(value: number): string {
  return value.toLocaleString("en-US");
}

/** 구간의 범위 글자: `~7,000` / `7,000~10,000` / `10,000~`. */
export function bandRangeText(band: BandKey): string {
  const { midMin, highMin } = bandBounds();
  switch (band) {
    case "low":
      return `~${scoreText(midMin)}`;
    case "mid":
      return `${scoreText(midMin)}~${scoreText(highMin)}`;
    default:
      return `${scoreText(highMin)}~`;
  }
}

// ---- 구간 줄 ---------------------------------------------------------------------------------------

export interface BandBarMarks {
  /** 구간 막대(그 구간 플레이어의 최저~최고 달성률): 축 폭 대비 left·width(%) */
  left: number;
  width: number;
  /** 평균 표식 위치(%) */
  mean: number;
}

/** 구간 줄의 막대. 값이 없는(표본 부족) 구간은 null이라 막대 없이 빈 칸만 보인다. 축은 곡 상세의 범위 막대와 같다(달성률 60~100, 60 미만은 왼쪽 끝). */
export function bandBarMarks(row: BandSummary): BandBarMarks | null {
  if (row.minRate === null || row.maxRate === null || row.avgRate === null) {
    return null;
  }
  const min = axisPoint(row.minRate).percent;
  const max = axisPoint(row.maxRate).percent;
  return { left: min, width: Math.round((max - min) * 100) / 100, mean: axisPoint(row.avgRate).percent };
}

/** 평균·중앙 숫자: 시안 ⑨처럼 소수 첫째 자리. */
export function bandRateText(value: number): string {
  return value.toFixed(1);
}

// ---- 산점도 ----------------------------------------------------------------------------------------

/**
 * 산점도 가로: 구간 3개가 같은 폭(각 1/3)이고 구간 안에서는 점수에 비례한다. 그래서 구간 경계선이 늘 33.33%·66.67%에 서고
 * 아래 눈금 글자(~7,000 | 7,000~10,000 | 10,000~)가 세 칸 가운데에 놓여 위 구간 줄의 경계와 일치한다(시안 ⑨).
 * 저 = 0~midMin, 중 = midMin~highMin, 고 = highMin~highTop(넘으면 오른쪽 끝).
 */
export function scatterX(score: number): number {
  const { midMin, highMin, highTop } = bandBounds();
  const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
  let zone: number;
  let fraction: number;
  if (score >= highMin) {
    zone = 2;
    fraction = clamp((score - highMin) / (highTop - highMin));
  } else if (score >= midMin) {
    zone = 1;
    fraction = clamp((score - midMin) / (highMin - midMin));
  } else {
    zone = 0;
    fraction = clamp(score / midMin);
  }
  return Math.round(((zone + fraction) / 3) * 10000) / 100;
}

/** 구간 경계선의 가로 위치(%): 저|중, 중|고. */
export const SCATTER_BOUNDARIES: readonly number[] = [Math.round((100 / 3) * 100) / 100, Math.round((200 / 3) * 100) / 100];

/** 달성률 기준선: S 80 · SS 95 (달성 단계 규칙 숫자는 folder-distribution과 같은 상수다). */
export const SCATTER_LINES: readonly number[] = [SS_LINE, S_LINE];

/** 산점도 세로 범위: 위는 100, 아래는 점 중 가장 낮은 값을 10 단위로 내림하되 S 기준선(80)이 보이도록 70 이하로 둔다(폴더 분포와 같은 규칙). */
export function scatterYRange(points: readonly ScatterPoint[]): { min: number; max: number } {
  if (points.length === 0) {
    return { min: 60, max: 100 };
  }
  const floor = Math.floor(Math.min(...points.map((point) => point.rate)) / 10) * 10;
  return { min: Math.max(Math.min(floor, 70), 0), max: 100 };
}

/** 점의 세로 위치: 위(0)~아래(100) %. */
export function scatterY(rate: number, range: { min: number; max: number }): number {
  return Math.round(yPercent(rate, range) * 100) / 100;
}
