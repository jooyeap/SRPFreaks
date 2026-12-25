import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TierFolderNav } from "@/components/table/TierFolderNav";
import type { TierGroupResponse } from "@/lib/api-types";

function group(over: Partial<TierGroupResponse>): TierGroupResponse {
  return { tier: 5.8, total: 10, recorded: 4, exc: 0, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 4, averageRecorded: 80, averageWithZero: 32, entries: [], ...over };
}

// 서버 순서: 높은 난이도 먼저
const groups = [group({ tier: 5.9 }), group({ tier: 5.8, total: 12, recorded: 3 }), group({ tier: 5.7, total: 3, recorded: 3 })];

describe("TierFolderNav (칩 띠)", () => {
  it("머리의 `‹ ›` 이웃 버튼은 없다 (아래 고정 막대가 맡는다)", () => {
    render(<TierFolderNav groups={groups} currentTier={5.8} />);
    expect(screen.queryByRole("navigation", { name: "인접 난이도" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /이전 난이도|다음 난이도/ })).not.toBeInTheDocument();
  });

  it("칩 띠는 낮은 난이도부터 모든 난이도를 보이고 지금 것에 aria-current를 준다", () => {
    render(<TierFolderNav groups={groups} currentTier={5.8} />);
    const strip = screen.getByRole("navigation", { name: "난이도 목록" });
    const links = within(strip).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/table/folder/5.7", "/table/folder/5.8", "/table/folder/5.9"]);
    expect(links[0]).toHaveTextContent("3/3");
    expect(links.filter((l) => l.getAttribute("aria-current") === "page")).toEqual([links[1]]);
  });

  it("전부 기록한 난이도만 완료 색(data-done)이 붙는다", () => {
    render(<TierFolderNav groups={groups} currentTier={5.8} />);
    const items = within(screen.getByRole("navigation", { name: "난이도 목록" })).getAllByRole("listitem");
    expect(items[0]).toHaveAttribute("data-done", "true"); // 5.7 = 3/3
    expect(items[1]).not.toHaveAttribute("data-done");
  });

  it("숫자 색은 전곡 S 이상일 때만 가장 낮은 단계 색이고, S 미만이 섞이면 색이 없다 (타일과 같은 규칙)", () => {
    const mixed = group({ tier: 5.6, total: 3, recorded: 3, ss: 2, belowS: 1 });
    const full = group({ tier: 5.7, total: 3, recorded: 3, ss: 2, sPlus: 1, belowS: 0 });
    render(<TierFolderNav groups={[group({ tier: 5.8 }), full, mixed]} currentTier={5.8} />);
    expect(screen.getByText("5.7")).toHaveAttribute("data-stage", "S+");
    expect(screen.getByText("5.7")).toHaveClass("stage-text");
    expect(screen.getByText("5.6")).not.toHaveAttribute("data-stage");
    expect(screen.getByText("5.6")).toHaveClass("text-fg");
  });

  it("없는 난이도면 아무것도 그리지 않는다", () => {
    const { container } = render(<TierFolderNav groups={groups} currentTier={7.7} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("D68: 지금 칩을 가운데로 맞출 때 칩 띠의 가로 스크롤만 옮기고 페이지 세로 스크롤(scrollIntoView)은 건드리지 않는다", () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const rect = (left: number, width: number): DOMRect => ({ left, width, right: left + width, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.tagName === "A" && this.getAttribute("aria-current") === "page") return rect(500, 50); // 지금 칩: 가운데 525
      if (this.tagName === "UL") return rect(0, 360); // 칩 띠: 가운데 180
      return rect(0, 0);
    });
    render(<TierFolderNav groups={groups} currentTier={5.8} />);
    const strip = within(screen.getByRole("navigation", { name: "난이도 목록" })).getByRole("list");
    expect(strip.scrollLeft).toBe(345); // 525 - 180
    expect(scrollIntoView).not.toHaveBeenCalled();
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    vi.restoreAllMocks();
  });

  describe("양 끝 흐림 (D113 개정)", () => {
    const strip = () => within(screen.getByRole("navigation", { name: "난이도 목록" })).getByRole("list");
    /** 띠 폭 300, 칩 전체 1000 → 끝까지 가면 scrollLeft 700 */
    function size(scrollWidth = 1000) {
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
      vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(scrollWidth);
      vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => frames.push(fn));
    }
    function scroll(left: number) {
      strip().scrollLeft = left;
      fireEvent.scroll(strip());
      fireEvent.scroll(strip());
      expect(frames.length).toBeLessThanOrEqual(1); // 여러 번 스크롤해도 한 프레임에 한 번만 잰다
      frames.splice(0).forEach((fn) => fn(0));
      return [strip().hasAttribute("data-more-left"), strip().hasAttribute("data-more-right")];
    }
    const frames: FrameRequestCallback[] = [];
    afterEach(() => {
      frames.length = 0;
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    it("더 스크롤할 것이 있는 쪽만 표시한다: 처음은 오른쪽만, 중간은 양쪽, 끝은 왼쪽만", () => {
      size();
      render(<TierFolderNav groups={groups} currentTier={5.8} />);
      expect(scroll(0)).toEqual([false, true]);
      expect(scroll(300)).toEqual([true, true]);
      expect(scroll(699.5)).toEqual([true, false]); // 배율 때문에 끝이 소수로 끝나도 끝으로 본다
    });

    it("칩이 모두 들어가면 어느 쪽도 흐리지 않는다", () => {
      size(300);
      render(<TierFolderNav groups={groups} currentTier={5.8} />);
      expect(scroll(0)).toEqual([false, false]);
    });

    it("키보드로 간 칩이 흐린 자리에 걸리면 44px 안쪽으로 옮기고, 이미 안쪽이면 그대로 둔다", () => {
      size();
      const rect = (left: number, right: number) => ({ left, right, width: right - left, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) });
      let chip = rect(100, 152);
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        return this.tagName === "UL" ? rect(0, 300) : chip;
      });
      render(<TierFolderNav groups={groups} currentTier={5.8} />);
      const ul = strip(); // 아래에서 matches를 가짜로 바꾸면 역할로 찾을 수 없어서 먼저 잡아 둔다
      const links = within(ul).getAllByRole("link");
      vi.spyOn(HTMLElement.prototype, "matches").mockReturnValue(true); // jsdom에는 키보드 초점(:focus-visible) 구분이 없다
      ul.scrollLeft = 200;
      fireEvent.focusIn(links[0]);
      expect(ul.scrollLeft).toBe(200);
      chip = rect(240, 292); // 오른쪽 흐린 자리(256~300)에 36px 걸림
      fireEvent.focusIn(links[2]);
      expect(ul.scrollLeft).toBe(236);
      chip = rect(20, 72); // 왼쪽 흐린 자리(0~44)에 24px 걸림
      fireEvent.focusIn(links[0]);
      expect(ul.scrollLeft).toBe(212);
    });

    it("화면 끝까지 튀어나가던 음수 여백이 없다", () => {
      render(<TierFolderNav groups={groups} currentTier={5.8} />);
      expect(strip().className).toContain("tier-strip");
      expect(strip().className).not.toMatch(/-mx-|px-/);
    });
  });
});
