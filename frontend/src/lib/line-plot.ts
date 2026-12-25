/**
 * 작은 선 그래프(components/charts/LinePlot)의 숫자 계산. 화면과 떼어 두어 값을 직접 테스트한다.
 * 위치는 모두 0~1 비율이다: x는 왼쪽 0, y는 아래 0.
 */

export interface PlotScale {
  lo: number;
  hi: number;
  /** 가로 안내선을 그릴 값(범위 안의 딱 떨어지는 수) */
  ticks: number[];
}

const PAD_RATIO = 0.08;
const MAX_TICKS = 4;

/**
 * 세로축 범위를 값에 맞춘다. 위아래로 8%씩 여유를 둬서 낮은 값도 바닥에서 잘리지 않는다.
 * 값이 하나이거나 모두 같으면 minPad만큼 위아래를 벌린다(0으로 나누지 않게).
 * max를 주면 축이 그 값을 넘지 않는다(달성률 100).
 */
export function fitScale(values: readonly number[], { minPad, max }: { minPad: number; max?: number }): PlotScale {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const pad = Math.max((high - low) * PAD_RATIO, high === low ? minPad : 0);
  const lo = low - pad;
  const hi = max === undefined ? high + pad : Math.min(max, high + pad);
  return { lo, hi, ticks: niceTicks(lo, hi) };
}

/** 범위 안에서 1·2·5 × 10ⁿ 간격으로 떨어지는 값. 네 개를 넘지 않는 가장 촘촘한 간격을 쓴다. */
function niceTicks(lo: number, hi: number): number[] {
  for (let unit = 1; ; unit *= 10) {
    for (const base of [1, 2, 5]) {
      const step = unit * base;
      const first = Math.ceil(lo / step);
      const last = Math.floor(hi / step);
      if (last - first < MAX_TICKS) {
        return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => (first + i) * step);
      }
    }
  }
}

export function toRatio(value: number, { lo, hi }: Pick<PlotScale, "lo" | "hi">): number {
  return hi === lo ? 0.5 : (value - lo) / (hi - lo);
}

/**
 * 글자가 겹치지 않게 그릴 자리만 고른다. 첫 번째와 마지막은 항상 남기고, 사이는 앞에서부터 gap 이상 떨어진 것만 둔다.
 * xs는 작은 것부터 온다. 양 끝이 gap보다 가까우면 마지막만 남긴다.
 */
export function pickSpaced(xs: readonly number[], gap: number): number[] {
  if (xs.length === 0) return [];
  const last = xs.length - 1;
  if (last === 0) return [0];
  if (xs[last] - xs[0] < gap) return [last];
  const picked = [0];
  for (let i = 1; i < last; i++) {
    if (xs[i] - xs[picked[picked.length - 1]] >= gap && xs[last] - xs[i] >= gap) picked.push(i);
  }
  return [...picked, last];
}
