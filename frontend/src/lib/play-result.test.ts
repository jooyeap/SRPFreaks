import { describe, expect, it } from "vitest";
import type { PlayerTierResponse, SkillEntryResponse, SkillResponse } from "@/lib/api-types";
import {
  buildSettlement,
  buildStartSnapshot,
  countImproved,
  elapsedMinutes,
  formatElapsed,
  formatSigned,
  formatTotalScore,
  groupByMonth,
  hasUpdates,
  isAfterCursor,
  round2,
  tierWentUp,
  totalDelta,
  weekdayOf,
  type PlaySettlement,
  type PlayStartSnapshot,
  type TouchedRecord,
} from "@/lib/play-result";

// 직접 계산한 예시값으로 검사한다(수식을 다시 계산하지 않는다: 서버가 준 점수의 전후 차이만 쓴다).

const GOLD: PlayerTierResponse = { key: "GOLD", displayName: "Gold", minScore: 9000, nextDisplayName: "Rainbow", nextMinScore: 10000 };
const RAINBOW: PlayerTierResponse = { key: "RAINBOW", displayName: "Rainbow", minScore: 10000, nextDisplayName: null, nextMinScore: null };

function entry(id: number, score: number, tier: number, pattern: string | null): SkillEntryResponse {
  return {
    rank: 1,
    songDifficultyId: id,
    songId: id * 10,
    title: `곡${id}`,
    part: "BASS",
    difficulty: "MASTER",
    level: 9.4,
    tier,
    pattern,
    achievementRate: 90,
    fullCombo: false,
    stage: "S+",
    ratingConstant: 13.5,
    value: score / 20,
    score,
  };
}

function skill(total: number, tier: PlayerTierResponse, single: SkillEntryResponse[], other: SkillEntryResponse[] = []): SkillResponse {
  return {
    noteOption: "SUPER_RANDOM_PLUS",
    totalScore: total,
    singleScore: total,
    otherScore: 0,
    tier,
    singleLimit: 15,
    otherLimit: 25,
    single,
    other,
  };
}

function record(id: number, chartId: number, rate: number, over: Partial<TouchedRecord> = {}): TouchedRecord {
  return {
    id,
    updatedAt: 2_000 + id,
    songDifficultyId: chartId,
    songId: chartId * 10,
    title: `곡${chartId}`,
    part: "BASS",
    difficulty: "MASTER",
    level: 9.4,
    achievementRate: rate,
    fullCombo: false,
    ...over,
  };
}

/** 시작: 합계 9864.14(Gold). 채보 2는 목록에 점수 40.00으로 있었고, 채보 3은 50.00, 채보 5는 시작 전 최고 90.00. */
function snapshot(over: Partial<PlayStartSnapshot> = {}): PlayStartSnapshot {
  return buildStartSnapshot({
    userId: 7,
    startedAt: 1_000,
    skill: skill(9864.14, GOLD, [entry(2, 40, 5.7, "단일"), entry(3, 50, 5.6, "이중")]),
    charts: {
      "2": { rate: 84.2, fullCombo: false },
      "3": { rate: 95.8, fullCombo: false },
      "5": { rate: 90, fullCombo: false },
    },
    cursor: { updatedAt: 1_500, recordId: 100 },
    ...over,
  });
}

describe("buildStartSnapshot", () => {
  it("서버 값만 담는다: 합계·티어·채보별 최고·상위 목록 점수", () => {
    const s = snapshot();
    expect(s.totalScore).toBe(9864.14);
    expect(s.tier.key).toBe("GOLD");
    expect(s.scores).toEqual({ "2": 40, "3": 50 });
    expect(s.charts["2"]).toEqual({ rate: 84.2, fullCombo: false });
  });

  it("곡명·이메일·토큰이 들어가지 않는다(채보 번호와 숫자만)", () => {
    const text = JSON.stringify(snapshot());
    expect(text).not.toContain("곡");
    expect(text).not.toMatch(/email|token|title/i);
  });
});

