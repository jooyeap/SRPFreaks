import { describe, expect, it } from "vitest";
import type { ChartRowResponse, SetlistItemResponse } from "@/lib/api-types";
import { doneCount, formatGoalRange, groupBySong } from "@/lib/setlist";

function item(id: number, done: boolean): SetlistItemResponse {
  return {
    id, songDifficultyId: id, songId: id, title: `곡${id}`, part: "GUITAR", difficulty: "MASTER", level: 9.5, tier: 6, pattern: "단일",
    mine: null, done, createdAt: "2026-10-16T05:00:00Z",
  };
}

describe("doneCount", () => {
  it("완료한 줄만 센다", () => {
    expect(doneCount([])).toBe(0);
    expect(doneCount([item(1, true), item(2, false), item(3, true)])).toBe(2);
  });
});

describe("formatGoalRange", () => {
  it("평균 + 하한 ~ 상한 안의 0.1 단위만 적는다(하한 올림, 상한 내림)", () => {
    expect(formatGoalRange(6.2, -0.6, -0.1)).toBe("5.6~6.1");
    expect(formatGoalRange(5.67, -0.6, -0.1)).toBe("5.1~5.5"); // 5.07~5.57
    expect(formatGoalRange(5.7, 0.1, 0.5)).toBe("5.8~6.2"); // 소수 오차가 있어도 끝 값이 빠지지 않는다
  });

  it("한 칸이면 숫자 하나, 0.1 단위가 하나도 없으면 계산한 값 그대로", () => {
    expect(formatGoalRange(5.67, 0, 0.1)).toBe("5.7");
    expect(formatGoalRange(5.62, 0, 0.05)).toBe("5.62~5.67");
  });
});

describe("groupBySong", () => {
  const row = (id: number, songId: number): ChartRowResponse => ({ songDifficultyId: id, songId, title: `곡${songId}`, addedVersion: null, part: "GUITAR", difficulty: "MASTER", level: 9, mine: null });

  it("떨어져 있어도 같은 곡이면 처음 나온 자리에 모은다", () => {
    const songs = groupBySong([row(1, 10), row(2, 20), row(3, 10)]);
    expect(songs.map((s) => [s.songId, s.charts.map((c) => c.songDifficultyId)])).toEqual([[10, [1, 3]], [20, [2]]]);
  });
});
