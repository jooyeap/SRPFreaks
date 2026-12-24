import type { ChartFolderResponse } from "@/lib/api-types";
import type { ProgressGroup, TableProgress } from "@/lib/difficulty-table";
import { STAGE_ORDER } from "@/lib/stage";
import { folderTitle } from "@/lib/song-list";
import type { AchievementStage } from "@/lib/types";

/**
 * 홈 진행도 카드가 쓰는 계산 모음. 서열표 탭과 곡 목록 탭이 같은 모양(TableProgress: 전체 합계 + 묶음별 줄)을 쓰도록
 * 곡 목록 쪽도 같은 형태로 바꿔 준다. 개수는 서버가 준 값을 합치기만 하고 채보를 화면에서 다시 세지 않는다.
 */
export type ProgressSummary = TableProgress;

/** 곡 목록의 레벨 폴더(0.5 단위)를 진행도 형태로. 폴더 순서는 서버 그대로이고, 줄을 누르면 곡 목록으로 간다. */
export function folderProgress(folders: readonly ChartFolderResponse[]): ProgressSummary {
  const sum = (pick: (f: ChartFolderResponse) => number) => folders.reduce((acc, f) => acc + pick(f), 0);
  return {
    total: sum((f) => f.total),
    recorded: sum((f) => f.recorded),
    exc: sum((f) => f.exc),
    fc: sum((f) => f.fc),
    ss: sum((f) => f.ss),
    sPlus: sum((f) => f.sPlus),
    s: sum((f) => f.s),
    belowS: sum((f) => f.belowS),
    groups: folders.map((f) => ({
      key: String(f.lo),
      label: folderTitle(f),
      // 곡 목록에는 폴더마다 따로 주소가 없다(한 화면에서 펼친다). 곡 목록으로 보낸다
      href: "/songs",
      total: f.total,
      recorded: f.recorded,
      exc: f.exc,
      fc: f.fc,
      ss: f.ss,
      sPlus: f.sPlus,
      s: f.s,
      belowS: f.belowS,
    })),
  };
}