describe("총점 차이", () => {
  it("9864.14 → 9876.54 = +12.40 (부동소수 오차 없이 소수 둘째 자리)", () => {
    expect(totalDelta(snapshot(), 9876.54)).toBe(12.4);
    expect(round2(9876.54 - 9864.14)).toBe(12.4);
  });
  it("변화 없음은 0, 내려가면 음수", () => {
    expect(totalDelta(snapshot(), 9864.14)).toBe(0);
    expect(totalDelta(snapshot(), 9860.14)).toBe(-4);
  });
});

describe("isAfterCursor", () => {
  const cursor = { updatedAt: 1_500, recordId: 100 };
  it("더 늦게 입력된 기록만 시작 이후로 센다", () => {
    expect(isAfterCursor({ id: 101, updatedAt: 1_501 }, cursor)).toBe(true);
    expect(isAfterCursor({ id: 99, updatedAt: 1_499 }, cursor)).toBe(false);
  });
  it("같은 시각이면 시작 때의 그 기록 자신은 제외하고 다른 기록은 센다", () => {
    expect(isAfterCursor({ id: 100, updatedAt: 1_500 }, cursor)).toBe(false);
    expect(isAfterCursor({ id: 101, updatedAt: 1_500 }, cursor)).toBe(true);
  });
  it("기록이 하나도 없던 사용자(cursor 없음)는 모든 기록이 시작 이후다", () => {
    expect(isAfterCursor({ id: 1, updatedAt: 1 }, null)).toBe(true);
  });
});

describe("buildSettlement", () => {
  // 종료: 합계 9876.54. 채보 1은 새로 목록에 들어와 7.02, 채보 2는 40.00 → 45.38, 채보 3은 그대로 50.00.
  const end = skill(9876.54, GOLD, [entry(1, 7.02, 5.7, "단일"), entry(2, 45.38, 5.7, "단일"), entry(3, 50, 5.6, "이중")]);
  const touched: TouchedRecord[] = [
    record(105, 1, 95.1), // 시작 전 기록 없음? 아래에서 시작 전 87.50으로 바꾼 스냅샷을 쓴다
    record(104, 2, 93.12),
    record(103, 3, 95.8),
  ];
  const snap = snapshot({
    charts: { "1": { rate: 87.5, fullCombo: false }, "2": { rate: 84.2, fullCombo: false }, "3": { rate: 95.8, fullCombo: false } },
  });
  const result = buildSettlement({ snapshot: snap, endedAt: 1_000 + 52 * 60_000, endSkill: end, touched, lookup: {} });
  const byId = (id: number) => result.rows.find((r) => r.chartId === id)!;

  it("합계 변화와 시작·종료 총점, 티어 전후", () => {
    expect(result.delta).toBe(12.4);
    expect(result.startTotal).toBe(9864.14);
    expect(result.endTotal).toBe(9876.54);
    expect(result.startTier.key).toBe("GOLD");
    expect(result.endTier.key).toBe("GOLD");
  });

  it("달성률 변화: 87.50 → 95.10 = +7.60, 84.20 → 93.12 = +8.92", () => {
    expect(byId(1).rateDelta).toBe(7.6);
    expect(byId(1).status).toBe("improved");
    expect(byId(2).rateDelta).toBe(8.92);
  });

  it("상위 진입: 시작 목록에 없던 채보가 끝에 들어와 있으면 진입이고, 증감은 그 곡 점수 전체", () => {
    expect(byId(1).entered).toBe(true);
    expect(byId(1).ratingDelta).toBe(7.02);
    expect(byId(2).entered).toBe(false);
    expect(result.enteredCount).toBe(1);
  });

  it("레이팅 증감: 시작 목록 점수와 종료 점수의 차이 (45.38 − 40.00 = 5.38)", () => {
    expect(byId(2).ratingDelta).toBe(5.38);
  });

  it("변화 없음: 같은 달성률을 다시 친 곡은 unchanged, 레이팅 0.00", () => {
    expect(byId(3).status).toBe("unchanged");
    expect(byId(3).rateDelta).toBe(0);
    expect(byId(3).ratingDelta).toBe(0);
  });

  it("갱신 곡 수는 변화 없음을 세지 않는다", () => {
    expect(result.improvedCount).toBe(2);
    expect(countImproved(snap, touched)).toBe(2);
  });

  it("줄 순서: 갱신된 줄이 레이팅 증감 큰 순, 변화 없음은 맨 아래", () => {
    expect(result.rows.map((r) => r.chartId)).toEqual([1, 2, 3]);
  });

  it("기록 목록에 저장하는 값에는 곡명(표시용)만 있고 이메일·토큰은 없다", () => {
    const text = JSON.stringify(result);
    expect(text).toContain("곡1");
    expect(text).not.toMatch(/email|token/i);
  });
});

