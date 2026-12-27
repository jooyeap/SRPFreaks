import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StageRatePill } from "@/components/table/StageRatePill";

// D104: 알약 줄 높이(18px)와 달성률 칸 줄 높이가 같아야 숫자가 위로 쏠리지 않는다.
describe("StageRatePill 세로 맞춤", () => {
  it("랭크 칸과 달성률 칸 모두 줄 높이 18px", () => {
    render(<StageRatePill stage="S" rate={92.93} />);
    expect(screen.getByLabelText("달성 단계 S")).toHaveClass("leading-[18px]");
    expect(screen.getByText("92.93")).toHaveClass("leading-[18px]");
  });

  it("align=end도 같은 줄 높이를 쓰고 오른쪽 정렬·여백은 그대로", () => {
    render(<StageRatePill stage="SS" rate={96} align="end" />);
    const rate = screen.getByText("96.00");
    expect(rate).toHaveClass("leading-[18px]", "pr-1", "text-right");
    expect(screen.getByLabelText("달성 단계 SS")).toHaveClass("leading-[18px]");
  });

  it("기록이 없으면 빈 알약 대신 `기록 없음` 글자를 오른쪽 정렬로 둔다", () => {
    const { container } = render(<StageRatePill stage={null} rate={null} />);
    expect(container).toHaveTextContent(/^기록 없음$/);
    expect(screen.getByText("기록 없음")).toHaveClass("text-right", "whitespace-nowrap", "text-fg-dim");
  });
});

// 곡 목록 모바일 줄용 size 추가(2026-12-20): 기본 모양은 그대로여야 서열표·마이페이지 등이 바뀌지 않는다.
describe("StageRatePill size", () => {
  it("기본(size 없음)은 예전 클래스 그대로", () => {
    const { container } = render(<StageRatePill stage="S" rate={92.93} />);
    const pill = container.firstElementChild as HTMLElement;
    expect(pill.className.split(/\s+/).sort()).toEqual(
      "inline-flex w-[72px] shrink-0 overflow-hidden rounded font-num text-[11px] font-bold leading-[18px]".split(" ").sort(),
    );
    expect(screen.getByLabelText("달성 단계 S").className.split(/\s+/).sort()).toEqual("stage-chip w-7 shrink-0 text-center leading-[18px]".split(" ").sort());
    expect(screen.getByText("92.93").className.split(/\s+/).sort()).toEqual("flex-1 bg-table-head text-xs leading-[18px] tabular-nums text-center stage-text".split(" ").sort());
  });

  it("compact는 24px·12px·600·최소 폭 84px, 단계 칸 최소 폭 32px·패딩 5px", () => {
    const { container } = render(<StageRatePill stage="FC" rate={99} size="compact" />);
    expect(container.firstElementChild).toHaveClass("h-6", "min-w-[84px]", "text-xs", "font-semibold");
    expect(container.firstElementChild).not.toHaveClass("w-[72px]", "font-bold");
    expect(screen.getByLabelText("달성 단계 FC")).toHaveClass("min-w-8", "px-[5px]");
  });

  it("기록이 없으면 compact도 `기록 없음` 글자다", () => {
    const { container } = render(<StageRatePill stage={null} rate={null} size="compact" />);
    expect(container.firstElementChild!.textContent).toBe("기록 없음");
  });
});

// 바깥 줄에 data-stage가 없는 화면(곡 상세 다른 곡, 검색 결과)에서 숫자가 흰색으로 남던 것을 알약에서 고쳤다(2026-12-27).
describe("StageRatePill 달성률 색", () => {
  it.each(["C", "B", "A", "S", "S+", "SS", "FC", "EXC"] as const)("%s: 숫자 칸이 스스로 단계 색을 정한다", (stage) => {
    render(<StageRatePill stage={stage} rate={90.12} />);
    expect(screen.getByText("90.12")).toHaveClass("stage-text");
    expect(screen.getByText("90.12")).toHaveAttribute("data-stage", stage);
  });

  it("바깥 줄의 단계가 달라도 알약의 단계를 따른다", () => {
    render(
      <div data-stage="C">
        <StageRatePill stage="SS" rate={96} />
      </div>,
    );
    expect(screen.getByText("96.00").closest("[data-stage]")).toHaveAttribute("data-stage", "SS");
  });
});
