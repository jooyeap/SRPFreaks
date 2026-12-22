import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SkillEntryResponse } from "@/lib/api-types";
import { RatingChangeSheet } from "@/components/rating/RatingChangeSheet";
import { buildSheetList, type RatingSheetData, type SheetTierInfo } from "@/lib/rating-sheet";

const tier = (key: string, displayName: string, minScore: number, next: [string, number] | null): SheetTierInfo => ({
  key,
  displayName,
  minScore,
  nextDisplayName: next ? next[0] : null,
  nextMinScore: next ? next[1] : null,
});
const PURPLE = tier("PURPLE", "Purple", 5000, ["Purple Gradient", 5500]);
const PURPLE_G = tier("PURPLE_GRADIENT", "Purple Gradient", 5500, ["Red", 6000]);
const ALIEN = tier("ALIEN", "Alien", 11000, ["HSB", 11500]);
const HSB = tier("HSB", "HSB", 11500, null);

const entry = (id: number, score: number): SkillEntryResponse => ({
  rank: 0,
  songDifficultyId: id,
  songId: id,
  title: `Sample Song ${id}`,
  part: "GUITAR",
  difficulty: "MASTER",
  level: 8,
  tier: 7,
  pattern: "단일",
  achievementRate: 90,
  fullCombo: false,
  stage: "S+",
  ratingConstant: 20,
  value: score / 20,
  score,
});
const before = Array.from({ length: 15 }, (_, i) => entry(i + 1, 300 - i * 5));
const after = [...before.slice(0, 3), entry(99, 292), ...before.slice(3, 14)];

function data(over: Partial<RatingSheetData>): RatingSheetData {
  return {
    song: { songDifficultyId: 99, songId: 99, title: "Sample Song 99", part: "GUITAR", rate: 91.2 },
    group: "single",
    limit: 15,
    totalBefore: 5481.4,
    totalAfter: 5486.78,
    delta: 5.38,
    singleBefore: 1760.12,
    singleAfter: 1765.5,
    otherBefore: 3721.28,
    otherAfter: 3721.28,
    tierBefore: PURPLE,
    tierAfter: PURPLE,
    tierUp: false,
    list: buildSheetList(before, after, 99),
    ...over,
  };
}
const tierUpData = data({ totalAfter: 5512.85, delta: 31.45, singleAfter: 1791.57, tierAfter: PURPLE_G, tierUp: true });
const topData = data({
  totalBefore: 11482.3,
  totalAfter: 11518.65,
  delta: 36.35,
  tierBefore: ALIEN,
  tierAfter: HSB,
  tierUp: true,
});