describe("buildSettlement: 특수한 줄", () => {
  const end = skill(9864.14, GOLD, [entry(2, 40, 5.7, "단일"), entry(3, 50, 5.6, "이중")]);

  it("첫 기록: 시작 전 기록이 없으면 first, 달성률 변화는 null", () => {
    const r = buildSettlement({
      snapshot: snapshot(),
      endedAt: 9,
      endSkill: end,
      touched: [record(120, 9, 91.25)],
      lookup: { "9": { tier: 5.5, pattern: "단일" } },
    });
    const row = r.rows[0];
    expect(row.status).toBe("first");
    expect(row.startRate).toBeNull();
    expect(row.rateDelta).toBeNull();
    expect(row.rated).toBe(true);
    // 서열표 기준 난이도·속성이 있어도 목록에 들어가지 못했으면 증감은 0.00
    expect(row.ratingDelta).toBe(0);
    expect(row.entered).toBe(false);
    expect(r.improvedCount).toBe(1);
  });

  it("레이팅 비대상: 기준 난이도가 없으면(미정) 레이팅 칸은 null(제외)", () => {
    const r = buildSettlement({
      snapshot: snapshot(),
      endedAt: 9,
      endSkill: end,
      touched: [record(120, 9, 91.25)],
      lookup: { "9": { tier: null, pattern: "단일" } },
    });
    expect(r.rows[0].rated).toBe(false);
    expect(r.rows[0].ratingDelta).toBeNull();
  });

  it("레이팅 비대상: 속성이 `레이팅 제외`이거나 서열표에서 못 찾으면 제외", () => {
    const excluded = buildSettlement({
      snapshot: snapshot(),
      endedAt: 9,
      endSkill: end,
      touched: [record(120, 9, 91.25)],
      lookup: { "9": { tier: 5.5, pattern: "레이팅 제외" } },
    });
    expect(excluded.rows[0].ratingDelta).toBeNull();
    const missing = buildSettlement({ snapshot: snapshot(), endedAt: 9, endSkill: end, touched: [record(120, 9, 91.25)], lookup: {} });
    expect(missing.rows[0].rated).toBe(false);
    expect(missing.rows[0].tier).toBeNull();
  });

  it("시작 전 최고보다 낮게 친 기록은 변화 없음이고 최고 기록은 그대로다(90.00 → 70.00 입력)", () => {
    const r = buildSettlement({
      snapshot: snapshot(),
      endedAt: 9,
      endSkill: end,
      touched: [record(130, 5, 70)],
      lookup: {},
    });
    expect(r.rows[0].status).toBe("unchanged");
    expect(r.rows[0].endRate).toBe(90);
    expect(r.rows[0].rateDelta).toBe(0);
    expect(hasUpdates(r)).toBe(false);
  });

  it("같은 달성률에서 풀콤보를 달성하면 갱신(달성률 변화 0.00)", () => {
    const r = buildSettlement({
      snapshot: snapshot(),
      endedAt: 9,
      endSkill: end,
      touched: [record(131, 3, 95.8, { fullCombo: true })],
      lookup: {},
    });
    expect(r.rows[0].status).toBe("improved");
    expect(r.rows[0].rateDelta).toBe(0);
    expect(r.rows[0].endFullCombo).toBe(true);
  });

  it("같은 채보를 여러 번 저장하면 가장 높은 값 하나만 센다", () => {
    const r = buildSettlement({
      snapshot: snapshot(),
      endedAt: 9,
      endSkill: end,
      touched: [record(142, 2, 88), record(141, 2, 91), record(140, 2, 86)],
      lookup: {},
    });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].endRate).toBe(91);
    expect(r.rows[0].rateDelta).toBe(6.8); // 91.00 − 84.20
  });

  it("시작 전에 입력된 기록(커서 이하)은 세지 않는다", () => {
    const r = buildSettlement({
      snapshot: snapshot(),
      endedAt: 9,
      endSkill: end,
      touched: [record(100, 2, 99, { updatedAt: 1_500 }), record(50, 3, 99, { updatedAt: 900 })],
      lookup: {},
    });
    expect(r.rows).toHaveLength(0);
    expect(hasUpdates(r)).toBe(false);
  });

  it("기록이 하나도 없으면 갱신 없음", () => {
    const r = buildSettlement({ snapshot: snapshot(), endedAt: 9, endSkill: end, touched: [], lookup: {} });
    expect(r.improvedCount).toBe(0);
    expect(hasUpdates(r)).toBe(false);
  });
});

