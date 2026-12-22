import type { TierGroupResponse } from "@/lib/api-types";
import { FOLDER_PATTERNS, splitByPattern, type FolderPatternKey } from "@/lib/folder-pattern-stats";
import { polarPoint, type Point } from "@/lib/rival-charts";

/**
 * 마이페이지 통계 탭의 속성별 달성률(D126): 내 기록만으로 속성별 평균·곡 수를 보여 주는 레이더와 막대.
 * 왜 클라이언트에서 계산하나: 서열표 전체 채보(entries)에 속성과 내 기록이 이미 있어서 새 API가 필요 없다.
 * 속성 묶는 규칙은 folder-pattern-stats.ts 한 곳을 그대로 쓴다(복합(단일)은 복합에 센다, D115).
 * 다른 유저의 값(같은 티어 평균 등)은 어디에도 쓰지 않는다.
 */

/** 이 곡 수 미만이면 "아직 적어요"로 보고 흐리게 그린다. 라이벌 레이더(D67)의 참고용 기준(5곡)과 같은 값이다. */
export const FEW_PLAYED_LIMIT = 5;

/** 레이더 눈금: 가운데가 60, 바깥 원이 100이다. 띠는 70·80·90·100에 그린다. */
export const RADAR_MIN = 60;
export const RADAR_MAX = 100;
export const RADAR_TICKS: readonly number[] = [70, 80, 90, 100];

export interface PatternStat {
  key: Exclude<FolderPatternKey, "other">;
  /** 기록 있는 채보 수("N곡 플레이") */
  played: number;
  /** 기록 있는 채보만의 평균. 기록이 하나도 없으면 null */
  average: number | null;
  /** FEW_PLAYED_LIMIT 미만(0곡 포함) */
  few: boolean;
}

/**
 * 서열표 전체 묶음(미정 포함)을 속성 네 개로 나눠 곡 수·평균을 구한다. 항상 네 줄, 고정 순서(단일 → 복합 → 이중 → 삼중).
 * 평균은 기존 계산(regroupEntries의 averageRecorded)이다. 속성 밖(기타)은 이 화면에 넣지 않는다.
 */
export function patternStats(groups: readonly TierGroupResponse[]): PatternStat[] {
  const base = groups[0];
  const entries = groups.flatMap((g) => g.entries);
  // 묶음 하나가 없으면(빈 서열표) 0곡 네 줄을 돌려준다
  const parts = base ? splitByPattern({ ...base, entries }) : [];
  return FOLDER_PATTERNS.map((key) => {
    const group = parts.find((p) => p.key === key)?.group;
    const played = group?.recorded ?? 0;
    return { key, played, average: group?.averageRecorded ?? null, few: played < FEW_PLAYED_LIMIT };
  });
}

/** 막대 길이 비율 0~1: 가장 많이 친 속성이 1이다. 아무도 안 쳤으면 모두 0. */
export function barRatios(stats: readonly PatternStat[]): number[] {
  const max = Math.max(0, ...stats.map((s) => s.played));
  return stats.map((s) => (max > 0 ? s.played / max : 0));
}

/**
 * 도전 안내 대상: 가장 적게 친 속성(곡 수가 같으면 앞 순서)이 5곡 미만이면 그 속성, 아니면 null(안내 숨김).
 * 숫자와 안내 문구만 쓴다. 판정·경고 라벨은 만들지 않는다.
 */
export function fewestPattern(stats: readonly PatternStat[]): PatternStat | null {
  let fewest: PatternStat | null = null;
  for (const s of stats) {
    if (fewest === null || s.played < fewest.played) fewest = s;
  }
  return fewest !== null && fewest.few ? fewest : null;
}

/**
 * 평균 -> 레이더 반지름 비율 0~1. 60 미만은 가운데(0)에 붙이고 100 초과는 바깥 원(1)에 붙인다(표시만 자른다, 숫자는 그대로 쓴다).
 * 기록이 없는 속성(null)은 가운데 점이다.
 */
export function radarRatio(average: number | null): number {
  if (average === null || !Number.isFinite(average)) return 0;
  return Math.min(1, Math.max(0, (average - RADAR_MIN) / (RADAR_MAX - RADAR_MIN)));
}

/** 눈금 값(70~100)의 반지름 비율. 70이 0.25, 100이 1. */
export function tickRatio(tick: number): number {
  return radarRatio(tick);
}

/** 네 축의 각도(도): 맨 위(단일)에서 시계 방향 — 단일 위, 복합 오른쪽, 이중 아래, 삼중 왼쪽. */
export const RADAR_ANGLES: Readonly<Record<PatternStat["key"], number>> = { 단일: -90, 복합: 0, 이중: 90, 삼중: 180 };

export interface RadarGeometry {
  /** 속성별 꼭짓점(기록이 없으면 중심) */
  vertices: { key: PatternStat["key"]; point: Point; hollow: boolean }[];
  /** 내 면(다각형) 좌표 글자 */
  polygon: string;
  /** 눈금 띠마다 네 점을 이은 다각형 좌표 글자 */
  rings: { tick: number; points: string }[];
}

function pointsText(points: readonly Point[]): string {
  const r = (v: number) => Math.round(v * 100) / 100;
  return points.map((p) => `${r(p.x)},${r(p.y)}`).join(" ");
}

/** 레이더 좌표를 한 번에 계산한다(그리는 쪽은 숫자만 받는다). 같은 입력이면 항상 같은 값이다. */
export function radarGeometry(stats: readonly PatternStat[], cx: number, cy: number, radius: number): RadarGeometry {
  const vertices = stats.map((s) => ({
    key: s.key,
    point: polarPoint(cx, cy, radius * radarRatio(s.average), RADAR_ANGLES[s.key]),
    hollow: s.few,
  }));
  const rings = RADAR_TICKS.map((tick) => ({
    tick,
    points: pointsText(stats.map((s) => polarPoint(cx, cy, radius * tickRatio(tick), RADAR_ANGLES[s.key]))),
  }));
  return { vertices, polygon: pointsText(vertices.map((v) => v.point)), rings };
}

/** 평균 표시: 소수 첫째 자리(시안), 기록이 없으면 `–`. */
export function formatPatternAverage(average: number | null): string {
  return average === null ? "–" : average.toFixed(1);
}
