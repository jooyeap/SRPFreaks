import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import ko from "../../../messages/ko.json";
import { ChartRow } from "@/components/songs/ChartRow";
import type { ChartRowResponse } from "@/lib/api-types";

// 곡 목록 모바일 줄(2026-12-20): 오른쪽에 `[단계 | 달성률]` 알약 하나. 곡명 옆에는 단계 배지를 따로 두지 않는다.
function renderRow(row: ChartRowResponse) {
  return render(
    <NextIntlClientProvider locale="ko" messages={ko}>
      <ul>
        <ChartRow row={row} />
      </ul>
    </NextIntlClientProvider>,
  );
}

const base: ChartRowResponse = { songDifficultyId: 1, songId: 1, title: "SAMPLE SONG", addedVersion: null, part: "GUITAR", difficulty: "MASTER", level: 9.95, mine: null };

describe("ChartRow 모바일 알약", () => {
  it("기록이 있으면 알약 안에 단계 글자와 달성률이 함께 있다", () => {
    renderRow({ ...base, mine: { rate: 92.93, fullCombo: false, stage: "SS" } });
    const stage = screen.getByLabelText("달성 단계 SS");
    const pill = stage.parentElement!;
    expect(within(pill).getByText("SS")).toBe(stage);
    expect(within(pill).getByText("92.93")).toBeInTheDocument();
  });

  it("달성률 100.00은 MAX로 쓴다", () => {
    renderRow({ ...base, mine: { rate: 100, fullCombo: true, stage: "EXC" } });
    expect(screen.getByText("MAX")).toBeInTheDocument();
    expect(screen.getByLabelText("달성 단계 EXC")).toBeInTheDocument();
  });

  it("기록이 없으면 알약 자리에 `기록 없음` 글자가 있다", () => {
    renderRow(base);
    const pill = screen.getByRole("listitem").lastElementChild!.firstElementChild!;
    expect(pill.textContent).toBe("기록 없음");
    expect(screen.queryByLabelText(/달성 단계/)).toBeNull();
  });

  it("모바일 알약은 compact 크기이고 md 이상은 기본 크기로 돌아간다", () => {
    renderRow({ ...base, mine: { rate: 88, fullCombo: false, stage: "S+" } });
    const pill = screen.getByLabelText("달성 단계 S+").parentElement!;
    expect(pill).toHaveClass("h-6", "min-w-[84px]", "text-xs", "font-semibold", "shrink-0", "md:w-[72px]", "md:text-[11px]", "md:font-bold");
    expect(screen.getByLabelText("달성 단계 S+")).toHaveClass("min-w-8", "px-[5px]");
  });

  it("곡명 옆(채보 알약 묶음)에는 별도 단계 배지가 없고 단계는 한 번만 나온다", () => {
    renderRow({ ...base, mine: { rate: 96, fullCombo: false, stage: "SS" } });
    const left = screen.getByRole("link").parentElement!;
    expect(within(left).queryByLabelText("달성 단계 SS")).toBeNull();
    expect(screen.getAllByLabelText("달성 단계 SS")).toHaveLength(1);
    expect(screen.getAllByText("96.00")).toHaveLength(1);
  });

  it("곡명은 truncate, 알약 칸은 shrink-0", () => {
    renderRow({ ...base, title: "아주 아주 긴 곡명 ".repeat(10) });
    expect(screen.getByText(/아주 아주/)).toHaveClass("truncate");
    expect(screen.getByRole("listitem").lastElementChild).toHaveClass("shrink-0");
    // 폴더 펼침 칸이 긴 곡명 폭만큼 넓어지지 않도록 왼쪽 묶음은 w-0 + flex-1
    expect(screen.getByRole("link").parentElement).toHaveClass("w-0", "flex-1", "min-w-0");
  });
});
