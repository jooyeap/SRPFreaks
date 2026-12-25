import { describe, expect, it } from "vitest";
import { fitScale, pickSpaced, toRatio } from "@/lib/line-plot";

describe("fitScale (세로축을 값에 맞추기)", () => {
  it("81.2~93.6: 위아래 8%씩 여유, 5 단위 안내선", () => {
    const s = fitScale([93.6, 81.2, 85.8], { minPad: 3, max: 100 });
    // 폭 12.4의 8% = 0.992
    expect(s.lo).toBeCloseTo(80.208, 3);
    expect(s.hi).toBeCloseTo(94.592, 3);
    expect(s.ticks).toEqual([85, 90]);
  });

  it("낮은 평균도 잘리지 않는다 (12.5~99.0)", () => {
    const s = fitScale([12.5, 99], { minPad: 3, max: 100 });
    expect(s.lo).toBeLessThan(12.5);
    expect(s.hi).toBe(100); // 달성률 축은 100을 넘지 않는다
    expect(s.ticks).toEqual([50, 100]);
  });

  it("값이 하나거나 모두 같으면 minPad만큼 벌린다", () => {
    expect(fitScale([90], { minPad: 3, max: 100 })).toEqual({ lo: 87, hi: 93, ticks: [88, 90, 92] });
    expect(fitScale([100, 100], { minPad: 3, max: 100 })).toMatchObject({ lo: 97, hi: 100 });
  });

  it("레이팅처럼 큰 수도 안내선이 네 개를 넘지 않는다", () => {
    const s = fitScale([8798.88, 9080.98], { minPad: 50 });
    expect(s.ticks).toEqual([8800, 8900, 9000, 9100]);
  });
});

describe("toRatio", () => {
  it("범위 안의 위치를 0~1로 바꾼다", () => {
    expect(toRatio(85, { lo: 80, hi: 100 })).toBe(0.25);
    expect(toRatio(85, { lo: 85, hi: 85 })).toBe(0.5);
  });
});

describe("pickSpaced (겹치지 않는 자리 고르기)", () => {
  const even = (n: number) => Array.from({ length: n }, (_, i) => i / (n - 1));

  it("난이도 25개여도 서로 gap 이상 떨어지고, 처음과 마지막은 남는다", () => {
    const xs = even(25);
    const picked = pickSpaced(xs, 0.14);
    expect(picked[0]).toBe(0);
    expect(picked.at(-1)).toBe(24);
    for (let i = 1; i < picked.length; i++) expect(xs[picked[i]] - xs[picked[i - 1]]).toBeGreaterThanOrEqual(0.14);
    expect(picked.length).toBeLessThanOrEqual(8);
  });

  it("0개·1개·양 끝이 붙은 경우", () => {
    expect(pickSpaced([], 0.1)).toEqual([]);
    expect(pickSpaced([0.5], 0.1)).toEqual([0]);
    expect(pickSpaced([0.9, 0.95], 0.1)).toEqual([1]);
  });
});
