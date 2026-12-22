import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { BandSummary } from "@/lib/chart-stats";
import {
  bandBarMarks,
  bandBounds,
  bandOfScore,
  bandQuery,
  bandRangeText,
  parseBand,
  SCATTER_BOUNDARIES,
  scatterX,
  scatterY,
  scatterYRange,
} from "@/lib/chart-stats-bands";
import { PLAYER_TIER_MINS } from "@/lib/chart-tier";
import { tierGroupRange } from "@/lib/folder-distribution";

const BACKEND = resolve(__dirname, "../../../backend/src/main");

function row(over: Partial<BandSummary> = {}): BandSummary {
  return { band: "mid", players: 8, avgRate: 92, medianRate: 92.4, minRate: 90, maxRate: 96, ...over };
}

describe("플레이어 구간 경계 (프론트·백엔드 같은 정의)", () => {
  it("경계는 티어 표에서 읽는다: 중 = 7,000~, 고 = 10,000~ (손계산: Bronze 7000, Iridescent 다음 6 Fingers 10000)", () => {
    expect(bandBounds()).toEqual({ midMin: 7000, highMin: 10000, highTop: 12000 });
    expect(bandRangeText("low")).toBe("~7,000");
    expect(bandRangeText("mid")).toBe("7,000~10,000");
    expect(bandRangeText("high")).toBe("10,000~");
  });

  it("서버 PlayerBand가 읽는 두 기준 티어(BRONZE, IRIDESCENT)가 프론트 티어군 경계(tierGroupRange)와 같다", () => {
    const java = readFileSync(resolve(BACKEND, "java/com/srpfreaks/backend/service/PlayerBand.java"), "utf8");
    const first = /MID_FIRST_TIER_KEY = "([A-Z_]+)"/.exec(java)?.[1];
    const last = /MID_LAST_TIER_KEY = "([A-Z_]+)"/.exec(java)?.[1];
    const mid = tierGroupRange("mid");
    expect(first).toBe(PLAYER_TIER_MINS[mid.from].key);
    expect(last).toBe(PLAYER_TIER_MINS[mid.to].key);
    // 고 구간은 마지막 중 티어의 다음 티어부터다(서버: Iridescent 다음 티어의 시작 점수)
    expect(PLAYER_TIER_MINS[tierGroupRange("high").from]).toBe(PLAYER_TIER_MINS[mid.to + 1]);
  });

  it("DB 시드(Flyway)의 두 경계 티어의 시작 점수가 프론트 티어 표와 같다(BRONZE, Iridescent 다음 티어)", () => {
    const sql = ["V1__init_schema.sql", "V10__split_top_player_tier.sql", "V23__split_top_player_tier_six_fingers.sql"]
      .map((file) => readFileSync(resolve(BACKEND, "resources/db/migration", file), "utf8"))
      .join("\n");
    const seeded = new Map<string, number>();
    for (const match of sql.matchAll(/\(\s*'([A-Z_]+)'\s*,\s*'[^']*'\s*,\s*(\d+)\s*,\s*\d+\s*\)/g)) {
      seeded.set(match[1], Number(match[2]));
    }
    const { midMin, highMin } = bandBounds();
    expect(seeded.get(PLAYER_TIER_MINS[tierGroupRange("mid").from].key)).toBe(midMin);
    expect(seeded.get(PLAYER_TIER_MINS[tierGroupRange("high").from].key)).toBe(highMin);
  });
});

describe("구간 판정", () => {
  it("총점 6,999 / 6,999.99 / 7,000 / 9,999.99 / 10,000이 갈린다(서버와 같이 소수는 버린다)", () => {
    expect(bandOfScore(0)).toBe("low");
    expect(bandOfScore(6999)).toBe("low");
    expect(bandOfScore(6999.99)).toBe("low");
    expect(bandOfScore(7000)).toBe("mid");
    expect(bandOfScore(9999.99)).toBe("mid");
    expect(bandOfScore(10000)).toBe("high");
    expect(bandOfScore(11500.5)).toBe("high");
  });

  it("주소의 band는 low|mid|high만 받고 이상한 값은 null(전체)이다", () => {
    expect(parseBand("low")).toBe("low");
    expect(parseBand("mid")).toBe("mid");
    expect(parseBand("high")).toBe("high");
    for (const bad of [null, "", "LOW", "all", "1; DROP", "mid,high", "constructor"]) {
      expect(parseBand(bad), String(bad)).toBeNull();
    }
  });

  it("band를 바꿔도 다른 쿼리(basis)는 그대로이고 전체는 주소에서 뺀다", () => {
    expect(bandQuery("basis=part", "mid")).toBe("basis=part&band=mid");
    expect(bandQuery("band=low&basis=part", "high")).toBe("band=high&basis=part");
    expect(bandQuery("band=low&basis=part", null)).toBe("basis=part");
    expect(bandQuery("band=low", null)).toBe("");
    expect(bandQuery("band=xyz", "low")).toBe("band=low");   // 이상한 값은 덮어쓴다
  });
});

describe("구간 막대", () => {
  it("축 60~100 기준 손계산: 최저 90 · 최고 96 · 평균 92 → left 75, width 15, 평균 80", () => {
    expect(bandBarMarks(row())).toEqual({ left: 75, width: 15, mean: 80 });
  });

  it("60 미만은 왼쪽 끝에 붙는다", () => {
    expect(bandBarMarks(row({ minRate: 50, maxRate: 100, avgRate: 80 }))).toEqual({ left: 0, width: 100, mean: 50 });
  });

  it("값이 없으면(표본 부족) 막대가 없다", () => {
    expect(bandBarMarks(row({ avgRate: null, medianRate: null, minRate: null, maxRate: null, players: 2 }))).toBeNull();
  });
});

describe("산점도 좌표", () => {
  it("경계선은 33.33% · 66.67%이고 경계 점수가 그 선 위에 선다(눈금과 구간 경계가 같다)", () => {
    const { midMin, highMin } = bandBounds();
    expect(SCATTER_BOUNDARIES).toEqual([33.33, 66.67]);
    expect(scatterX(midMin)).toBe(33.33);
    expect(scatterX(highMin)).toBe(66.67);
  });

  it("구간 안에서는 점수에 비례한다(손계산)", () => {
    expect(scatterX(0)).toBe(0);
    expect(scatterX(3500)).toBe(16.67);      // 저의 절반: (0 + 0.5) / 3
    expect(scatterX(8500)).toBe(50);         // 중의 절반: (1 + 0.5) / 3
    expect(scatterX(11000)).toBe(83.33);     // 고의 절반(10,000~12,000): (2 + 0.5) / 3
    expect(scatterX(12000)).toBe(100);
    expect(scatterX(15000)).toBe(100);       // 오른쪽 끝에 붙인다
    expect(scatterX(-5)).toBe(0);
  });

  it("바로 아래·위 점수가 경계선 양쪽에 선다", () => {
    expect(scatterX(6999.99)).toBeLessThanOrEqual(33.33);
    expect(scatterX(7000.01)).toBeGreaterThanOrEqual(33.33);
    expect(bandOfScore(6999.99)).toBe("low");
    expect(bandOfScore(7000)).toBe("mid");
  });

  it("세로 범위: 위는 100, 아래는 최저를 10 단위로 내림하되 80 기준선이 보이게 70 이하", () => {
    expect(scatterYRange([])).toEqual({ min: 60, max: 100 });
    expect(scatterYRange([{ score: 1, rate: 91 }])).toEqual({ min: 70, max: 100 });
    expect(scatterYRange([{ score: 1, rate: 52 }])).toEqual({ min: 50, max: 100 });
    // 위(0) ~ 아래(100) %: 범위 70~100에서 95 = 5/30 = 16.67, 80 = 20/30 = 66.67
    expect(scatterY(95, { min: 70, max: 100 })).toBe(16.67);
    expect(scatterY(80, { min: 70, max: 100 })).toBe(66.67);
  });
});
