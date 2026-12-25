import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { SongDetailTabs, type SongDetailTabItem } from "@/components/song/SongDetailTabs";
import { NearbyFolders, TierProgressCard } from "@/components/song/TierProgressCards";
import type { TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import type { SongDetailTab } from "@/lib/song-detail-tab";

describe("SongDetailTabs", () => {
  const rating = vi.fn(() => <input aria-label="목표" />);
  const tabs: SongDetailTabItem[] = [
    { key: "compare", label: "비교", render: () => <p>비교 내용</p> },
    { key: "rating", label: "레이팅", render: rating },
    { key: "info", label: "서열표", render: () => <p>서열표 내용</p> },
  ];
  function Host() {
    const [tab, setTab] = useState<SongDetailTab>("compare");
    return <SongDetailTabs tabs={tabs} value={tab} onChange={setTab} />;
  }
  const tab = (name: string) => screen.getByRole("tab", { name });

  it("열지 않은 탭은 그리지 않고, 한 번 연 탭은 숨겨 두어 넣던 값이 남는다", () => {
    rating.mockClear();
    render(<Host />);
    expect(rating).not.toHaveBeenCalled();
    fireEvent.click(tab("레이팅"));
    fireEvent.change(screen.getByLabelText("목표"), { target: { value: "9500" } });
    fireEvent.click(tab("비교"));
    expect(screen.queryByRole("textbox")).toBeNull(); // 숨겨져 있다
    expect(screen.getByText("비교 내용")).toBeVisible();
    fireEvent.click(tab("레이팅"));
    expect(screen.getByRole("textbox")).toHaveValue("9500");
  });

  it("고른 탭만 Tab 키로 들어가고, 화살표·Home·End로 옮기면 바로 선택되며 초점도 옮겨 간다", () => {
    render(<Host />);
    expect(tab("비교")).toHaveAttribute("tabindex", "0");
    expect(tab("레이팅")).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(tab("비교"), { key: "ArrowRight" });
    expect(tab("레이팅")).toHaveAttribute("aria-selected", "true");
    expect(tab("레이팅")).toHaveFocus();
    fireEvent.keyDown(tab("레이팅"), { key: "End" });
    expect(tab("서열표")).toHaveFocus();
    fireEvent.keyDown(tab("서열표"), { key: "ArrowRight" });
    expect(tab("비교")).toHaveFocus();
    fireEvent.keyDown(tab("비교"), { key: "ArrowLeft" });
    expect(tab("서열표")).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(tab("서열표"), { key: "Home" });
    expect(tab("비교")).toHaveAttribute("aria-selected", "true");
  });

  it("탭과 내용이 서로를 가리킨다", () => {
    render(<Host />);
    const panel = screen.getByRole("tabpanel", { name: "비교" });
    expect(tab("비교")).toHaveAttribute("aria-controls", panel.id);
    expect(tab("서열표")).not.toHaveAttribute("aria-controls");
  });
});

const counts = { exc: 1, fc: 1, ss: 1, sPlus: 2, s: 1, belowS: 0 };
const entry = (rate: number | null) => ({ mine: rate === null ? null : { rate, fullCombo: false, stage: "S+" } }) as unknown as TableEntryResponse;
function group(tier: number | null, over: Partial<TierGroupResponse> = {}): TierGroupResponse {
  return { tier, total: 8, recorded: 6, ...counts, averageRecorded: 92.1, averageWithZero: 69, entries: [], ...over };
}

describe("TierProgressCard", () => {
  const mine = entry(93.12);
  const entries = [entry(100), entry(97), entry(95), mine, entry(90), entry(82), entry(null), entry(null)];

  it("비율·기록 수·내 평균·이 곡의 순서와 단계별 개수를 보이고 폴더로 간다", () => {
    render(<TierProgressCard group={group(7.2, { entries })} entry={mine} />);
    const card = screen.getByRole("region", { name: "7.2 진행도" });
    expect(card).toHaveTextContent("75%");
    expect(card).toHaveTextContent("기록6 / 8곡");
    expect(card).toHaveTextContent("내 평균92.10%");
    expect(card).toHaveTextContent("이 곡6곡 중 4번째");
    // 칸은 장식이고 같은 내용이 글자로 있다
    expect(within(card).getByText("EXC 1, FC 1, SS 1, S+ 2, S 1, S 미만 0")).toHaveClass("sr-only");
    expect(within(card).getByRole("link", { name: /폴더 보기/ })).toHaveAttribute("href", "/table/folder/7.2");
    // 요약 줄과 겹치는 추천·레벨은 없다
    expect(card).not.toHaveTextContent("추천");
    expect(card).not.toHaveTextContent("레벨");
  });

  it("이 곡의 기록이 없으면 `기록 없음`, 묶음에 기록이 없으면 평균은 `–`, 미정이면 폴더 링크가 없다", () => {
    const none = entry(null);
    render(<TierProgressCard group={group(null, { entries: [none], recorded: 0, averageRecorded: null })} entry={none} />);
    const card = screen.getByRole("region", { name: "미정 진행도" });
    expect(card).toHaveTextContent("이 곡기록 없음");
    expect(card).toHaveTextContent("내 평균–");
    expect(within(card).queryByRole("link")).toBeNull();
  });
});

describe("NearbyFolders", () => {
  const groups = [7.2, 7.0, 6.8, 6.6, 6.4, 6.2].map((tier) => group(tier));

  it("줄 전체가 그 폴더로 가는 링크이고 지금 난이도만 강조한다", () => {
    render(<NearbyFolders groups={groups} tier={6.8} />);
    const links = within(screen.getByRole("list")).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["7.2", "7.0", "6.8", "6.6", "6.4"].map((tier) => `/table/folder/${tier}`));
    expect(links[2]).toHaveAttribute("aria-current", "true");
    expect(links.filter((a) => a.hasAttribute("aria-current"))).toHaveLength(1);
    expect(screen.getAllByTestId("current-folder")).toHaveLength(1);
    expect(links[2]).toHaveAccessibleName("6.8 폴더, 기록 6/8곡, EXC 1, FC 1, SS 1, S+ 2, S 1, S 미만 0");
  });

  it("미정 채보면 카드를 그리지 않는다", () => {
    const { container } = render(<NearbyFolders groups={groups} tier={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
