import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SongCompactBar } from "@/components/song/SongCompactBar";
import type { SongChartResponse } from "@/lib/api-types";
import { resetShowJacketsForTest, setJacketData } from "@/lib/jackets";
import { useCollapsingHeader, useSongBarScrollPadding } from "@/lib/use-collapsing-header";

const chart: SongChartResponse = { id: 10, songId: 1, instrumentPart: "GUITAR", difficultyType: "MASTER", level: 9.4, noteCount: null };

beforeEach(() => {
  resetShowJacketsForTest();
  setJacketData({ enabled: true, jackets: {} });
});
afterEach(() => {
  setJacketData(null);
  resetShowJacketsForTest();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("SongCompactBar", () => {
  it("고정 바: 곡명이 화면의 제목(h1)이고 뒤로가기와 `Guitar · MAS 9.40`이 있다", () => {
    render(<SongCompactBar songId={1} title="테스트곡" chart={chart} back={<button type="button">뒤로</button>} />);
    const bar = screen.getByTestId("song-compact-bar");
    expect(within(bar).getByRole("heading", { level: 1, name: "테스트곡" })).toHaveClass("truncate");
    expect(bar).toHaveTextContent("Guitar · MAS 9.40");
    expect(within(bar).getByRole("button", { name: "뒤로" })).toBeInTheDocument();
    expect(bar).toHaveClass("sticky", "z-20");
  });

  it("겹쳐 두는 바: 통째로 aria-hidden이고 제목·버튼 같은 의미 있는 요소가 없다", () => {
    render(<SongCompactBar floating songId={1} title="테스트곡" chart={chart} />);
    const bar = screen.getByTestId("song-compact-bar");
    expect(bar).toHaveAttribute("aria-hidden", "true");
    expect(bar.querySelectorAll("h1, h2, a, button, [tabindex]")).toHaveLength(0);
  });

  it("재킷을 끄면 재킷 칸이 없다", () => {
    setJacketData(null);
    const { container } = render(<SongCompactBar floating songId={1} title="테스트곡" chart={chart} />);
    expect(container.querySelector('[data-collapse="bar-jacket"]')).toBeNull();
  });
});

describe("useCollapsingHeader", () => {
  let renders = 0;
  function Screen() {
    renders += 1;
    const ref = useCollapsingHeader("1");
    useSongBarScrollPadding();
    return (
      <div ref={ref}>
        <SongCompactBar floating songId={1} title="테스트곡" chart={chart} />
        <div data-collapse="jacket" data-testid="jacket" />
        <h1 data-collapse="title">테스트곡</h1>
        <p data-collapse="meta">아티스트</p>
      </div>
    );
  }
  /** jsdom은 배치를 계산하지 않아서 필요한 상자만 돌려준다 */
  function stubLayout() {
    const boxes: Record<string, [number, number, number, number]> = {
      jacket: [16, 141, 104, 104],
      title: [134, 139, 210, 25],
      bar: [16, 81, 328, 0],
      "bar-bg": [0, 81, 360, 56],
      "bar-jacket": [70, 89, 40, 40],
      "bar-title": [121, 90, 223, 21],
    };
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const name = this.dataset.collapse ?? "";
      const [x, y, w, h] = boxes[name] ?? [0, 0, 0, 0];
      // 보통 요소는 스크롤한 만큼 올라가고, 바는 화면 맨 위에서 멈춘다(sticky)
      return new DOMRect(x, y - (name.startsWith("bar") ? Math.min(window.scrollY, 81) : window.scrollY), w, h);
    });
  }
  function setScroll(y: number) {
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
  }
  afterEach(() => setScroll(0));

  it("스크롤이 여러 번 와도 한 프레임에 한 번만 고치고 React는 다시 그리지 않는다", () => {
    stubLayout();
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
    render(<Screen />);
    renders = 0;
    setScroll(133);
    for (let i = 0; i < 5; i += 1) window.dispatchEvent(new Event("scroll"));
    expect(frames).toHaveLength(1);
    act(() => frames[0](0));
    expect(renders).toBe(0);

    const bar = screen.getByTestId("song-compact-bar");
    const bg = bar.querySelector<HTMLElement>('[data-collapse="bar-bg"]');
    expect(bg?.style.opacity).toBe("1");
    expect(bg?.dataset.on).toBe("true");
    expect(screen.getByTestId("jacket").style.opacity).toBe("0");
    expect(screen.getByText("아티스트").style.opacity).toBe("0");

    // 다시 올리면 원래 모습
    setScroll(0);
    window.dispatchEvent(new Event("scroll"));
    act(() => frames[1](0));
    expect(screen.getByTestId("jacket").style.opacity).toBe("");
    expect(screen.getByTestId("jacket").style.transform).toBe("");
    expect(bg?.style.opacity).toBe("0");
  });

  it("이미 내려간 상태로 열려도(뒤로 가기) 바로 모인 모습이고, 떠나면 스크롤 여백을 지운다", () => {
    stubLayout();
    setScroll(500);
    const view = render(<Screen />);
    expect(screen.getByTestId("song-compact-bar").querySelector<HTMLElement>('[data-collapse="bar-bg"]')?.style.opacity).toBe("1");
    expect(screen.getByTestId("jacket").style.opacity).toBe("0");
    expect(document.documentElement.style.scrollPaddingTop).toContain("64px");
    view.unmount();
    expect(document.documentElement.style.scrollPaddingTop).toBe("");
  });

  it("움직임 줄이기에서는 원래 요소를 옮기거나 흐리지 않고 바만 보인다", () => {
    stubLayout();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("prefers-reduced-motion"), addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    render(<Screen />);
    setScroll(133);
    window.dispatchEvent(new Event("scroll"));
    const bar = screen.getByTestId("song-compact-bar");
    expect(bar.querySelector<HTMLElement>('[data-collapse="bar-bg"]')?.style.opacity).toBe("1");
    expect(screen.getByTestId("jacket").style.transform).toBe("");
    expect(screen.getByTestId("jacket").style.opacity).toBe("");
    expect(screen.getByText("아티스트").style.opacity).toBe("");
  });
});
