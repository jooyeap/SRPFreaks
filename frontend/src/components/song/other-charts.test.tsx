import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OtherCharts, type OtherChart } from "@/components/song/TableContext";

function chart(id: number, over: Partial<OtherChart> = {}): OtherChart {
  return { id, part: "GUITAR", difficulty: "MASTER", level: 9.2, href: `/songs/1?chart=${id}`, mine: null, ...over };
}

describe("이 곡의 다른 채보", () => {
  it("채보 칩과 기록 알약으로 보이고, 링크 이름은 띄어 읽힌다", () => {
    render(<OtherCharts charts={[chart(1, { mine: { rate: 81.3, fullCombo: false, stage: "S" } })]} />);
    const link = screen.getByRole("link", { name: "Guitar MAS 9.20, 달성 단계 S, 81.30" });
    expect(link).toHaveClass("min-h-[46px]"); // 누르는 높이 44px 이상
    expect(link.querySelector("[data-difficulty='MASTER']")).toHaveTextContent("GuitarMAS 9.20");
    expect(link.querySelector("[data-stage='S']")).toHaveClass("stage-chip");
    expect(link).toHaveTextContent("S81.30"); // 단계가 먼저, 달성률이 뒤
  });

  it("100.00은 MAX로 보이고 읽힌다", () => {
    render(<OtherCharts charts={[chart(1, { mine: { rate: 100, fullCombo: true, stage: "EXC" } })]} />);
    expect(screen.getByRole("link", { name: "Guitar MAS 9.20, 달성 단계 EXC, MAX" })).toHaveTextContent("EXCMAX");
  });

  it("기록 없음(null)과 알 수 없음(undefined)을 구분한다", () => {
    render(<OtherCharts charts={[chart(1), chart(2, { part: "BASS", mine: undefined })]} />);
    expect(screen.getByRole("link", { name: "Guitar MAS 9.20, 기록 없음" })).toHaveTextContent("기록 없음");
    expect(screen.getByRole("link", { name: "Bass MAS 9.20" })).toHaveTextContent(/^BassMAS 9\.20$/);
  });

  it.each([
    [4, 4, false],
    [5, 3, true],
  ])("다른 채보가 %i개면 처음에 %i줄을 보인다", (total, rows, foldable) => {
    render(<OtherCharts charts={Array.from({ length: total }, (_, i) => chart(i + 1))} />);
    const card = screen.getByRole("region", { name: "이 곡의 다른 채보" });
    expect(within(card).getAllByRole("link")).toHaveLength(rows);
    expect(within(card).queryByRole("button", { name: `${total}개 모두 보기` }) !== null).toBe(foldable);
  });
});
