import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MyRecordCard } from "@/components/song/MyRecordCard";
import type { RecordResponse } from "@/lib/records";
import type { AchievementStage } from "@/lib/types";

const chart = { part: "GUITAR", difficulty: "MASTER", level: 9.4 } as const;

/** 카드는 최고 기록에서 날짜만 읽는다 */
function bestRecord(rate: number, stage: AchievementStage): RecordResponse {
  return {
    id: 1, songDifficultyId: 10, songId: 1, title: "테스트곡", part: "GUITAR", difficulty: "MASTER", level: 9.4,
    noteOption: "SUPER_RANDOM_PLUS", achievementRate: rate, fullCombo: stage === "FC" || stage === "EXC", stage,
    playedAt: "2026-12-23T03:00:00Z", platform: null, memo: null,
    createdAt: "2026-12-23T03:00:00Z", updatedAt: "2026-12-23T03:00:00Z",
  };
}

function renderRecord(rate: number, stage: AchievementStage, emphasizeSrn = false) {
  render(
    <MyRecordCard
      mine={{ rate, fullCombo: stage === "FC" || stage === "EXC", stage }}
      best={bestRecord(rate, stage)}
      chart={chart}
      emphasizeSrn={emphasizeSrn}
      onRecord={() => {}}
    />,
  );
  return screen.getByTestId("my-record-box");
}

/** 막대가 채워진 비율(%). 70.00이 0, 100.00이 100 */
function fillPercent(): number {
  return Number.parseFloat(screen.getByTestId("stage-progress-fill").style.width);
}

function tickNames(): (string | null)[] {
  return [...screen.getByTestId("stage-progress").querySelectorAll("[data-tick]")].map((el) => el.getAttribute("data-tick"));
}

describe("내 기록 카드: 단계 색 상자와 70~100 막대", () => {
  // 채움 = (달성률 - 70) / 30
  it.each([
    { rate: 93.12, stage: "S+", text: "93.12", gap: "SS까지 1.88%", fill: 77.0667 },
    { rate: 97.4, stage: "FC", text: "97.40", gap: "EXC까지 2.60%", fill: 91.3333 },
    // FC는 SS보다 높은 단계라 95 미만이어도 다음은 EXC다
    { rate: 90, stage: "FC", text: "90.00", gap: "EXC까지 10.00%", fill: 66.6667 },
    { rate: 78.3, stage: "A", text: "78.30", gap: "S까지 1.70%", fill: 27.6667 },
    { rate: 71.5, stage: "B", text: "71.50", gap: "A까지 1.50%", fill: 5 },
    { rate: 70, stage: "B", text: "70.00", gap: "A까지 3.00%", fill: 0 },
  ] as const)("$rate $stage: `$gap`, 날짜, 막대", ({ rate, stage, text, gap, fill }) => {
    const box = renderRecord(rate, stage);

    expect(within(box).getByText(text)).toBeInTheDocument();
    expect(within(box).getByLabelText(`달성 단계 ${stage}`)).toBeInTheDocument();
    expect(box).toHaveTextContent(gap);
    expect(box).toHaveTextContent("2026-12-23");
    expect(box).toHaveAttribute("data-stage", stage);
    expect(box).toHaveClass("stage-box");
    expect(box.querySelector(".stage-bar")).not.toBeNull(); // 왼쪽 단계 색 막대는 모든 단계에 있다
    expect(fillPercent()).toBeCloseTo(fill, 3);
    expect(tickNames()).toEqual(["A", "S", "S+", "SS"]);
    expect(screen.getByTestId("stage-progress")).toHaveAttribute("aria-hidden", "true");
  });

  it("지난 단계 글자만 밝다 (93.12는 S+까지, SS는 아직)", () => {
    renderRecord(93.12, "S+");
    const progress = within(screen.getByTestId("stage-progress"));
    for (const name of ["A", "S", "S+"]) expect(progress.getByText(name)).toHaveClass("text-fg-sub");
    expect(progress.getByText("SS")).toHaveClass("text-fg-dim");
  });

  it.each([
    { rate: 65.2, stage: "B", gap: "A까지 7.80%" },
    { rate: 69.99, stage: "B", gap: "A까지 3.01%" },
    { rate: 68, stage: "FC", gap: "EXC까지 32.00%" },
    { rate: 40, stage: "C", gap: "B까지 23.00%" },
  ] as const)("70 미만($rate $stage)은 막대와 단계 글자 없이 남은 달성률과 날짜만", ({ rate, stage, gap }) => {
    const box = renderRecord(rate, stage);
    expect(screen.queryByTestId("stage-progress")).not.toBeInTheDocument();
    expect(box).toHaveTextContent(gap);
    expect(box).toHaveTextContent("2026-12-23");
    expect(box.querySelector(".stage-bar")).not.toBeNull();
  });

  it("100.00은 MAX, 끊지 않은 가득 찬 막대이고 남은 달성률과 단계 글자가 없다", () => {
    const box = renderRecord(100, "EXC");
    expect(within(box).getByText("MAX")).toHaveClass("stage-grad-text");
    expect(fillPercent()).toBe(100);
    expect(tickNames()).toEqual([]);
    expect(screen.getByTestId("stage-progress")).toHaveTextContent("");
    expect(box).not.toHaveTextContent("까지");
    expect(box).toHaveTextContent("2026-12-23");
  });

  it("점수 글자는 FC/EXC만 그라데이션이고 빛(tier-score)은 쓰지 않는다", () => {
    renderRecord(93.12, "S+");
    const rate = screen.getByText("93.12");
    expect(rate).toHaveClass("text-fg");
    expect(rate).not.toHaveClass("stage-grad-text");
    expect(rate).not.toHaveClass("tier-score");
  });

  it("SRN+ 강조: 단계 색 상자 안에 `SRN+` 글자와 안내 문장이 함께 있다", () => {
    const box = renderRecord(93.12, "S+", true);
    expect(within(box).getByText("SRN+")).toBeInTheDocument();
    expect(box).toHaveTextContent("SS까지 1.88%");
    expect(screen.getByText("서열표는 SRN+, Premium Free, S 랭 기준입니다.")).toBeInTheDocument();
  });

  it("기록 없음: 색 없는 상자에 `–`와 `미플레이`", () => {
    render(<MyRecordCard mine={null} best={null} noRecordKnown chart={chart} emphasizeSrn={false} onRecord={() => {}} />);
    const box = screen.getByTestId("my-record-box");
    expect(box).toHaveTextContent(/^–미플레이$/);
    expect(box).not.toHaveClass("stage-box");
    expect(box).not.toHaveAttribute("data-stage");
    expect(box.querySelector(".stage-bar")).toBeNull();
    expect(screen.queryByTestId("stage-progress")).not.toBeInTheDocument();
  });

  it("아직 기록을 확인하지 못했으면(불러오는 중·실패) `미플레이`라고 단정하지 않는다", () => {
    render(<MyRecordCard mine={null} best={null} chart={chart} emphasizeSrn={false} onRecord={() => {}} />);
    expect(screen.getByTestId("my-record-box")).toHaveTextContent(/^––$/);
  });
});
