import { describe, expect, it } from "vitest";
import { chartTier, chartTierStart } from "@/lib/chart-tier";
import { NEXT_SEASON_CHART_COUNT, nextSeasonChartScore, nextSeasonGuideRows } from "@/lib/next-season-guide";

// 손계산: T 6.0이면 R = 15, 기본 만점 = 15 × 12.8 = 192. 서버의 NextSeasonRatingRulesTest와 같은 규칙이다
describe("다음 시즌 점수표의 곡 점수", () => {
  it.each([
    [60, 95, 245], // 192 + 45 + 3 + 3 + 2
    [60, 90, 228], // 192 + 30 + 6
    [60, 85, 210], // 192 + 15 + 3
    [60, 80, 195], // 192 + 3
    [60, 75, 180], // 192 × 75/80
    [60, 70, 162], // 192 × 70/80 − 6
    [70, 95, 309], // 256 + 53
    [50, 70, 50], // 64 × 70/80 − 6
    [49, 70, 38.8], // 51.2 × 70/80 − 6
  ])("난이도 %i(0.1 단위), %f%% -> %f", (tenths, rate, score) => {
    expect(nextSeasonChartScore(tenths, rate)).toBeCloseTo(score, 9);
  });

  it("보상은 경계부터 붙고, 73% 미만은 감점, 0점 아래로 내려가지 않는다", () => {
    expect(nextSeasonChartScore(60, 87.5) - nextSeasonChartScore(60, 87.49)).toBeCloseTo(3.03, 9);
    expect(nextSeasonChartScore(60, 73)).toBeCloseTo(175.2, 9);
    expect(nextSeasonChartScore(60, 72.99)).toBeCloseTo(169.176, 9);
    expect(nextSeasonChartScore(49, 1)).toBe(0);
  });

  it("표는 22줄이고 반올림한 정수를 보인다", () => {
    const rows = nextSeasonGuideRows();
    expect(rows).toHaveLength(22);
    expect(rows.find((r) => r.tier === "6.0")).toEqual({
      tier: "6.0",
      constant: "15",
      cells: [70, 75, 80, 85, 90, 95].map((rate, i) => ({ rate, score: [162, 180, 195, 210, 228, 245][i] })),
    });
    expect(rows.at(-1)?.cells[0].score).toBe(39);
  });
});

describe("곡 점수의 티어 색 기준 (÷ 50)", () => {
  it("구간 시작점은 플레이어 티어 최소 점수 ÷ 50이고, 기본값은 지금 시즌의 ÷ 40 그대로다", () => {
    expect(chartTierStart(10000, NEXT_SEASON_CHART_COUNT)).toBe(200);
    expect(chartTierStart(10000)).toBe(250);
    expect(chartTier(200).key).toBe("GOLD");
  });

  it.each([
    [199.99, "IRIDESCENT"],
    [200, "SIX_FINGERS"],
    [209.99, "SIX_FINGERS"],
    [210, "MUTANT"],
    [229.99, "ALIEN"],
    [230, "HSB"],
  ])("%f점 -> %s", (score, key) => {
    expect(chartTier(score, NEXT_SEASON_CHART_COUNT).key).toBe(key);
  });

  it.each([
    [60, 80, "IRIDESCENT"],
    [55, 80, "RED_GRADIENT"],
    [65, 75, "MUTANT"],
    [60, 85, "MUTANT"],
    [60, 75, "RAINBOW_GRADIENT"],
  ])("시안과 같은 칸 색: 난이도 %i, %i%% -> %s", (tenths, rate, key) => {
    expect(chartTier(nextSeasonChartScore(tenths, rate), NEXT_SEASON_CHART_COUNT).key).toBe(key);
  });
});
