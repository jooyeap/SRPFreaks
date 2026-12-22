import { beforeEach, describe, expect, it } from "vitest";
import type { PlayerTierResponse } from "@/lib/api-types";
import { PLAY_LOG_MAX, type PlaySettlement, type PlayStartSnapshot } from "@/lib/play-result";
import {
  PLAY_RESULT_KEY_PREFIX,
  appendLog,
  clearPlayResultData,
  clearStart,
  parseLog,
  parseStart,
  readLog,
  readStart,
  writeStart,
} from "@/lib/play-result-store";

const TIER: PlayerTierResponse = { key: "GOLD", displayName: "Gold", minScore: 9000, nextDisplayName: "Rainbow", nextMinScore: 10000 };

function start(userId: number, startedAt = 1_000): PlayStartSnapshot {
  return { version: 1, userId, startedAt, totalScore: 100, tier: TIER, charts: { "1": { rate: 90, fullCombo: false } }, scores: {}, cursor: null };
}

function settlement(startedAt: number): PlaySettlement {
  return { version: 1, startedAt, endedAt: startedAt + 1, startTotal: 1, endTotal: 2, delta: 1, startTier: TIER, endTier: TIER, improvedCount: 1, enteredCount: 0, rows: [] };
}

beforeEach(() => {
  localStorage.clear();
});

describe("시작 스냅샷 보관", () => {
  it("저장하고 다시 읽는다(새로고침·다른 탭에서도 이어지는 근거)", () => {
    expect(writeStart(start(7))).toBe(true);
    expect(readStart(7)?.totalScore).toBe(100);
  });

  it("사용자별로 키가 나뉜다: 다른 사용자는 읽지 못한다", () => {
    writeStart(start(7));
    expect(readStart(8)).toBeNull();
    expect(localStorage.getItem(`${PLAY_RESULT_KEY_PREFIX}start.7`)).not.toBeNull();
    expect(localStorage.getItem(`${PLAY_RESULT_KEY_PREFIX}start.8`)).toBeNull();
  });

  it("다른 사용자의 값이 키에 잘못 들어 있어도 읽지 않는다", () => {
    localStorage.setItem(`${PLAY_RESULT_KEY_PREFIX}start.8`, JSON.stringify(start(7)));
    expect(readStart(8)).toBeNull();
  });

  it("취소하면 시작 스냅샷만 지우고 결산 기록은 그대로다", () => {
    writeStart(start(7));
    appendLog(7, settlement(5_000));
    clearStart(7);
    expect(readStart(7)).toBeNull();
    expect(readLog(7)).toHaveLength(1);
  });

  it("깨진 값·모양이 다른 값은 없는 것으로 본다", () => {
    expect(parseStart("{깨짐", 7)).toBeNull();
    expect(parseStart(JSON.stringify({ version: 2, userId: 7 }), 7)).toBeNull();
    expect(parseStart(null, 7)).toBeNull();
  });

  it("저장하는 글자에 토큰·이메일이 없다", () => {
    writeStart(start(7));
    expect(localStorage.getItem(`${PLAY_RESULT_KEY_PREFIX}start.7`)).not.toMatch(/token|email|@/i);
  });
});

describe("결산 기록 보관", () => {
  it("최근 30건만 남기고 오래된 것부터 지운다", () => {
    for (let i = 1; i <= PLAY_LOG_MAX + 5; i += 1) {
      appendLog(7, settlement(i * 1_000));
    }
    const log = readLog(7);
    expect(log).toHaveLength(PLAY_LOG_MAX);
    // 새것이 먼저, 가장 오래된 5건(1~5)이 지워졌다
    expect(log[0].startedAt).toBe((PLAY_LOG_MAX + 5) * 1_000);
    expect(log[log.length - 1].startedAt).toBe(6_000);
  });

  it("같은 시작 시각의 결산은 두 번 저장되지 않는다", () => {
    appendLog(7, settlement(1_000));
    appendLog(7, { ...settlement(1_000), delta: 9 });
    expect(readLog(7)).toHaveLength(1);
    expect(readLog(7)[0].delta).toBe(9);
  });

  it("사용자별로 분리된다", () => {
    appendLog(7, settlement(1_000));
    appendLog(8, settlement(2_000));
    appendLog(8, settlement(3_000));
    expect(readLog(7)).toHaveLength(1);
    expect(readLog(8)).toHaveLength(2);
  });

  it("깨진 항목은 걸러 내고 나머지는 읽는다", () => {
    expect(parseLog(JSON.stringify([settlement(1_000), { version: 1 }, 3]))).toHaveLength(1);
    expect(parseLog("{깨짐")).toEqual([]);
  });
});

describe("로그아웃·탈퇴 때 삭제", () => {
  it("이 기능의 키는 사용자 번호와 상관없이 모두 지우고, 다른 키는 건드리지 않는다", () => {
    writeStart(start(7));
    writeStart(start(8));
    appendLog(7, settlement(1_000));
    localStorage.setItem("srp.showJackets", "1");
    clearPlayResultData();
    expect(readStart(7)).toBeNull();
    expect(readStart(8)).toBeNull();
    expect(readLog(7)).toEqual([]);
    expect(localStorage.getItem("srp.showJackets")).toBe("1");
  });
});
