import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TierAverageCard } from "@/components/mypage/TierAverageCard";
import type { TierGroupResponse } from "@/lib/api-types";
import { tierAverages, type TierAverage } from "@/lib/tier-averages";

function group(tier: number | null, recorded: number, averageRecorded: number | null, total = 5): TierGroupResponse {
  return { tier, total, recorded, exc: 0, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 0, averageRecorded, averageWithZero: 1, entries: [] };
}

describe("tierAverages", () => {
  it("쉬운 난이도부터, 미정과 곡 없는 묶음은 빼고, 양 끝의 빈 난이도는 자르며, 사이의 빈 난이도는 null로 남긴다", () => {
    const items = tierAverages([group(null, 2, 90), group(6.2, 0, null), group(6.0, 3, 84.1), group(5.9, 0, null), group(5.8, 2, 93.6), group(5.7, 0, null, 0), group(5.6, 0, null)]);
    expect(items).toEqual([
      { tier: 5.8, average: 93.6 },
      { tier: 5.9, average: null },
      { tier: 6.0, average: 84.1 },
    ]);
  });

  it("기록이 하나도 없으면 빈 목록이다", () => {
    expect(tierAverages([group(6.0, 0, null)])).toEqual([]);
  });
});

describe("TierAverageCard", () => {
  const plotPoints = () => Array.from(document.querySelectorAll("[data-plot-point]")).map((el) => el.getAttribute("data-plot-point"));
  const values = () => Array.from(document.querySelectorAll("[data-plot-value]")).map((el) => el.textContent);

  it("기록 없는 난이도는 0으로 그리지 않고 비운다: 점이 없고 선이 끊긴다", () => {
    const items: TierAverage[] = [
      { tier: 5.6, average: 93.6 },
      { tier: 5.7, average: 90 },
      { tier: 5.8, average: null },
      { tier: 5.9, average: 85.8 },
      { tier: 6.0, average: 81.2 },
    ];
    render(<TierAverageCard items={items} />);
    expect(plotPoints()).toEqual(["5.6", "5.7", "5.9", "6.0"]);
    expect(document.querySelectorAll("polyline")).toHaveLength(2);
    expect(screen.getByRole("img")).toHaveAccessibleName("난이도별 내 평균 그래프: 5.6 93.6%, 5.7 90.0%, 5.9 85.8%, 6.0 81.2%");
    expect(document.querySelector("[data-plot-x='5.8']")).not.toBeNull(); // 빈 난이도도 축에는 자리가 있다
    expect(values()).toEqual(["93.6", "90.0", "81.2"]); // 처음 · 가운데 · 마지막
  });

  it("점이 1개면 가운데에 점과 값만 있고 선은 없다", () => {
    render(<TierAverageCard items={[{ tier: 5.6, average: 88.25 }]} />);
    expect(plotPoints()).toEqual(["5.6"]);
    expect((document.querySelector("[data-plot-point]") as HTMLElement).style.left).toBe("50%");
    expect(document.querySelectorAll("polyline")).toHaveLength(0);
    expect(values()).toEqual(["88.3"]);
  });

  it("0개면 그래프 대신 안내 한 줄", () => {
    render(<TierAverageCard items={[]} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("기록을 등록하면 난이도별 평균이 표시됩니다.")).toBeInTheDocument();
  });

  it("난이도 24개여도 축 글자는 8개 이하이고 값은 3개다", () => {
    render(<TierAverageCard items={Array.from({ length: 24 }, (_, i) => ({ tier: (49 + i) / 10, average: 95 - i }))} />);
    expect(plotPoints()).toHaveLength(24);
    expect(document.querySelectorAll("[data-plot-x]").length).toBeLessThanOrEqual(8);
    expect(values()).toHaveLength(3);
  });
});
