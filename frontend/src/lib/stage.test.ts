import { describe, expect, it } from "vitest";
import { achievementStage, isHigherStage, STAGE_ORDER, nextStageGap, stageGap, STAGE_THRESHOLDS } from "@/lib/stage";

/** 백엔드 AchievementStageTest와 같은 경계값. 둘이 어긋나면 미리보기와 저장 결과가 달라진다. */
describe("achievementStage (백엔드와 같은 구간)", () => {
  it.each([
    [0, "C"],
    [62.99, "C"],
    [63, "B"],
    [72.99, "B"],
    [73, "A"],
    [79.99, "A"],
    [80, "S"],
    [87.49, "S"],
    [87.5, "S+"],
    [94.99, "S+"],
    [95, "SS"],
    [99.99, "SS"],
    [100, "EXC"],
  ] as const)("달성률 %s, FC 아님 -> %s", (rate, expected) => {
    expect(achievementStage(rate, false)).toBe(expected);
  });

  it("FC이면 달성률이 낮아도 FC 단계다 (96%이면서 FC -> FC)", () => {
    expect(achievementStage(96, true)).toBe("FC");
    expect(achievementStage(70, true)).toBe("FC");
    expect(achievementStage(0, true)).toBe("FC");
  });

  it("S+ 구간이어도 FC면 FC다 (90% + FC -> FC)", () => {
    expect(achievementStage(90, true)).toBe("FC");
    expect(achievementStage(87.5, true)).toBe("FC");
  });

  it("100.00은 FC 여부와 상관없이 EXC다", () => {
    expect(achievementStage(100, true)).toBe("EXC");
    expect(achievementStage(100, false)).toBe("EXC");
  });

  it("기록이 없으면 null (기록이 있으면 항상 단계가 있다)", () => {
    expect(achievementStage(null, false)).toBeNull();
    expect(achievementStage(undefined, true)).toBeNull();
    expect(achievementStage(Number.NaN, false)).toBeNull();
  });

  it("소수 오차가 있는 값도 경계를 바르게 판정한다", () => {
    expect(achievementStage(0.1 + 0.2 + 94.69, false)).toBe("S+"); // 94.99000000000001 같은 값 -> 9499
    expect(achievementStage(72.999999999, false)).toBe("A"); // 반올림하면 73.00
  });
});

describe("단계 순서", () => {
  it("낮은 단계에서 높은 단계 순서다", () => {
    expect(STAGE_ORDER).toEqual(["C", "B", "A", "S", "S+", "SS", "FC", "EXC"]);
  });

  it("isHigherStage로 높낮이를 비교한다", () => {
    expect(isHigherStage("FC", "SS")).toBe(true);
    expect(isHigherStage("S", "A")).toBe(true);
    expect(isHigherStage("B", "A")).toBe(false);
    expect(isHigherStage("S", "S")).toBe(false);
    expect(isHigherStage("S+", "S")).toBe(true);
    expect(isHigherStage("SS", "S+")).toBe(true);
  });
});

describe("nextStageGap (달성률 격차 줄의 `S+ → SS까지 N%`)", () => {
  const gap = (rate: number | null) => {
    const r = nextStageGap(rate);
    return r ? { from: r.from, to: r.to, remaining: r.remainingHundredths / 100 } : null;
  };

  it("94.00 → S+에서 SS까지 1.00", () => {
    expect(gap(94)).toEqual({ from: "S+", to: "SS", remaining: 1 });
  });

  it("87.50 정확히 → 이미 S+이고 95까지 7.50", () => {
    expect(gap(87.5)).toEqual({ from: "S+", to: "SS", remaining: 7.5 });
  });

  it("87.49 → S에서 S+까지 0.01", () => {
    expect(gap(87.49)).toEqual({ from: "S", to: "S+", remaining: 0.01 });
  });

  it("99.99 → SS에서 100까지 0.01", () => {
    expect(gap(99.99)).toEqual({ from: "SS", to: "EXC", remaining: 0.01 });
  });

  it("FC는 건너뛴다: 95.00 → 다음은 FC가 아니라 EXC(100)까지 5.00", () => {
    expect(gap(95)).toEqual({ from: "SS", to: "EXC", remaining: 5 });
  });

  it("100.00은 다음 단계가 없다(null)", () => {
    expect(gap(100)).toBeNull();
  });

  it("기록 없음·숫자가 아닌 값은 null", () => {
    expect(gap(null)).toBeNull();
    expect(nextStageGap(undefined)).toBeNull();
    expect(nextStageGap(Number.NaN)).toBeNull();
  });

  it("63 미만은 C에서 B까지, 낮은 문턱도 바르게 잡는다", () => {
    expect(gap(0)).toEqual({ from: "C", to: "B", remaining: 63 });
    expect(gap(62.99)).toEqual({ from: "C", to: "B", remaining: 0.01 });
    expect(gap(63)).toEqual({ from: "B", to: "A", remaining: 10 });
    expect(gap(80)).toEqual({ from: "S", to: "S+", remaining: 7.5 });
  });

  it("부동소수점 오차가 없다: 94.69 + 0.1 + 0.2 처럼 지저분한 값도 정수로 센다", () => {
    expect(gap(0.1 + 0.2 + 94.69)?.remaining).toBe(0.01); // 94.99000000000001 → 9499 → 1 남음
  });

  it("문턱 표는 achievementStage와 같다(복제 없음)", () => {
    expect(STAGE_THRESHOLDS.map((x) => x.hundredths)).toEqual([10000, 9500, 8750, 8000, 7300, 6300]);
  });
});

describe("stageGap (단계를 알 때 다음 단계까지)", () => {
  it("FC는 달성률과 상관없이 EXC까지 남은 값이다", () => {
    expect(stageGap(90, "FC")).toEqual({ to: "EXC", remainingHundredths: 1000 });
    expect(stageGap(97.4, "FC")).toEqual({ to: "EXC", remainingHundredths: 260 });
    expect(stageGap(65.2, "FC")).toEqual({ to: "EXC", remainingHundredths: 3480 });
  });

  it("FC가 아니면 nextStageGap과 같고, 100.00이면 null이다", () => {
    expect(stageGap(93.12, "S+")).toMatchObject({ to: "SS", remainingHundredths: 188 });
    expect(stageGap(95, "SS")).toMatchObject({ to: "EXC", remainingHundredths: 500 });
    expect(stageGap(100, "EXC")).toBeNull();
  });
});
