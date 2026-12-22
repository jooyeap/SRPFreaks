import { describe, expect, it } from "vitest";
import type { MyRecord, TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import { findPinned, nextTargetRate, pickTodaySong, ratedCandidates, TODAY_LOWEST_COUNT } from "@/lib/today-song";

// 직접 만든 데이터로 규칙을 확인한다. 채보 id는 곧 순서다.
function entry(id: number, over: Partial<TableEntryResponse> = {}): TableEntryResponse {
  return {
    entryId: id,
    songDifficultyId: id,
    songId: id,
    title: `곡${id}`,
    addedVersion: null,
    part: "GUITAR",
    difficulty: "MASTER",
    level: 9,
    tierUncertain: false,
    recommend: null,
    recommendUncertain: false,
    pattern: "단일",
    patternUncertain: false,
    ratingEnabled: true,
    mine: null,
    ...over,
  };
}
const rec = (rate: number, stage: MyRecord["stage"] = "S"): MyRecord => ({ rate, fullCombo: stage === "FC", stage });
function group(tier: number | null, entries: TableEntryResponse[]): TierGroupResponse {
  return { tier, total: entries.length, recorded: 0, exc: 0, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 0, averageRecorded: null, averageWithZero: 0, entries };
}
const ids = (picks: (ReturnType<typeof pickTodaySong>)[]) => picks.map((p) => p?.entry.songDifficultyId ?? null);

describe("ratedCandidates (비대상 제외)", () => {
  it("미정 묶음·반영 끔·속성 없음·레이팅 제외는 후보가 아니다", () => {
    const groups = [
      group(5.7, [entry(1), entry(2, { ratingEnabled: false }), entry(3, { pattern: null }), entry(4, { pattern: "레이팅 제외" }), entry(5, { pattern: "복합(단일)" })]),
      group(null, [entry(6)]),
    ];
    expect(ratedCandidates(groups).map((c) => c.entry.songDifficultyId)).toEqual([1, 5]);
  });
});

describe("pickTodaySong", () => {
  it("범위는 평균 -0.2 ~ +0.1이다 (평균 5.7 -> 5.5 ~ 5.8)", () => {
    const groups = [group(5.4, [entry(1)]), group(5.5, [entry(2)]), group(5.8, [entry(3)]), group(5.9, [entry(4)])];
    const seen = new Set<number | null>();
    for (let d = 1; d <= 40; d++) {
      seen.add(pickTodaySong({ groups, average: 5.7, userId: 1, dayKey: `2026-12-${String(d).padStart(2, "0")}` })?.entry.songDifficultyId ?? null);
    }
    expect([...seen].sort()).toEqual([2, 3]); // 5.4와 5.9는 범위 밖, 처음 범위에서 끝난다
  });

  it("미플레이가 있으면 미플레이만 고른다 (달성률이 낮은 곡이 있어도)", () => {
    const groups = [group(5.7, [entry(1, { mine: rec(10, "C") }), entry(2), entry(3, { mine: rec(20, "C") })])];
    for (let d = 1; d <= 20; d++) {
      const pick = pickTodaySong({ groups, average: 5.7, userId: 1, dayKey: `2026-12-${String(d).padStart(2, "0")}` });
      expect(pick).toMatchObject({ reason: "UNPLAYED", widened: false });
      expect(pick?.entry.songDifficultyId).toBe(2);
    }
  });

  it("미플레이가 없으면 달성률 하위 10곡 안에서만 고른다", () => {
    // 달성률 1~12%인 12곡: 하위 10곡 = 1~10%(채보 1~10)
    const entries = Array.from({ length: 12 }, (_, i) => entry(i + 1, { mine: rec(i + 1, "C") }));
    const groups = [group(5.7, entries)];
    const seen = new Set<number>();
    for (let d = 1; d <= 60; d++) {
      const pick = pickTodaySong({ groups, average: 5.7, userId: 9, dayKey: `2027-01-${String(d % 28 + 1).padStart(2, "0")}-${d}` });
      expect(pick?.reason).toBe("LOWEST");
      seen.add(pick?.entry.songDifficultyId ?? -1);
    }
    expect(Math.max(...seen)).toBeLessThanOrEqual(TODAY_LOWEST_COUNT);
    expect(seen.has(11) || seen.has(12)).toBe(false);
    expect(seen.size).toBeGreaterThan(1); // 날마다 달라질 수 있다
  });

  it("범위 안에 후보가 없으면 0.1씩 넓힌다 (+0.2 -> 5.9 한 칸 위에서 찾음)", () => {
    // 평균 5.7: 처음 5.5~5.8 -> 5.4~5.9. 5.9에만 곡이 있다
    const groups = [group(5.9, [entry(7)])];
    expect(pickTodaySong({ groups, average: 5.7, userId: 1, dayKey: "2026-12-22" })).toMatchObject({ widened: true, reason: "UNPLAYED" });
    expect(pickTodaySong({ groups, average: 5.7, userId: 1, dayKey: "2026-12-22" })?.entry.songDifficultyId).toBe(7);
  });

  it("넓히는 한계는 평균 ±0.5다 (5.2는 닿고 5.1·6.3은 닿지 않는다)", () => {
    const at = (tier: number) => pickTodaySong({ groups: [group(tier, [entry(1)])], average: 5.7, userId: 1, dayKey: "2026-12-22" });
    expect(at(5.2)?.entry.songDifficultyId).toBe(1);
    expect(at(6.2)?.entry.songDifficultyId).toBe(1);
    expect(at(5.1)).toBeNull();
    expect(at(6.3)).toBeNull();
  });

  it("범위 안에 후보가 있으면 넓히지 않는다 (재촉하지 않음)", () => {
    const groups = [group(5.7, [entry(1, { mine: rec(99, "SS") })]), group(5.9, [entry(2)])];
    expect(pickTodaySong({ groups, average: 5.7, userId: 1, dayKey: "2026-12-22" })).toMatchObject({ widened: false, reason: "LOWEST" });
  });

  it("같은 시드(사용자·하루)면 같은 곡, 하루나 사용자가 다르면 달라질 수 있다", () => {
    const groups = [group(5.7, Array.from({ length: 30 }, (_, i) => entry(i + 1)))];
    const a = pickTodaySong({ groups, average: 5.7, userId: 1, dayKey: "2026-12-22" });
    const b = pickTodaySong({ groups, average: 5.7, userId: 1, dayKey: "2026-12-22" });
    expect(b?.entry.songDifficultyId).toBe(a?.entry.songDifficultyId);
    const days = ids(Array.from({ length: 10 }, (_, i) => pickTodaySong({ groups, average: 5.7, userId: 1, dayKey: `2026-12-${i + 10}` })));
    expect(new Set(days).size).toBeGreaterThan(1);
    const users = ids(Array.from({ length: 10 }, (_, i) => pickTodaySong({ groups, average: 5.7, userId: i + 1, dayKey: "2026-12-22" })));
    expect(new Set(users).size).toBeGreaterThan(1);
  });

  it("목록 순서가 달라도 같은 곡이다 (채보 id 순으로 정렬해서 고른다)", () => {
    const list = Array.from({ length: 20 }, (_, i) => entry(i + 1));
    const forward = pickTodaySong({ groups: [group(5.7, list)], average: 5.7, userId: 3, dayKey: "2026-12-22" });
    const reversed = pickTodaySong({ groups: [group(5.7, [...list].reverse())], average: 5.7, userId: 3, dayKey: "2026-12-22" });
    expect(reversed?.entry.songDifficultyId).toBe(forward?.entry.songDifficultyId);
  });

  it("평균을 모르거나 후보가 없으면 null이다", () => {
    expect(pickTodaySong({ groups: [group(5.7, [entry(1)])], average: null, userId: 1, dayKey: "d" })).toBeNull();
    expect(pickTodaySong({ groups: [group(5.7, [entry(1, { pattern: "레이팅 제외" })])], average: 5.7, userId: 1, dayKey: "d" })).toBeNull();
  });
});

describe("findPinned", () => {
  const pin = { chartId: 2, reason: "UNPLAYED" as const, widened: true };
  it("고정한 곡이 있으면 저장한 이유와 함께 그대로 돌려준다 (기록을 넣어 미플레이가 아니어도)", () => {
    const groups = [group(5.7, [entry(2, { mine: rec(50, "C") })])];
    expect(findPinned(groups, pin)).toMatchObject({ reason: "UNPLAYED", widened: true, tier: 5.7 });
  });
  it("사라졌거나 비대상이 되었으면 null (그때만 다시 고른다)", () => {
    expect(findPinned([group(5.7, [entry(1)])], pin)).toBeNull();
    expect(findPinned([group(5.7, [entry(2, { ratingEnabled: false })])], pin)).toBeNull();
    expect(findPinned([group(null, [entry(2)])], pin)).toBeNull();
  });
});

describe("nextTargetRate (다음 단계 문턱, FC 건너뜀)", () => {
  it("미플레이는 95.00", () => expect(nextTargetRate(null)).toBe(95));
  it.each([
    [50, "C", 63],
    [63, "B", 73],
    [73, "A", 80],
    [80, "S", 87.5],
    [87.49, "S", 87.5],
    [87.5, "S+", 95],
    [94.99, "S+", 95],
    [95, "SS", 100], // FC를 건너뛰어 EXC
    [99.5, "SS", 100],
  ] as const)("달성률 %s(%s)의 목표는 %s", (rate, stage, target) => {
    expect(nextTargetRate(rec(rate, stage))).toBe(target);
  });
  it("FC 기록은 100.00(EXC), EXC는 목표가 없다", () => {
    expect(nextTargetRate(rec(90, "FC"))).toBe(100);
    expect(nextTargetRate(rec(100, "EXC"))).toBeNull();
  });
});
