import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RatingSummary } from "@/components/rating/RatingSummary";
import { SeasonRatingSummary } from "@/components/season/SeasonRatingSummary";
import { seasonRating } from "@/components/season/season-test-data";
import type { SkillResponse } from "@/lib/api-types";
import { seasonSummaryParts, type NextSeasonRatingResponse } from "@/lib/next-season";

const withScores = (single: number, composite: number, other: number, next: Partial<NextSeasonRatingResponse["next"]> = {}) => {
  const data = seasonRating();
  const scores = { SINGLE: single, COMPOSITE_SINGLE: composite, OTHER: other };
  return { ...data, next: { ...data.next, ...next }, groups: data.groups.map((g) => ({ ...g, score: scores[g.key] })) };
};
const pieces = () => Array.from(screen.getByTestId("season-split").children) as HTMLElement[];

describe("다음 시즌 상단 카드 (D133)", () => {
  it("칸의 값은 서버 그룹 값의 합이다", () => {
    expect(seasonSummaryParts(seasonRating().groups)).toEqual([
      { key: "single", score: 4328.66 + 732.24, count: 2, limit: 25 },
      { key: "other", score: 5120.66, count: 1, limit: 25 },
    ]);
  });

  it("총점 → 티어 막대 → 비율 막대 → 두 칸 순서이고, 비율 막대는 장식이며 두 합산의 비율이다", () => {
    render(<SeasonRatingSummary data={withScores(3000, 1000, 1000)} />);
    const card = screen.getByRole("region", { name: "내 레이팅" });
    const bar = within(card).getByRole("progressbar");
    const split = screen.getByTestId("season-split");
    expect(bar.compareDocumentPosition(split) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(split.compareDocumentPosition(screen.getByText("4000.00")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(split).toHaveAttribute("aria-hidden", "true");
    expect(pieces().map((p) => p.style.flexGrow)).toEqual(["4000", "1000"]);
    // 칸 이름 앞 네모가 막대 조각과 같은 색이다
    const terms = within(card).getAllByRole("term");
    expect(terms[0]).toHaveTextContent("단일·복합(단일) 2/25");
    expect(terms[1]).toHaveTextContent("복합·이중·삼중 1/25");
    expect(terms[0].querySelector(".bg-split-single")).not.toBeNull();
    expect(terms[1].querySelector(".bg-split-other")).not.toBeNull();
    expect(pieces()[0]).toHaveClass("bg-split-single");
    expect(pieces()[1]).toHaveClass("bg-split-other");
  });

  it("한쪽이 0점이면 나머지 한 조각만, 둘 다 0점이면 빈 막대이고 칸은 0.00이다", () => {
    const one = render(<SeasonRatingSummary data={withScores(0, 0, 500)} />);
    expect(pieces()).toHaveLength(1);
    expect(pieces()[0]).toHaveClass("bg-split-other");
    expect(screen.getByText("0.00")).toBeInTheDocument();
    one.unmount();
    render(<SeasonRatingSummary data={withScores(0, 0, 0, { totalScore: 12 })} />);
    expect(pieces()).toHaveLength(0);
    expect(screen.getAllByText("0.00")).toHaveLength(2);
  });

  it("최고 티어와 티어 없음(null)에서도 두 칸이 그대로 나온다", () => {
    const top = render(<SeasonRatingSummary data={withScores(6000, 0, 6000, { tier: { key: "HSB", displayName: "HSB", minScore: 11500, nextDisplayName: null, nextMinScore: null } })} />);
    expect(screen.getByText("최고 티어")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getAllByRole("term")).toHaveLength(2);
    top.unmount();
    render(<SeasonRatingSummary data={withScores(1, 1, 1, { tier: null })} />);
    expect(screen.queryByText("최고 티어")).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getAllByRole("term")).toHaveLength(2);
  });
});

describe("지금 시즌 상단 카드는 그대로다", () => {
  it("소계 한 줄이 막대 위에 있고 비율 막대와 칸이 없다", () => {
    const skill = {
      totalScore: 8123.45, singleScore: 3000.11, otherScore: 5123.34, single: [], other: [], singleLimit: 15, otherLimit: 25, noteOption: "SUPER_RANDOM_PLUS",
      tier: { key: "GOLD", displayName: "Gold", minScore: 8000, nextDisplayName: "Rainbow", nextMinScore: 8500 },
    } satisfies SkillResponse;
    render(<RatingSummary skill={skill} />);
    const card = screen.getByRole("region", { name: "내 레이팅" });
    expect(card.children).toHaveLength(3);
    expect(card.children[1].outerHTML).toBe(
      '<p class="flex flex-wrap gap-x-4 text-sm text-fg-sub"><span>단일 <span class="font-num text-fg">3000.11</span></span><span>복합·이중·삼중 <span class="font-num text-fg">5123.34</span></span></p>',
    );
    expect(card.children[2].firstElementChild).toHaveAttribute("role", "progressbar");
    expect(screen.queryByTestId("season-split")).toBeNull();
  });
});