function setReducedMotion(reduced: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reduced && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

function renderSheet(d: RatingSheetData, handlers: { onClose?: () => void; onViewRating?: () => void } = {}) {
  const onClose = handlers.onClose ?? vi.fn();
  const onViewRating = handlers.onViewRating ?? vi.fn();
  render(<RatingChangeSheet data={d} onClose={onClose} onViewRating={onViewRating} />);
  return { onClose, onViewRating };
}

beforeEach(() => setReducedMotion(true));
afterEach(() => vi.useRealTimers());

describe("RatingChangeSheet 구성", () => {
  it("티어 상승: 제목 교체·TIER UP 띠·이전 → 새 칩이 있다", () => {
    renderSheet(tierUpData);
    expect(screen.getByText("티어가 올랐습니다")).toBeInTheDocument();
    expect(screen.getByText("TIER UP")).toBeInTheDocument();
    expect(screen.getAllByRole("group", { name: /Purple Gradient/ }).length).toBeGreaterThan(0);
    expect(screen.getByText("기록을 저장했습니다 · 레이팅 변화")).toBeInTheDocument();
  });

  it("일반 저장: 띠·제목 교체·링이 없고 숫자만 바뀐다", () => {
    const { container } = render(<RatingChangeSheet data={data({})} onClose={() => {}} onViewRating={() => {}} />);
    expect(screen.queryByText("TIER UP")).toBeNull();
    expect(screen.queryByText("티어가 올랐습니다")).toBeNull();
    expect(container.querySelector(".rs-band")).toBeNull();
    expect(container.querySelector(".rs-rip")).toBeNull();
    expect(container.querySelector(".rs-ring")).toHaveAttribute("data-on", "false");
    expect(container.querySelector(".rs-tint")).toHaveAttribute("data-on", "false");
    expect(screen.getByTestId("rs-total")).toHaveAttribute("data-value", "5486.78");
  });

  it("저장한 곡 줄·델타·달성률·그룹 제목", () => {
    renderSheet(data({}));
    expect(screen.getByText(/달성률 91\.20 · SRN\+/)).toBeInTheDocument();
    expect(screen.getByText("단일 상위 15곡 중")).toBeInTheDocument();
    expect(screen.getAllByText("▲ +5.38").length).toBeGreaterThan(0);
    const list = screen.getByTestId("rs-list");
    expect(within(list).getAllByText("NEW")).toHaveLength(1);
  });

  it("다음 티어까지 줄(일반)", () => {
    renderSheet(data({}));
    expect(screen.getByText("13.22", { selector: "b" })).toBeInTheDocument();
  });

  it("최상위 티어로 오르면: 최고 티어 · +초과점수, 오른쪽 구간은 0.1492만큼(18.65/125)", () => {
    const { container } = render(<RatingChangeSheet data={topData} onClose={() => {}} onViewRating={() => {}} />);
    expect(screen.getByText(/최고 티어/).textContent).toBe("최고 티어 · +18.65");
    const segs = container.querySelectorAll<HTMLElement>(".rs-seg > div");
    expect(segs[0].style.width).toBe("100%");
    expect(parseFloat(segs[1].style.width)).toBeCloseTo(14.92, 1);
  });

  it("모션 줄이기: 처음부터 최종 상태(열림·착지·띠 열림)", () => {
    const { container } = render(<RatingChangeSheet data={tierUpData} onClose={() => {}} onViewRating={() => {}} />);
    expect(screen.getByTestId("rating-sheet-panel")).toHaveAttribute("data-open", "true");
    expect(container.querySelector(".rs-band")).toHaveAttribute("data-on", "true");
    expect(screen.getByTestId("rs-total")).toHaveAttribute("data-value", "5512.85");
  });

  it("보이는 숫자 칸은 화면 읽기에서 숨기고 최종 문장은 role=status에 한 번 담는다", () => {
    vi.useFakeTimers();
    renderSheet(tierUpData);
    expect(screen.getByTestId("rs-total")).toHaveAttribute("aria-hidden", "true");
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.getByRole("status").textContent).toContain("5512.85");
  });
});

