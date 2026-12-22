import type { MyRecord, TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import { toHundredths } from "@/lib/format";
import { achievementStage, isHigherStage } from "@/lib/stage";

/**
 * 오늘의 노래: 서열표 데이터(이미 불러온 것)에서 하루 한 곡을 화면에서 고른다. 새 API는 없다.
 * 왜 순수 함수인가: 같은 입력이면 같은 곡이 나와야 하고(시드), 규칙을 테스트로 고정하기 위해서다.
 *
 * 규칙 (D126):
 *  - 후보 = 기준 난이도와 속성이 있고 레이팅 반영이 켜진 채보. 비대상은 뺀다.
 *  - 범위 = 내 평균 난이도 -0.2 ~ +0.1. 평균은 서버 값(/skills/me/play-level)을 그대로 받는다.
 *  - 우선순위 = 범위 안 미플레이 중 무작위 -> 없으면 범위 안 달성률 하위 10곡 중 무작위.
 *  - 범위 안에 후보가 하나도 없으면 한 칸씩 넓혀 다시 한다. 바깥쪽 끝은 평균 ±0.5에서 멈춘다.
 */

export const TODAY_LOWEST_COUNT = 10;
/** 범위: 평균에서 아래로 2칸(-0.2), 위로 1칸(+0.1). 단위는 0.1 = 1칸. */
const BASE_BELOW = 2;
const BASE_ABOVE = 1;
/** 넓히는 한계: 평균 ±0.5 = 5칸 */
const LIMIT = 5;

export type TodayReason = "UNPLAYED" | "LOWEST";

export interface TodayCandidate {
  entry: TableEntryResponse;
  /** 서열표 기준 난이도 */
  tier: number;
}

export interface TodayPick extends TodayCandidate {
  reason: TodayReason;
  /** 범위를 넓혀서 고른 곡인가 */
  widened: boolean;
}

/**
 * 레이팅 대상인지. 서열표 줄·목표 계산이 이미 쓰는 판정과 같다(lib/chart-tier.ts ratedScore, lib/rating-target.ts).
 * 서버 SkillService.notRatedReason과 같은 기준: 반영 스위치 켜짐 + 속성 있음 + `레이팅 제외` 아님 (기준 난이도는 묶음이 가진다).
 */
function isRatedEntry(entry: TableEntryResponse): boolean {
  return entry.ratingEnabled && entry.pattern !== null && entry.pattern !== "레이팅 제외";
}

/** 레이팅 대상 채보를 채보 id 순으로 모은다(순서가 정해져 있어야 같은 시드가 같은 곡을 고른다). */
export function ratedCandidates(groups: readonly TierGroupResponse[]): TodayCandidate[] {
  const result: TodayCandidate[] = [];
  for (const group of groups) {
    if (group.tier === null) {
      continue;
    }
    for (const entry of group.entries) {
      if (isRatedEntry(entry)) {
        result.push({ entry, tier: group.tier });
      }
    }
  }
  return result.sort((a, b) => a.entry.songDifficultyId - b.entry.songDifficultyId);
}

/** 문자열 -> 32비트 해시(FNV-1a). 시드를 만들 때만 쓴다. */
function hashSeed(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** 시드 -> 0 이상 1 미만 값 (mulberry32 한 번). 같은 시드는 항상 같은 값이다. */
function seededUnit(seed: number): number {
  let t = (seed + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** hash(userId, 게임 하루) 시드로 목록에서 하나를 고른다. */
function pickSeeded<T>(items: readonly T[], userId: number, dayKey: string): T {
  const unit = seededUnit(hashSeed(`${userId}:${dayKey}`));
  return items[Math.floor(unit * items.length)];
}

const rateOf = (c: TodayCandidate): number => c.entry.mine?.rate ?? 0;

/**
 * 오늘의 곡을 고른다. 평균 난이도를 모르거나 후보가 없으면 null.
 * @param average 서버가 준 내 평균 난이도(없으면 null)
 */
export function pickTodaySong(params: {
  groups: readonly TierGroupResponse[];
  average: number | null;
  userId: number;
  dayKey: string;
}): TodayPick | null {
  const { groups, average, userId, dayKey } = params;
  if (average === null || !Number.isFinite(average)) {
    return null;
  }
  const all = ratedCandidates(groups);
  // 0.1 단위 정수로 비교한다(부동소수 오차 방지)
  const center = Math.round(average * 10);
  for (let step = 0; step <= LIMIT; step++) {
    const low = center - Math.min(BASE_BELOW + step, LIMIT);
    const high = center + Math.min(BASE_ABOVE + step, LIMIT);
    const inRange = all.filter((c) => {
      const tenths = Math.round(c.tier * 10);
      return tenths >= low && tenths <= high;
    });
    if (inRange.length === 0) {
      continue;
    }
    const widened = step > 0;
    const unplayed = inRange.filter((c) => c.entry.mine === null);
    if (unplayed.length > 0) {
      return { ...pickSeeded(unplayed, userId, dayKey), reason: "UNPLAYED", widened };
    }
    // 달성률이 낮은 순(같으면 채보 id 순)으로 하위 10곡
    const lowest = [...inRange]
      .sort((a, b) => rateOf(a) - rateOf(b) || a.entry.songDifficultyId - b.entry.songDifficultyId)
      .slice(0, TODAY_LOWEST_COUNT);
    return { ...pickSeeded(lowest, userId, dayKey), reason: "LOWEST", widened };
  }
  return null;
}

/**
 * 하루 동안 고정해 둔 곡을 다시 찾는다. 서열표에서 사라졌거나 레이팅 비대상이 되었으면 null(그때만 다시 고른다).
 * 기록을 입력해서 미플레이가 아니게 되어도 같은 곡을 보여 주기 위해, 고를 때의 이유(reason·widened)는 저장해 둔 값을 쓴다.
 */
export function findPinned(
  groups: readonly TierGroupResponse[],
  pin: { chartId: number; reason: TodayReason; widened: boolean },
): TodayPick | null {
  const found = ratedCandidates(groups).find((c) => c.entry.songDifficultyId === pin.chartId);
  return found ? { ...found, reason: pin.reason, widened: pin.widened } : null;
}

/** 미플레이일 때의 목표: SS 문턱(95.00%) */
export const TODAY_TARGET_UNPLAYED = 95;

/**
 * 다음 단계의 문턱 달성률. 더 올릴 단계가 없으면(EXC) null.
 * 미플레이 -> 95.00. FC는 달성률로 올리는 단계가 아니라서 건너뛴다(FC 기록은 EXC 100.00이 다음 목표다).
 * 문턱 숫자를 여기에 복사하지 않으려고 lib/stage.ts의 판정을 한 칸(0.01)씩 올려 보며 단계가 바뀌는 곳을 찾는다.
 */
export function nextTargetRate(mine: MyRecord | null): number | null {
  if (mine === null) {
    return TODAY_TARGET_UNPLAYED;
  }
  if (mine.stage === "EXC") {
    return null;
  }
  if (mine.stage === "FC") {
    return 100;
  }
  const start = toHundredths(mine.rate);
  const current = achievementStage(mine.rate, false);
  if (start === null || current === null) {
    return null;
  }
  for (let h = start + 1; h <= 10000; h++) {
    const next = achievementStage(h / 100, false);
    if (next !== null && isHigherStage(next, current)) {
      return h / 100;
    }
  }
  return null;
}
