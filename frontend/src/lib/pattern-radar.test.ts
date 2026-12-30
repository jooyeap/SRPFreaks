import { describe, expect, it } from "vitest";
import type { TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import {
  fewestPattern,
  formatPatternAverage,
  patternStats,
  radarGeometry,
  radarRatio,
  tickRatio,
} from "@/lib/pattern-radar";

function entry(id: number, pattern: string | null, rate: number | null): TableEntryResponse {
  return {
    entryId: id,
    songDifficultyId: id,
    songId: id,
    title: `t${id}`,
    addedVersion: null,
    part: "GUITAR",
    difficulty: "MASTER",
    level: 8,
    tierUncertain: false,
    recommend: null,
    recommendUncertain: false,
    pattern,
    patternUncertain: false,
    ratingEnabled: true,
    mine: rate === null ? null : { rate, fullCombo: false, stage: "S" },
  };
}

function group(tier: number | null, entries: TableEntryResponse[]): TierGroupResponse {
  return {
    tier, total: entries.length, recorded: 0, exc: 0, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 0,
    averageRecorded: null, averageWithZero: 0, entries,
  };
}

/** n곡을 평균 avg로 만든다(반반 ±1로 나눠 합계가 정확히 avg × n이 되게 한다). */
function many(start: number, pattern: string, n: number, avg: number): TableEntryResponse[] {
  return Array.from({ length: n }, (_, i) => entry(start + i, pattern, n % 2 === 1 && i === n - 1 ? avg : i % 2 === 0 ? avg + 1 : avg - 1));
}

describe("속성별 평균·곡 수 (D127)", () => {
  it("묶음이 여럿이어도 속성별로 합쳐 기록 있는 채보만 센다", () => {
    const groups = [
      group(8.0, [...many(1, "단일", 20, 92), ...many(100, "복합", 12, 88)]),
      group(7.5, [...many(200, "단일", 14, 92), entry(300, "단일", null)]), // 기록 없는 채보는 곡 수·평균에 안 센다
      group(null, [...many(400, "이중", 14, 80), ...many(500, "삼중", 3, 70)]),
    ];
    const stats = patternStats(groups);
    expect(stats.map((s) => s.key)).toEqual(["단일", "복합(단일)", "복합", "이중", "삼중"]);
    expect(stats[0]).toMatchObject({ played: 34, few: false });
    expect(stats[0].average).toBeCloseTo(92, 5);
    expect(stats[1].played).toBe(0);
    expect(stats[2]).toMatchObject({ played: 12, few: false });
    expect(stats[2].average).toBeCloseTo(88, 5);
    expect(stats[3].played).toBe(14);
    expect(stats[4]).toMatchObject({ played: 3, few: true });
    expect(stats[4].average).toBeCloseTo(70, 5);
  });

  it("복합(단일)은 복합과 따로 세고(D134) 속성 밖 값은 어느 줄에도 넣지 않는다", () => {
    const stats = patternStats([group(8, [entry(1, "복합(단일)", 90), entry(2, "복합", 80), entry(3, "레이팅 제외", 99), entry(4, null, 99)])]);
    expect(stats[1]).toMatchObject({ key: "복합(단일)", played: 1, average: 90 });
    expect(stats[2]).toMatchObject({ key: "복합", played: 1, average: 80 });
    expect(stats.reduce((acc, s) => acc + s.played, 0)).toBe(2);
  });

  it("기록이 하나도 없으면 평균은 null이고 0곡으로 다섯 줄이 나온다", () => {
    expect(patternStats([]).map((s) => [s.played, s.average, s.few])).toEqual(Array.from({ length: 5 }, () => [0, null, true]));
    expect(patternStats([group(8, [entry(1, "단일", null)])])[0]).toMatchObject({ played: 0, average: null });
  });

  it("5곡이 경계다: 4곡은 적음, 5곡은 아님", () => {
    const s = patternStats([group(8, [...many(1, "단일", 4, 90), ...many(10, "복합", 5, 90)])]);
    expect(s[0].few).toBe(true);
    expect(s[2].few).toBe(false);
  });
});

describe("도전 안내 대상", () => {
  it("가장 적게 친 속성이 5곡 미만이면 그 속성이다", () => {
    const stats = patternStats([group(8, [...many(1, "단일", 34, 92), ...many(100, "복합", 22, 88), ...many(200, "이중", 14, 80), ...many(300, "삼중", 3, 70), ...many(400, "복합(단일)", 9, 90)])]);
    expect(fewestPattern(stats)).toMatchObject({ key: "삼중", played: 3 });
  });

  it("곡 수가 같으면 앞 순서, 0곡도 대상이다", () => {
    const stats = patternStats([group(8, many(1, "단일", 10, 90))]);
    expect(fewestPattern(stats)).toMatchObject({ key: "복합(단일)", played: 0 });
  });

  it("모든 속성이 5곡 이상이면 null(안내 숨김)", () => {
    const stats = patternStats([group(8, [...many(1, "단일", 5, 90), ...many(10, "복합", 6, 90), ...many(20, "이중", 7, 90), ...many(30, "삼중", 5, 90), ...many(40, "복합(단일)", 5, 90)])]);
    expect(fewestPattern(stats)).toBeNull();
  });
});

describe("레이더 좌표", () => {
  it("60이 중심, 100이 바깥 원이고 범위 밖은 자른다", () => {
    expect(radarRatio(60)).toBe(0);
    expect(radarRatio(80)).toBeCloseTo(0.5, 10);
    expect(radarRatio(100)).toBe(1);
    expect(radarRatio(45)).toBe(0); // 60 미만은 가운데로(표시만 자른다)
    expect(radarRatio(130)).toBe(1);
    expect(radarRatio(null)).toBe(0);
    expect(radarRatio(Number.NaN)).toBe(0);
    expect([70, 80, 90, 100].map(tickRatio)).toEqual([0.25, 0.5, 0.75, 1]);
  });

  it("꼭짓점: 단일이 맨 위이고 시계 방향으로 복합(단일)·복합·이중·삼중 (D134)", () => {
    const stats = patternStats([group(8, [...many(1, "단일", 6, 100), ...many(10, "복합", 6, 80), ...many(20, "이중", 6, 60), ...many(30, "복합(단일)", 6, 100)])]);
    const g = radarGeometry(stats, 100, 100, 40);
    const at = (key: string) => g.vertices.find((v) => v.key === key)!;
    expect(at("단일").point.x).toBeCloseTo(100, 5);
    expect(at("단일").point.y).toBeCloseTo(60, 5); // 100 -> 반지름 40, 위쪽
    expect(at("복합(단일)").point.x).toBeCloseTo(138.0423, 3); // 40 × cos18°, 오른쪽 위
    expect(at("복합(단일)").point.y).toBeCloseTo(87.6393, 3); // 100 − 40 × sin18°
    expect(at("복합").point.x).toBeCloseTo(111.7557, 3); // 80 -> 반지름 20, 20 × cos54°, 오른쪽 아래
    expect(at("복합").point.y).toBeCloseTo(116.1803, 3);
    expect(at("이중").point.y).toBeCloseTo(100, 5); // 60 -> 중심
    expect(at("삼중").point.x).toBeCloseTo(100, 5); // 기록 없음 -> 중심
    expect(at("삼중").point.y).toBeCloseTo(100, 5);
    expect(at("삼중").hollow).toBe(true);
    expect(at("단일").hollow).toBe(false);
  });

  it("눈금 띠는 70·80·90·100 네 개이고 각각 다섯 점이다", () => {
    const g = radarGeometry(patternStats([]), 100, 100, 40);
    expect(g.rings.map((r) => r.tick)).toEqual([70, 80, 90, 100]);
    expect(g.rings[3].points).toBe("100,60 138.04,87.64 123.51,132.36 76.49,132.36 61.96,87.64");
    expect(g.rings[0].points.split(" ")).toHaveLength(5);
  });

  it("평균 표시는 소수 첫째 자리, 없으면 –", () => {
    expect(formatPatternAverage(92.44)).toBe("92.4");
    expect(formatPatternAverage(null)).toBe("–");
  });
});
