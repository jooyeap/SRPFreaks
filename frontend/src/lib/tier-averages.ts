import type { TierGroupResponse } from "@/lib/api-types";
import { fitScale, pickSpaced, toRatio, type PlotScale } from "@/lib/line-plot";

/** 난이도 하나의 내 평균. 기록이 없는 난이도는 null이다(0이 아니다) */
export interface TierAverage {
  tier: number;
  average: number | null;
}

/**
 * 난이도별 내 평균(기록 있는 채보만, 서버가 준 averageRecorded 그대로). 쉬운 난이도부터.
 * 기록이 있는 가장 낮은 난이도부터 가장 높은 난이도까지만 남긴다: 양 끝의 빈 난이도가 그래프를 눌러 좁히지 않게 한다.
 * 사이에 낀 빈 난이도는 null로 남겨 그래프에 자리가 비어 보인다.
 */
export function tierAverages(groups: readonly TierGroupResponse[]): TierAverage[] {
  const all = groups
    .flatMap((g) => (g.tier !== null && g.total > 0 ? [{ tier: g.tier, average: g.recorded > 0 ? g.averageRecorded : null }] : []))
    .sort((a, b) => a.tier - b.tier);
  const hasRecord = all.map((t) => t.average !== null);
  const first = hasRecord.indexOf(true);
  return first < 0 ? [] : all.slice(first, hasRecord.lastIndexOf(true) + 1);
}

/** 가로축 글자·값 글자 사이의 최소 간격(그래프 폭 대비). 280px 화면에서도 글자가 겹치지 않는 값이다 */
const X_LABEL_GAP = 0.14;
const VALUE_GAP = 0.2;

export interface TierAveragePlot {
  scale: PlotScale;
  points: { tier: number; average: number; x: number; y: number; showValue: boolean }[];
  /** 이어서 기록이 있는 난이도끼리만 잇는다. 빈 난이도에서 선이 끊긴다 */
  runs: { x: number; y: number }[][];
  xLabels: { tier: number; x: number }[];
}

export function tierAveragePlot(items: readonly TierAverage[]): TierAveragePlot | null {
  const values = items.flatMap((t) => (t.average === null ? [] : [t.average]));
  if (values.length === 0) return null;
  const scale = fitScale(values, { minPad: 3, max: 100 });
  const xs = items.map((_, i) => (items.length === 1 ? 0.5 : i / (items.length - 1)));

  const points: TierAveragePlot["points"] = [];
  const runs: TierAveragePlot["runs"] = [];
  let open = false;
  items.forEach((item, i) => {
    if (item.average === null) {
      open = false;
      return;
    }
    const at = { x: xs[i], y: toRatio(item.average, scale) };
    points.push({ tier: item.tier, average: item.average, ...at, showValue: false });
    if (open) runs[runs.length - 1].push(at);
    else runs.push([at]);
    open = true;
  });

  // 값은 처음 · 가운데에 가장 가까운 점 · 마지막만 적는다. 가운데가 양 끝과 붙으면 적지 않는다
  const middle = points.reduce((best, p) => (Math.abs(p.x - 0.5) < Math.abs(best.x - 0.5) ? p : best), points[0]);
  const labelled = [...new Set([points[0], middle, points[points.length - 1]])];
  for (const i of pickSpaced(labelled.map((p) => p.x), VALUE_GAP)) labelled[i].showValue = true;

  return {
    scale,
    points,
    runs: runs.filter((run) => run.length > 1),
    xLabels: pickSpaced(xs, X_LABEL_GAP).map((i) => ({ tier: items[i].tier, x: xs[i] })),
  };
}
