import { describe, expect, it } from "vitest";
import {
  axisPoint,
  binHeights,
  binText,
  levelPeersTexts,
  parseBasis,
  peerTierText,
  rangeMarks,
  smallBinsText,
} from "@/lib/chart-stats-detail";
import { chartStatsHref } from "@/lib/chart-stats";

describe("범위 막대 좌표 (축 60~100)", () => {
  it("값 → 위치는 (값 − 60) ÷ 40 × 100 이다", () => {
    expect(axisPoint(60)).toEqual({ percent: 0, clipped: null });
    expect(axisPoint(80)).toEqual({ percent: 50, clipped: null });
    expect(axisPoint(87.5)).toEqual({ percent: 68.75, clipped: null });
    expect(axisPoint(95)).toEqual({ percent: 87.5, clipped: null });
    expect(axisPoint(100)).toEqual({ percent: 100, clipped: null });
    expect(axisPoint(89.5).percent).toBe(73.75);
  });

  it("60 미만은 왼쪽 끝에 붙고 잘림(left), 100 초과는 오른쪽 끝(right)", () => {
    expect(axisPoint(45)).toEqual({ percent: 0, clipped: "left" });
    expect(axisPoint(59.99).clipped).toBe("left");
    expect(axisPoint(100.5)).toEqual({ percent: 100, clipped: "right" });
  });

  it("표식: 사분위가 있으면 박스(왼쪽·폭), 없으면 박스 없이 평균·중앙값만. 값이 없는 표식은 null", () => {
    const full = rangeMarks({ q1Rate: 91, q3Rate: 97, medianRate: 94.5, avgRate: 93.88, folderAvgRate: 89.5 });
    expect(full.box).toEqual({ left: 77.5, width: 15, clipped: false });
    expect(full.median?.percent).toBe(86.25);
    expect(full.mean?.percent).toBe(84.7);
    expect(full.folder?.percent).toBe(73.75);

    const small = rangeMarks({ q1Rate: null, q3Rate: null, medianRate: 79.1, avgRate: 78.4, folderAvgRate: null });
    expect(small.box).toBeNull();
    expect(small.folder).toBeNull();
    expect(small.median?.clipped).toBeNull();

    expect(rangeMarks({ q1Rate: 50, q3Rate: 70, medianRate: null, avgRate: null, folderAvgRate: null }).box).toEqual({ left: 0, width: 25, clipped: true });
  });
});

describe("히스토그램", () => {
  it("높이는 가장 큰 구간 대비 비율, 개수 0이면 0", () => {
    expect(binHeights({ lt80: 1, s: 2, sp: 5, ss: 8, max: 2 })).toEqual({ lt80: 12.5, s: 25, sp: 62.5, ss: 100, max: 25 });
    expect(binHeights({ lt80: 0, s: 0, sp: 0, ss: 0, max: 0 })).toEqual({ lt80: 0, s: 0, sp: 0, ss: 0, max: 0 });
  });

  it("라벨과 소표본 한 줄", () => {
    expect(binText("lt80")).toBe("~80");
    expect(binText("s")).toBe("S 80~");
    expect(binText("sp")).toBe("S+ 87.5~");
    expect(binText("ss")).toBe("SS 95~");
    expect(binText("max")).toBe("MAX 100");
    expect(smallBinsText({ lt80: 2, s: 1, sp: 0, ss: 0, max: 0 })).toBe("~80: 2 · S: 1 · S+: 0 · SS: 0 · MAX: 0");
  });
});

describe("같은 레벨 요약·주소", () => {
  it("기준 난이도 글자: 한 자리, 짝수 개의 중앙값은 둘째 자리", () => {
    expect(peerTierText(6.2)).toBe("6.2");
    expect(peerTierText(6)).toBe("6.0");
    expect(peerTierText(6.45)).toBe("6.45");
    expect(levelPeersTexts({ count: 3, min: 6.2, median: 6.5, max: 6.9 })).toEqual({ min: "6.2", median: "6.5", max: "6.9" });
  });

  it("basis는 화이트리스트만 받는다", () => {
    expect(parseBasis("pattern")).toBe("pattern");
    expect(parseBasis("part")).toBe("part");
    expect(parseBasis("all")).toBe("all");
    expect(parseBasis("PART")).toBe("all");
    expect(parseBasis("x; DROP")).toBe("all");
    expect(parseBasis(null)).toBe("all");
  });

  it("곡 상세 주소: all은 쓰지 않고 나머지는 basis를 싣는다", () => {
    expect(chartStatsHref(7)).toBe("/admin/chart-stats/7");
    expect(chartStatsHref(7, "all")).toBe("/admin/chart-stats/7");
    expect(chartStatsHref(7, "pattern")).toBe("/admin/chart-stats/7?basis=pattern");
  });
});
