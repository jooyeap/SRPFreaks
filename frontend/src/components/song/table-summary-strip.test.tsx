import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TableSummaryStrip } from "@/components/song/TableSummaryStrip";
import type { TableEntryResponse, TierGroupResponse } from "@/lib/api-types";

function entry(over: Partial<TableEntryResponse>): TableEntryResponse {
  return {
    entryId: 1,
    songDifficultyId: 1,
    songId: 1,
    title: "t",
    addedVersion: null,
    part: "GUITAR",
    difficulty: "MASTER",
    level: 9.5,
    tierUncertain: false,
    recommend: "중",
    recommendUncertain: false,
    pattern: "단일",
    patternUncertain: false,
    ratingEnabled: true,
    mine: null,
    ...over,
  };
}
const group = (tier: number | null) => ({ tier } as TierGroupResponse);
const cells = () =>
  Array.from(document.querySelectorAll("dt")).map((dt) => [dt.textContent, dt.nextElementSibling?.textContent] as const);

describe("TableSummaryStrip", () => {
  it("값 포맷: 기준은 소수 1자리, 상수는 2자리, 레벨은 2자리 (6.0 → 상수 15.00 경계는 낮은 쪽 식 10×6.0−45)", () => {
    render(<TableSummaryStrip group={group(6.0)} entry={entry({ level: 9.5 })} />);
    expect(cells()).toEqual([
      ["기준", "6.0"],
      ["상수", "15.00"],
      ["추천", "중"],
      ["레벨", "9.50"],
      ["속성", "단일"],
    ]);
  });

  it("6.0보다 높으면 높은 쪽 식(5×T−15): 6.5 → 17.50", () => {
    render(<TableSummaryStrip group={group(6.5)} entry={entry({})} />);
    expect(cells()[1]).toEqual(["상수", "17.50"]);
  });

  it("추천 `상`은 완료 색 글자, 속성 `복합(단일)`은 이름 그대로", () => {
    render(<TableSummaryStrip group={group(5.7)} entry={entry({ recommend: "상", pattern: "복합(단일)" })} />);
    expect(screen.getByText("상").className).toContain("text-done-text");
    expect(cells()[4]).toEqual(["속성", "복합(단일)"]);
  });

  it("레이팅 제외 채보: 속성 칸은 붉은 ✕(읽는 이름·title `레이팅 제외`), 추천은 `–`", () => {
    render(<TableSummaryStrip group={group(5.7)} entry={entry({ pattern: "레이팅 제외", recommend: "상" })} />);
    const mark = screen.getByRole("img", { name: "레이팅 제외" });
    expect(mark).toHaveTextContent("✕");
    expect(mark).toHaveAttribute("title", "레이팅 제외");
    expect(mark.className).toContain("text-danger");
    expect(cells()[2]).toEqual(["추천", "–"]);
  });

  it("기준 난이도가 미정이면 기준은 `미정`, 상수는 `–`", () => {
    render(<TableSummaryStrip group={group(null)} entry={entry({})} />);
    expect(cells()[0]).toEqual(["기준", "미정"]);
    expect(cells()[1]).toEqual(["상수", "–"]);
  });

  it("칸 값은 줄 끝에서 쪼개지지 않고 줄 전체는 칸 단위로 줄바꿈한다 / 직접 색 값이 없다", () => {
    const { container } = render(<TableSummaryStrip group={group(5.7)} entry={entry({})} />);
    container.querySelectorAll("dd, dt").forEach((el) => expect(el.className).toContain("whitespace-nowrap"));
    expect(container.querySelector("dl")?.className).toContain("flex-wrap");
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{3,6}|rgb\(/);
  });

  describe("서열표 변경 알림에서 왔을 때 (D61)", () => {
    const strip = () => document.querySelector("dl") as HTMLElement;

    it("기준 칸에 이전 값(취소선)과 `변경` 칩을 보이고 줄을 강조한다", () => {
      render(<TableSummaryStrip group={group(7.0)} entry={entry({})} arrival={{ beforeTier: 6.5, afterTier: 7.0, beforeScore: 1, afterScore: 2 }} />);
      expect(strip()).toHaveClass("arrive-glow");
      expect(strip()).toHaveTextContent("이전 값 6.5");
      expect(screen.getByText("변경")).toBeInTheDocument();
    });

    it("알림 뒤에 또 바뀌어 지금 값과 다르면 강조하지 않는다", () => {
      render(<TableSummaryStrip group={group(7.0)} entry={entry({})} arrival={{ beforeTier: 6.0, afterTier: 6.5, beforeScore: 1, afterScore: 2 }} />);
      expect(strip()).not.toHaveClass("arrive-glow");
      expect(screen.queryByText("변경")).toBeNull();
    });
  });
});
