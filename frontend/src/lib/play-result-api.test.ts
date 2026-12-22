import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecordResponse } from "@/lib/records";

const apiFetch = vi.fn();
vi.mock("@/lib/api", () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

import { fetchStartData, fetchTouchedRecords, lookupChartInfo } from "@/lib/play-result-api";

function rec(id: number, chartId: number, rate: number, updatedAt: string, fullCombo = false): RecordResponse {
  return {
    id,
    songDifficultyId: chartId,
    songId: chartId * 10,
    title: `곡${chartId}`,
    part: "GUITAR",
    difficulty: "EXTREME",
    level: 9.2,
    noteOption: "SUPER_RANDOM_PLUS",
    achievementRate: rate,
    fullCombo,
    stage: "S",
    playedAt: null,
    platform: null,
    memo: null,
    createdAt: updatedAt,
    updatedAt,
  };
}

function page(content: RecordResponse[], pageNo: number, totalPages: number) {
  return { content, page: pageNo, size: 50, totalElements: content.length, totalPages };
}

beforeEach(() => {
  apiFetch.mockReset();
});

describe("fetchStartData", () => {
  it("기존 기록 API(페이지네이션)만 쓰고, 여러 페이지를 돌아 채보별 최고와 cursor를 만든다", async () => {
    apiFetch.mockImplementation((path: string, options: { query: { sort: string; page: number; size: number } }) => {
      expect(path).toBe("/records");
      const { sort, page: pageNo, size } = options.query;
      if (sort === "entered") {
        expect(size).toBe(1);
        return Promise.resolve(page([rec(99, 1, 80, "2026-12-22T01:00:00.123Z")], 0, 1));
      }
      // 달성률 높은 순 2페이지: 채보 1은 두 번 나온다(높은 값이 이긴다), 채보 2에는 FC 기록이 하나 있다
      return Promise.resolve(
        pageNo === 0
          ? page([rec(5, 1, 95, "2026-12-01T00:00:00Z"), rec(6, 2, 90, "2026-12-01T00:00:00Z")], 0, 2)
          : page([rec(7, 1, 80, "2026-12-01T00:00:00Z"), rec(8, 2, 70, "2026-12-01T00:00:00Z", true)], 1, 2),
      );
    });
    const data = await fetchStartData();
    expect(data.charts["1"]).toEqual({ rate: 95, fullCombo: false });
    expect(data.charts["2"]).toEqual({ rate: 90, fullCombo: true });
    expect(data.cursor).toEqual({ updatedAt: Date.parse("2026-12-22T01:00:00.123Z"), recordId: 99 });
    // 새 API 없음: 모든 호출이 /records
    expect(apiFetch.mock.calls.every((c) => c[0] === "/records")).toBe(true);
  });

  it("기록이 없으면 cursor는 null이고 채보 표도 비어 있다", async () => {
    apiFetch.mockResolvedValue(page([], 0, 0));
    const data = await fetchStartData();
    expect(data.cursor).toBeNull();
    expect(data.charts).toEqual({});
  });
});

describe("fetchTouchedRecords", () => {
  it("시작 때의 가장 최근 기록을 만나면 거기서 멈춘다(보통 한 페이지)", async () => {
    apiFetch.mockResolvedValue(
      page([rec(103, 1, 91, "2026-12-22T02:00:00Z"), rec(102, 2, 92, "2026-12-22T01:30:00Z"), rec(99, 3, 99, "2026-12-22T01:00:00Z")], 0, 5),
    );
    const out = await fetchTouchedRecords({ updatedAt: Date.parse("2026-12-22T01:00:00Z"), recordId: 99 });
    expect(out.map((r) => r.id)).toEqual([103, 102]);
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });
});

describe("lookupChartInfo", () => {
  it("곡 목록 검색으로 기준 난이도·속성을 찾고, 실패한 채보만 비워 둔다", async () => {
    apiFetch.mockImplementation((_path: string, options: { query: { q: string } }) => {
      if (options.query.q === "곡1") {
        return Promise.resolve({ content: [{ songDifficultyId: 1, tier: 5.7, patternType: "단일" }], page: 0, size: 50, totalElements: 1, totalPages: 1 });
      }
      return Promise.reject(new Error("끊김"));
    });
    const out = await lookupChartInfo([
      { chartId: 1, title: "곡1" },
      { chartId: 2, title: "곡2" },
    ]);
    expect(out["1"]).toEqual({ tier: 5.7, pattern: "단일" });
    expect(out["2"]).toBeUndefined();
  });
});