/** 0~100 사이 정수 비율. 전체가 0이면 0. */
export function percentOf(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

export interface NextGoal {
  /** 지금 SS 이상(EXC+FC+SS) 채보 수 */
  current: number;
  /** 다음 10곡 단위 목표 (전체를 넘지 않는다) */
  target: number;
  left: number;
}

/** 다음 목표 한 줄: SS 이상 개수를 다음 10곡 단위까지 올리기. 전체가 0이거나 이미 전부 SS 이상이면 null. */
export function nextGoal(p: Pick<ProgressSummary, "total" | "exc" | "fc" | "ss">): NextGoal | null {
  const current = p.exc + p.fc + p.ss;
  if (p.total <= 0 || current >= p.total) {
    return null;
  }
  const target = Math.min(p.total, Math.ceil((current + 1) / 10) * 10);
  return { current, target, left: target - current };
}

/** 기준 난이도가 없는 `미정` 묶음의 키. 레이팅 대상이 아니라서 `약함` 후보에서 뺀다. */
export const UNDECIDED_KEY = "undecided";

/**
 * 가장 비어 있는 구간(`약함`): 기록 비율이 가장 낮은 묶음. 비율이 같으면 기록 없는 채보가 더 많은 쪽.
 * 전체가 0인 묶음과 미정 묶음은 후보가 아니고, 비어 있는 채보가 하나도 없으면 null.
 */
export function weakestGroup(groups: readonly ProgressGroup[]): { group: ProgressGroup; empty: number } | null {
  let best: { group: ProgressGroup; empty: number; ratio: number } | null = null;
  for (const g of groups) {
    if (g.total <= 0 || g.key === UNDECIDED_KEY) {
      continue;
    }
    const empty = g.total - g.recorded;
    const ratio = g.recorded / g.total;
    if (best === null || ratio < best.ratio || (ratio === best.ratio && empty > best.empty)) {
      best = { group: g, empty, ratio };
    }
  }
  return best !== null && best.empty > 0 ? { group: best.group, empty: best.empty } : null;
}

/** 내 평균 난이도 근처로 보는 폭(±). 홈 진행도 카드의 `가장 비어 있는 구간`이 이 안의 구간만 고른다. */
export const NEAR_RANGE = 0.1;

/** 합쳐진 `6.5 이상` 줄의 키 (difficulty-table.ts의 progressGroups와 같은 값) */
const MERGED_HIGH_KEY = "merged-high";
const MERGED_HIGH_FROM = 6.5;

/**
 * 내 평균 난이도 ± NEAR_RANGE(0.1) 안의 구간만 후보로 두고 가장 비어 있는 구간을 고른다 (서열표 탭 전용).
 * 소수 비교는 100배 한 정수로 한다(0.1 + 0.2 같은 부동소수 오차로 경계가 어긋나지 않게).
 * 후보: 기준 난이도 하나짜리 줄은 키(`6.0`)가 범위 안일 때, 합쳐진 `6.5 이상` 줄은 범위가 6.5 이상에 닿을 때.
 * 키를 읽을 수 없는 줄(미정 등)은 후보가 아니다. 후보 중 비어 있는 채보가 하나도 없으면 null.
 */
export function weakestGroupNear(
  groups: readonly ProgressGroup[],
  average: number,
): { group: ProgressGroup; empty: number } | null {
  const center = Math.round(average * 100);
  const reach = Math.round(NEAR_RANGE * 100);
  const near = groups.filter((g) => {
    if (g.key === MERGED_HIGH_KEY) {
      return center + reach >= Math.round(MERGED_HIGH_FROM * 100);
    }
    const tier = Number(g.key);
    return Number.isFinite(tier) && Math.abs(Math.round(tier * 100) - center) <= reach;
  });
  return weakestGroup(near);
}

/** 홈 난이도 표가 보여 주는 폭: 내 평균에서 위아래로 0.1씩 두 칸(최대 5줄) */
const SHOWN_NEAR_TENTHS = 2;

/**
 * 홈 난이도 표에 보일 `내 평균 ±0.2` 구간만 고른다(최대 5줄, 순서는 그대로).
 * 평균은 먼저 소수 첫째 자리로 맞춘다. 제목·폴더 카드에 보이는 숫자와 표의 가운데 줄이 같아야 해서다.
 * 비교는 0.1 단위 정수로 한다(부동소수 오차 방지).
 * 합쳐진 `6.5 이상` 줄은 범위가 6.5에 닿을 때만 넣는다. 미정처럼 난이도가 없는 줄은 뺀다.
 */
export function groupsNearAverage(groups: readonly ProgressGroup[], average: number): { center: number; groups: ProgressGroup[] } {
  const center = Math.round(average * 10);
  return {
    center: center / 10,
    groups: groups.filter((g) => {
      if (g.key === MERGED_HIGH_KEY) {
        return center + SHOWN_NEAR_TENTHS >= Math.round(MERGED_HIGH_FROM * 10);
      }
      const tier = Number(g.key);
      return Number.isFinite(tier) && Math.abs(Math.round(tier * 10) - center) <= SHOWN_NEAR_TENTHS;
    }),
  };
}

/** 내 평균보다 이만큼 넘게 높은 구간부터 "멀리 있는 높은 구간"으로 본다(접기 기준). */
const FOLD_ABOVE = 0.2;

/**
 * 칸 지도 맨 위(높은 난이도부터)에서, 기록이 하나도 없고 내 평균 + 0.2보다 높은 구간이 몇 개 이어지는지 센다(2026-10-27).
 * 이 구간들은 한 줄로 접어 둔다(눌러서 펼침). 처음으로 조건이 깨지는 구간에서 멈추므로 중간의 구간은 접지 않는다.
 * 합쳐진 `6.5 이상` 줄은 6.5를 그 줄의 기준으로 본다. 2개 미만이면 접어도 이득이 없어 0을 돌려준다.
 * 소수 비교는 100배 한 정수로 한다(weakestGroupNear와 같은 이유).
 */
export function emptyHighCount(groups: readonly ProgressGroup[], average: number): number {
  const limit = Math.round((average + FOLD_ABOVE) * 100);
  let count = 0;
  for (const g of groups) {
    const tier = g.key === MERGED_HIGH_KEY ? MERGED_HIGH_FROM : Number(g.key);
    if (!Number.isFinite(tier) || g.recorded > 0 || Math.round(tier * 100) <= limit) {
      break;
    }
    count += 1;
  }
  return count >= 2 ? count : 0;
}

/**
 * 칸 지도의 색 진하기(퍼센트). 많이 채울수록 배경(4→24%)과 테두리(18→63%)가 진해진다.
 * 색 값은 컴포넌트가 CSS 변수에 이 퍼센트만 섞어서 만든다.
 */
export function tileTint(recorded: number, total: number): { fill: number; line: number } {
  const ratio = total > 0 ? Math.min(1, recorded / total) : 0;
  return { fill: Math.round(4 + ratio * 20), line: Math.round(18 + ratio * 45) };
}

/** 난이도 행 색에 쓰는 단계: S 이상만 색이 있다(S 미만 A/B/C와 기록 없음은 색이 없다). */
export type FullStage = Extract<AchievementStage, "S" | "S+" | "SS" | "FC" | "EXC">;

/**
 * 전곡 완료 난이도 색(D85): 그 난이도의 모든 채보에 기록이 있을 때만, 그 채보들 중 **가장 낮은 단계**를 돌려준다.
 * 단계는 새로 판정하지 않고 서버가 센 단계별 개수(exc/fc/ss/sPlus/s/belowS)를 낮은 단계부터 훑어 처음 0이 아닌 단계를 고른다
 * (달성률→단계 판정은 stage.ts의 achievementStage와 서버가 이미 했다. 순서는 STAGE_ORDER 재사용).
 * 아래 중 하나면 null이다(색·막대·글자 없음): 채보가 없다 / 기록 없는 채보가 있다 / S 미만(A/B/C)이 하나라도 있다 / 개수가 맞지 않는다.
 */
export function lowestFullStage(g: Pick<ProgressGroup, "total" | "recorded" | "exc" | "fc" | "ss" | "sPlus" | "s" | "belowS">): FullStage | null {
  if (g.total <= 0 || g.recorded < g.total || g.belowS > 0) {
    return null;
  }
  const counts: Record<FullStage, number> = { S: g.s, "S+": g.sPlus, SS: g.ss, FC: g.fc, EXC: g.exc };
  if (counts.S + counts["S+"] + counts.SS + counts.FC + counts.EXC !== g.total) {
    return null;
  }
  return STAGE_ORDER.find((stage): stage is FullStage => stage in counts && counts[stage as FullStage] > 0) ?? null;
}
