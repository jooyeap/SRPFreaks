import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HomeFolderHero } from "@/components/home/HomeFolderHero";
import type { TierGroupResponse } from "@/lib/api-types";
import { findHomeFolder } from "@/lib/home-folder";

function g(tier: number, over: Partial<TierGroupResponse> = {}): TierGroupResponse {
  return { tier, total: 59, recorded: 19, exc: 0, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 0, averageRecorded: 83.51, averageWithZero: 30, entries: [], ...over };
}
// 서버 순서: 높은 난이도가 먼저
const groups = [g(5.8), g(5.7), g(5.6)];

describe("findHomeFolder", () => {
  it("평균 난이도의 폴더와 이웃(아래·위)을 찾는다", () => {
    const f = findHomeFolder(groups, 5.7);
    expect(f?.group.tier).toBe(5.7);
    expect(f?.lower?.tier).toBe(5.6);
    expect(f?.higher?.tier).toBe(5.8);
  });
  it("평균을 모르거나 그 난이도의 폴더가 없으면 null", () => {
    expect(findHomeFolder(groups, null)).toBeNull();
    expect(findHomeFolder(groups, 6.3)).toBeNull();
  });
});

describe("HomeFolderHero", () => {
  it("큰 숫자·제목·기록 수/전체·평균 달성률과 열기 링크, 이웃 칩, 전체 폴더 링크", () => {
    render(<HomeFolderHero groups={groups} average={5.7} />);
    const hero = screen.getByRole("region", { name: "내 평균 난이도 폴더" });
    expect(within(hero).getByText("기록 19/59")).toBeInTheDocument();
    expect(within(hero).getByText("평균 83.51%")).toBeInTheDocument();
    expect(within(hero).getByRole("link", { name: "5.7 폴더 열기" })).toHaveAttribute("href", "/table/folder/5.7");
    expect(within(hero).getByRole("link", { name: "5.6 폴더로 이동" })).toHaveAttribute("href", "/table/folder/5.6");
    expect(within(hero).getByRole("link", { name: "5.8 폴더로 이동" })).toHaveAttribute("href", "/table/folder/5.8");
    expect(within(hero).getByLabelText("현재 5.7 폴더")).not.toHaveAttribute("href");
    expect(within(hero).getByRole("link", { name: "전체 폴더 ›" })).toHaveAttribute("href", "/table");
  });
  it("가장 낮은 폴더면 아래 칩이, 가장 높은 폴더면 위 칩이 없다", () => {
    const { rerender } = render(<HomeFolderHero groups={groups} average={5.6} />);
    expect(screen.queryByRole("link", { name: /5\.5|폴더로 이동$/ })?.getAttribute("href")).toBe("/table/folder/5.7");
    expect(screen.getAllByRole("link", { name: /폴더로 이동$/ })).toHaveLength(1);
    rerender(<HomeFolderHero groups={groups} average={5.8} />);
    expect(screen.getAllByRole("link", { name: /폴더로 이동$/ })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "5.7 폴더로 이동" })).toBeInTheDocument();
  });
  it("기록이 없는 폴더는 평균을 쓰지 않고, 평균 난이도를 모르면 히어로를 숨긴다", () => {
    const { container, rerender } = render(<HomeFolderHero groups={[g(5.7, { recorded: 0, averageRecorded: null })]} average={5.7} />);
    expect(screen.getByText("기록 0/59")).toBeInTheDocument();
    expect(screen.queryByText(/평균 \d/)).toBeNull();
    rerender(<HomeFolderHero groups={groups} average={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