describe("RatingChangeSheet 닫기", () => {
  it("✕·확인 버튼은 시트를 닫는다", () => {
    const { onClose } = renderSheet(data({}));
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    fireEvent.click(screen.getByRole("button", { name: "확인" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("바깥(여백) 클릭은 닫고 패널 안 클릭은 닫지 않는다", () => {
    const { onClose } = renderSheet(data({}));
    fireEvent.click(screen.getByText("Sample Song 99", { selector: "b" }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(document.querySelector(".rs-wrap") as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Esc(닫힘 이벤트)도 닫는다", () => {
    const { onClose } = renderSheet(data({}));
    fireEvent(document.querySelector("dialog") as HTMLElement, new Event("close"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("열릴 때 확인 버튼에 포커스가 간다", () => {
    renderSheet(data({}));
    expect(screen.getByRole("button", { name: "확인" })).toHaveFocus();
  });

  it("레이팅 보기는 레이팅 탭으로 가는 링크이고 누르면 onViewRating을 부른다", () => {
    const { onViewRating } = renderSheet(data({}));
    const link = screen.getByRole("link", { name: "레이팅 보기" });
    expect(link).toHaveAttribute("href", "/me?tab=rating");
    fireEvent.click(link);
    expect(onViewRating).toHaveBeenCalled();
  });
});

describe("RatingChangeSheet 연출 단계", () => {
  it("모션을 켜면 처음엔 저장 전 값·접힌 새 줄이고, 시간이 지나면 최종 값이 된다", () => {
    setReducedMotion(false);
    vi.useFakeTimers();
    const { container } = render(<RatingChangeSheet data={tierUpData} onClose={() => {}} onViewRating={() => {}} />);
    expect(screen.getByTestId("rs-total")).toHaveAttribute("data-value", "5481.40");
    expect(container.querySelector(".rs-band")).toHaveAttribute("data-on", "false");
    const newRow = container.querySelector('[data-motion="new"]');
    expect(newRow).toHaveAttribute("data-collapsed", "true");
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(newRow).toHaveAttribute("data-collapsed", "false");
    expect(container.querySelector('[data-motion="gone"]')).toHaveAttribute("data-collapsed", "true");
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByTestId("rs-total")).toHaveAttribute("data-value", "5512.85");
    expect(container.querySelector(".rs-band")).toHaveAttribute("data-on", "false");
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(container.querySelector(".rs-band")).toHaveAttribute("data-on", "true");
    expect(container.querySelector(".rs-ring")).toHaveAttribute("data-on", "true");
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(container.querySelector(".rs-ring")).toHaveAttribute("data-on", "false");
  });
});

describe("RatingChangeSheet 리스트 순위", () => {
  it("끼어든 줄은 새 순위, 아래 줄은 +1, 밀려난 줄은 접힌다", () => {
    const { container } = render(<RatingChangeSheet data={data({})} onClose={() => {}} onViewRating={() => {}} />);
    const rows = Array.from(container.querySelectorAll<HTMLElement>(".rs-li:not([data-gap])"));
    const rankOf = (title: string) => rows.find((r) => r.textContent?.includes(title))?.querySelector(".rs-rk")?.textContent;
    expect(rankOf("Sample Song 99")).toBe("4");
    expect(rankOf("Sample Song 4")).toBe("5");
    expect(rankOf("Sample Song 3")).toBe("3");
    expect(rows.find((r) => r.textContent?.includes("Sample Song 15"))).toHaveAttribute("data-collapsed", "true");
  });
});

describe("RatingChangeSheet 게이지(80% 모델)", () => {
  it("경계에서 먼 점수도 진척이 보이고(왼쪽 구간 비율), 라벨은 티어 이름(줄임)+점수다", () => {
    const rainbow = tier("RAINBOW_GRADIENT", "Rainbow Gradient", 9000, ["Iridescent", 9500]);
    const { container } = render(
      <RatingChangeSheet
        data={data({ totalBefore: 9080.93, totalAfter: 9080.98, delta: 0.05, tierBefore: rainbow, tierAfter: rainbow })}
        onClose={() => {}}
        onViewRating={() => {}}
      />,
    );
    const segs = container.querySelectorAll<HTMLElement>(".rs-seg > div");
    expect(parseFloat(segs[0].style.width)).toBeCloseTo(16.196, 2);
    expect(segs[1].style.width).toBe("0%");
    const ticks = container.querySelector(".rs-ticks") as HTMLElement;
    expect(ticks.querySelector(".l")?.textContent).toBe("Rainbow Gr.9,000");
    expect(ticks.querySelector(".m")?.textContent).toBe("Iridescent9,500");
    expect(ticks.querySelector(".r")).toBeNull();
    expect(container.querySelector(".rs-seg[data-seg='a']")).not.toBeNull();
    expect(container.querySelector(".rs-seg[data-seg='b']")).not.toBeNull();
  });
  it("이미 최상위 티어: 눈금 없이 가득 찬 막대, 최고 티어 줄", () => {
    const { container } = render(
      <RatingChangeSheet
        data={data({ totalBefore: 11520, totalAfter: 11525.5, delta: 5.5, tierBefore: HSB, tierAfter: HSB })}
        onClose={() => {}}
        onViewRating={() => {}}
      />,
    );
    const segs = container.querySelectorAll<HTMLElement>(".rs-seg > div");
    expect(segs[0].style.width).toBe("100%");
    expect(segs[1].style.width).toBe("100%");
    expect(container.querySelector(".rs-dot")).toBeNull();
    expect(container.querySelector(".rs-ticks .m")).toBeNull();
    expect(screen.getAllByText(/최고 티어/).length).toBeGreaterThan(0);
  });
  it("경계 점수를 모르는 비정상 데이터는 게이지 없이 다음 티어 줄만 보인다", () => {
    const bad = { ...PURPLE, nextMinScore: null };
    const { container } = render(
      <RatingChangeSheet data={data({ tierBefore: bad, tierAfter: bad })} onClose={() => {}} onViewRating={() => {}} />,
    );
    expect(container.querySelector(".rs-gauge")).toBeNull();
    expect(container.querySelector(".rs-until")).not.toBeNull();
  });
  it("칩 칸 크기는 칩(lg) 실제 크기를 CSS 변수로 받는다", () => {
    render(<RatingChangeSheet data={data({})} onClose={() => {}} onViewRating={() => {}} />);
    const dlg = document.querySelector("dialog") as HTMLElement;
    expect(parseFloat(dlg.style.getPropertyValue("--rs-chip-w"))).toBeGreaterThan(100);
  });
});