describe("tierWentUp", () => {
  const base = { startTier: GOLD, endTier: GOLD };
  it("티어가 올랐을 때만 true", () => {
    expect(tierWentUp(base)).toBe(false);
    expect(tierWentUp({ startTier: GOLD, endTier: RAINBOW })).toBe(true);
    expect(tierWentUp({ startTier: RAINBOW, endTier: GOLD })).toBe(false);
  });
});

describe("표기 함수", () => {
  it("경과 시간 h:mm:ss", () => {
    expect(formatElapsed(52 * 60_000 + 10_000)).toBe("0:52:10");
    expect(formatElapsed(3_600_000 + 5_000)).toBe("1:00:05");
    expect(formatElapsed(-5)).toBe("0:00:00");
  });
  it("분: 반올림, 최소 1분", () => {
    expect(elapsedMinutes(0, 52 * 60_000)).toBe(52);
    expect(elapsedMinutes(0, 10_000)).toBe(1);
  });
  it("총점은 쉼표와 소수 둘째 자리, 증감은 부호 글자", () => {
    expect(formatTotalScore(9876.54)).toBe("9,876.54");
    expect(formatTotalScore(304)).toBe("304.00");
    expect(formatSigned(12.4)).toBe("+12.40");
    expect(formatSigned(-1.25)).toBe("-1.25");
    expect(formatSigned(0)).toBe("0.00");
  });
});

describe("월별 묶음", () => {
  function item(startedIso: string, delta: number): PlaySettlement {
    const startedAt = new Date(startedIso).getTime();
    return {
      version: 1,
      startedAt,
      endedAt: startedAt + 60_000,
      startTotal: 100,
      endTotal: 100 + delta,
      delta,
      startTier: GOLD,
      endTier: GOLD,
      improvedCount: 1,
      enteredCount: 0,
      rows: [],
    };
  }

  it("월마다 횟수와 합계 변화를 누적하고, 월과 줄 모두 최근 것이 위다", () => {
    const groups = groupByMonth([
      item("2026-11-30T21:00:00+09:00", 5),
      item("2026-12-19T21:00:00+09:00", 20.1),
      item("2026-12-22T21:00:00+09:00", 12.4),
    ]);
    expect(groups.map((g) => g.monthKey)).toEqual(["2026-12", "2026-11"]);
    expect(groups[0].count).toBe(2);
    expect(groups[0].totalDelta).toBe(32.5);
    expect(groups[0].items.map((i) => i.delta)).toEqual([12.4, 20.1]);
    expect(groups[1].count).toBe(1);
  });

  it("월 경계는 오전 5시 기준 하루를 따른다(12월 1일 새벽 3시 플레이는 11월)", () => {
    const groups = groupByMonth([item("2026-12-01T03:00:00+09:00", 3)]);
    expect(groups[0].monthKey).toBe("2026-11");
  });

  it("요일은 날짜 글자의 달력 요일이다(2026-12-22 = 화)", () => {
    expect(weekdayOf("2026-12-22")).toBe(2);
    expect(weekdayOf("2026-12-19")).toBe(6);
  });
});
