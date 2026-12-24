import { toHundredths } from "@/lib/format";
import type { AchievementStage } from "@/lib/types";

/**
 * 달성 단계 계산 (기록 입력 화면의 "달성 표시 미리보기"용).
 * 백엔드(AchievementStage.of)와 같은 규칙이다. 단계는 저장하지 않고 달성률과 FC 여부로 계산한다 (D9, D24).
 *
 * 판정 순서: EXC(100.00) -> FC -> SS(95 이상) -> S+(87.50 이상, 이 사이트가 따로 정한 단계, D83) -> S(80 이상) -> A(73 이상) -> B(63 이상) -> C.
 * 기록이 있으면 항상 단계가 하나 있고, 기록이 없을 때(rate가 null)만 null이다.
 * 경계 값은 100배 한 정수(9500 = 95.00)로 비교한다 (소수 오차 방지, format.ts의 toHundredths).
 */
export function achievementStage(rate: number | null | undefined, fullCombo: boolean): AchievementStage | null {
  if (rate === null || rate === undefined) {
    return null;
  }
  const hundredths = toHundredths(rate);
  if (hundredths === null) {
    return null;
  }
  // 문턱은 아래 STAGE_THRESHOLDS 한 곳에만 있다. FC는 달성률로 알 수 없어 EXC 바로 다음에 따로 본다.
  const [exc, ...rest] = STAGE_THRESHOLDS;
  if (hundredths >= exc.hundredths) return exc.stage;
  if (fullCombo) return "FC";
  return rest.find((threshold) => hundredths >= threshold.hundredths)?.stage ?? "C";
}

/**
 * 달성률만으로 알 수 있는 단계의 문턱(높은 단계 -> 낮은 단계, 100배 한 정수: 9500 = 95.00).
 * FC는 달성률로 알 수 없어 여기에 없다. `achievementStage`와 `nextStageGap`이 같은 표를 쓴다(문턱 숫자를 복제하지 않는다).
 */
export const STAGE_THRESHOLDS: readonly { stage: AchievementStage; hundredths: number }[] = [
  { stage: "EXC", hundredths: 10000 },
  { stage: "SS", hundredths: 9500 },
  { stage: "S+", hundredths: 8750 },
  { stage: "S", hundredths: 8000 },
  { stage: "A", hundredths: 7300 },
  { stage: "B", hundredths: 6300 },
];

/**
 * 다음 단계까지 남은 달성률(라이벌 `달성률 격차` 줄, 2026-12-22).
 * 지금 단계는 달성률만으로 정한다(FC 여부는 모른다). 다음 단계는 문턱이 있는 것만 본다(63/73/80/87.50/95/100): FC는 건너뛰므로 SS 다음은 EXC다.
 * 남은 값은 100배 정수끼리 빼서 부동소수점 오차가 없다(87.50 -> 95는 정확히 7.50). 이미 100.00이면, 또는 값이 없으면 null.
 */
export function nextStageGap(rate: number | null | undefined): { from: AchievementStage; to: AchievementStage; remainingHundredths: number } | null {
  if (rate === null || rate === undefined) return null;
  const hundredths = toHundredths(rate);
  if (hundredths === null || hundredths >= STAGE_THRESHOLDS[0].hundredths) return null;
  // 낮은 문턱부터 보며 처음으로 아직 못 넘은 문턱이 다음 단계다. 지금 단계는 그 바로 아래 문턱(없으면 C)
  const ascending = [...STAGE_THRESHOLDS].reverse();
  const nextIndex = ascending.findIndex((threshold) => hundredths < threshold.hundredths);
  const next = ascending[nextIndex];
  const from = nextIndex === 0 ? "C" : ascending[nextIndex - 1].stage;
  return { from, to: next.stage, remainingHundredths: next.hundredths - hundredths };
}

/**
 * 내 기록 카드의 `SS까지 1.88%`: 단계를 알고 있을 때 다음 단계까지 남은 달성률.
 *
 * FC는 SS보다 높은 단계라서 달성률과 상관없이 다음은 EXC다.
 * `nextStageGap`은 FC 여부를 몰라 90.00 FC에 `SS까지`를 돌려주므로 여기서 먼저 거른다.
 * 100.00이면 남은 단계가 없어 null이다.
 */
export function stageGap(rate: number, stage: AchievementStage): { to: AchievementStage; remainingHundredths: number } | null {
  const next = nextStageGap(rate);
  if (next === null || stage !== "FC") return next;
  const [exc] = STAGE_THRESHOLDS;
  return { to: exc.stage, remainingHundredths: exc.hundredths - (toHundredths(rate) ?? 0) };
}

/** 낮은 단계 -> 높은 단계 순서. 단계끼리 높낮이를 비교할 때 쓴다. */
export const STAGE_ORDER: readonly AchievementStage[] = ["C", "B", "A", "S", "S+", "SS", "FC", "EXC"];

/** a가 b보다 높은 단계이면 true. */
export function isHigherStage(a: AchievementStage, b: AchievementStage): boolean {
  return STAGE_ORDER.indexOf(a) > STAGE_ORDER.indexOf(b);
}
