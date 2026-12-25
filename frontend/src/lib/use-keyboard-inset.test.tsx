import { act, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";

/** 테스트용 가짜 브라우저에는 visualViewport가 없어서 같은 모양의 값을 넣는다 */
class FakeViewport extends EventTarget {
  height = 660;
  offsetTop = 0;
  scale = 1;
}

function Sheet({ active = true }: { active?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useKeyboardInset(ref, active);
  return (
    <div ref={ref} data-testid="sheet">
      <input aria-label="메모" />
    </div>
  );
}

describe("useKeyboardInset", () => {
  let viewport: FakeViewport;
  const change = (next: Partial<Pick<FakeViewport, "height" | "offsetTop" | "scale">>) =>
    act(() => {
      Object.assign(viewport, next);
      viewport.dispatchEvent(new Event("resize"));
    });

  beforeEach(() => {
    viewport = new FakeViewport();
    vi.stubGlobal("visualViewport", viewport);
    vi.stubGlobal("innerHeight", 660);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("키보드가 뜨면 창 바닥을 키보드 위로 올리고, 닫히면 원래대로 돌린다", () => {
    const { getByTestId } = render(<Sheet />);
    const sheet = getByTestId("sheet");
    expect(sheet.style.bottom).toBe("");
    change({ height: 402 }); // 키보드 258px
    expect(sheet.style.bottom).toBe("258px");
    expect(sheet.style.maxHeight).toBe("394px");
    change({ height: 660 });
    expect(sheet.style.bottom).toBe("");
    expect(sheet.style.maxHeight).toBe("");
  });

  it("브라우저가 화면을 위로 민 만큼(offsetTop)은 뺀다", () => {
    const { getByTestId } = render(<Sheet />);
    change({ height: 402, offsetTop: 100 });
    expect(getByTestId("sheet").style.bottom).toBe("158px");
  });

  it("주소창 정도의 작은 변화와 두 손가락 확대는 키보드로 보지 않는다", () => {
    const { getByTestId } = render(<Sheet />);
    change({ height: 610 });
    expect(getByTestId("sheet").style.bottom).toBe("");
    change({ height: 330, scale: 2 });
    expect(getByTestId("sheet").style.bottom).toBe("");
  });

  it("키보드가 뜬 뒤 입력 중인 칸이 보이게 스크롤한다", () => {
    const { getByLabelText } = render(<Sheet />);
    const input = getByLabelText("메모");
    input.scrollIntoView = vi.fn();
    input.focus();
    change({ height: 402 });
    expect(input.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });

  it("창이 닫혀 있거나 visualViewport가 없으면 아무것도 하지 않는다", () => {
    viewport.height = 402;
    const closed = render(<Sheet active={false} />);
    expect(closed.getByTestId("sheet").style.bottom).toBe("");
    closed.unmount();
    vi.stubGlobal("visualViewport", undefined);
    expect(render(<Sheet />).getByTestId("sheet").style.bottom).toBe("");
  });
});
