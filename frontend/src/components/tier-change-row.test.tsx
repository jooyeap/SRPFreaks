import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TierChangeRow } from "@/components/TierChangeRow";
import { koT } from "@/i18n/ko-translator";
import type { TierChangeResponse } from "@/lib/api-types";
import { resetShowJacketsForTest, setJacketData, setShowJackets } from "@/lib/jackets";
import { newsChangeTexts } from "@/lib/tier-change-texts";
import { mergeSameChart } from "@/lib/tier-changes";

const base: TierChangeResponse = {
  changedAt: "2026-11-01T03:00:00Z", created: false, songId: 5, title: "Sample Song", songDifficultyId: 50,
  part: "GUITAR", difficulty: "MASTER", level: 9.6, beforeTier: 5.8, afterTier: 5.9,
  beforePattern: "단일", afterPattern: "복합(단일)", beforeRecommend: "상", afterRecommend: "상",
};
const merged = (...rows: TierChangeResponse[]) => mergeSameChart(rows)[0];

describe("서열표 변경 줄 (홈 새소식·공지사항 공용)", () => {
  afterEach(() => {
    act(() => {
      setJacketData(null);
      localStorage.clear();
      resetShowJacketsForTest();
    });
  });

  it("읽는 이름은 곡명부터 채보·지금 값·표시·바뀐 값 순서다", () => {
    render(<TierChangeRow item={merged(base)} />);
    const name = screen.getByRole("link").getAttribute("aria-label")?.replace(/\u00A0/g, " ");
    expect(name).toBe("Sample Song, Guitar MAS 9.60, 복합(단일) | 추천 상, 변경, 기준 5.8 → 5.9, 상수 13.00 → 14.00, 속성 단일 → 복합(단일)");
  });

  it("표시를 주면 `변경` 대신 그 글자가 보이고 읽는 이름에는 읽어 줄 글이 들어간다 (D135)", () => {
    render(<TierChangeRow item={merged(base)} mark={{ text: "▲ 0.1", label: "0.1 올라감" }} />);
    expect(screen.getByText("▲ 0.1")).toBeInTheDocument();
    expect(screen.queryByText("변경")).toBeNull();
    expect(screen.getByRole("link").getAttribute("aria-label")).toContain(", 0.1 올라감, ");
  });

  it("날짜(MM-DD)는 showDate일 때만 줄과 읽는 이름에 나온다", () => {
    const { rerender } = render(<TierChangeRow item={merged(base)} />);
    expect(screen.queryByText("11-01")).toBeNull();
    rerender(<TierChangeRow item={merged(base)} showDate />);
    expect(screen.getByText("11-01")).toBeInTheDocument();
    expect(screen.getByRole("link").getAttribute("aria-label")).toContain("11-01");
  });

  it("재킷은 운영 설정과 개인 설정이 모두 켜졌을 때만 칸을 그린다", () => {
    const { container } = render(<TierChangeRow item={merged(base)} />);
    expect(container.querySelector(".bg-jacket")).toBeNull();
    act(() => setJacketData({ enabled: true, jackets: { "5": "/jackets/5.webp" } }));
    expect(container.querySelector("img")).toHaveAttribute("src", "/jackets/5.webp");
    act(() => setShowJackets(false));
    expect(container.querySelector(".bg-jacket")).toBeNull();
  });

  it("두 값은 한 덩어리로 묶고, 세 값부터는 화살표 앞에서 줄을 바꿀 수 있다", () => {
    const two = merged({ ...base, afterPattern: "단일" });
    expect(newsChangeTexts(two, koT)[0]).toBe("기준 5.8\u00A0→\u00A05.9");
    const three = merged({ ...base, beforeTier: 5.9, afterTier: 5.8, afterPattern: "단일" }, { ...base, afterPattern: "단일" });
    expect(newsChangeTexts(three, koT)[0]).toBe("기준 5.8 →\u00A05.9 →\u00A05.8");
  });

  it("속성·추천이 모두 없어도 곡명과 바뀐 값이 나온다", () => {
    render(<TierChangeRow item={merged({ ...base, beforePattern: null, afterPattern: null, beforeRecommend: null, afterRecommend: null })} />);
    expect(screen.getByText("Sample Song")).toBeInTheDocument();
    expect(screen.getByRole("link")).not.toHaveTextContent("|");
  });
});
