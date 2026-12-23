import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RatingView } from "@/components/rating/RatingView";
import { ToastProvider } from "@/components/Toast";
import type { RatingCandidatesResponse, SkillEntryResponse, SkillResponse } from "@/lib/api-types";

function entry(over: Partial<SkillEntryResponse> = {}): SkillEntryResponse {
  return {
    rank: 1, songDifficultyId: 10, songId: 100, title: "테스트곡", part: "GUITAR", difficulty: "MASTER", level: 9.5, tier: 5.8, pattern: "단일",
    achievementRate: 96.5, fullCombo: false, stage: "SS", ratingConstant: 14, value: 13.2, score: 264, ...over,
  };
}
const skill: SkillResponse = {
  noteOption: "SUPER_RANDOM_PLUS", totalScore: 1125.5, singleScore: 700.25, otherScore: 425.25,
  tier: { key: "ORANGE", displayName: "Orange", minScore: 1000, nextDisplayName: "Orange Gradient", nextMinScore: 1500 },
  singleLimit: 15, otherLimit: 25, single: [entry()], other: [entry({ songDifficultyId: 11, title: "복합곡", pattern: "복합" })],
};
// 순위 범위는 서버가 준 rank에서 읽는다: 일부러 3곡만, 단일 16–18위 / 그 외 26–27위
const candidates: RatingCandidatesResponse = {
  single: {
    entryLine: 180.5,
    items: [
      { entry: entry({ rank: 16, songDifficultyId: 21, title: "후보단일1", score: 175.25 }), gapToEntry: 5.25 },
      { entry: entry({ rank: 17, songDifficultyId: 22, title: "후보단일2", score: 170 }), gapToEntry: 10.5 },
      { entry: entry({ rank: 18, songDifficultyId: 23, title: "후보단일3", score: 100.5 }), gapToEntry: 80 },
    ],
  },
  other: {
    entryLine: 120,
    items: [
      { entry: entry({ rank: 26, songDifficultyId: 31, songId: 301, title: "후보복합1", pattern: "복합", score: 119 }), gapToEntry: 1 },
      { entry: entry({ rank: 27, songDifficultyId: 32, songId: 302, title: "후보복합2", pattern: "복합", score: 110.125 }), gapToEntry: 9.875 },
    ],
  },
};

describe("RatingView 탭 (시안 Me3, D112)", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let candidateResult: () => Response;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const calls = (part: string) => fetchMock.mock.calls.filter((c) => String(c[0]).includes(part));

  function renderView() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <RatingView userId={1} />
        </ToastProvider>
      </QueryClientProvider>,
    );
  }

  beforeEach(() => {
    candidateResult = () => json(candidates);
    fetchMock.mockReset();
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/skills/me/candidates")) return Promise.resolve(candidateResult());
      if (url.includes("/snapshots/status")) return Promise.resolve(json({ available: true, reason: null, replacesToday: false }));
      if (url.includes("/compare-current")) return Promise.resolve(json({ available: false, reason: "NO_SNAPSHOT" }));
      if (url.includes("/snapshots")) return Promise.resolve(json({ content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 }));
      return Promise.resolve(json(skill));
    });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("탭 `레이팅 | 후보곡 | 저장 내역 | 플레이 결산`이 요약 카드 바로 다음에 있고, 처음에는 레이팅 목록이 보인다", async () => {
    renderView();
    const list = await screen.findByRole("tablist", { name: "레이팅 보기" });
    const tabs = within(list).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["레이팅", "후보곡", "저장 내역", "플레이 결산"]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(list).toHaveClass("flex", "gap-0.5", "rounded-xl", "border", "border-line", "bg-card", "p-0.5");
    expect(tabs[0]).toHaveClass("min-h-10", "flex-1", "rounded-lg", "px-1", "text-[13px]", "bg-chip-on-bg", "text-chip-on-fg", "font-bold");
    expect(tabs[1]).toHaveClass("text-fg-sub");
    // 탭 글자는 한 줄이다(일본어 `レーティング`이 360px에서 꺾이던 문제)
    for (const tab of tabs) expect(tab).toHaveClass("whitespace-nowrap");
    const panel = screen.getByRole("tabpanel", { name: "레이팅" });
    expect(tabs[0]).toHaveAttribute("aria-controls", panel.id);
    expect(within(panel).getByRole("region", { name: "단일" })).toBeInTheDocument();
    expect(within(panel).getByRole("region", { name: "복합·이중·삼중" })).toBeInTheDocument();
    // 요약 카드 바로 다음이 탭 줄이고, 그 다음이 탭 내용이다
    expect(screen.getByRole("region", { name: "내 레이팅" }).nextElementSibling).toBe(list);
    expect(list.nextElementSibling).toBe(panel);
    // 열기 전에는 후보곡을 받지 않는다
    expect(calls("/candidates")).toHaveLength(0);
  });

  it("상태 줄·도구 칩은 레이팅 탭 내용의 맨 위(목록 앞)에 있고, 다른 탭에서는 보이지 않는다", async () => {
    renderView();
    const status = await screen.findByRole("region", { name: "레이팅 현황" });
    const panel = screen.getByRole("tabpanel", { name: "레이팅" });
    const chip = within(panel).getByRole("button", { name: /목표 추산/ });
    expect(panel.firstElementChild).toBe(status);
    expect(status.nextElementSibling).toContainElement(chip);
    const single = within(panel).getByRole("region", { name: "단일" });
    expect(chip.compareDocumentPosition(single) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    for (const name of ["후보곡", "저장 내역", "플레이 결산"]) {
      fireEvent.click(screen.getByRole("tab", { name }));
      expect(screen.queryByRole("region", { name: "레이팅 현황" }), name).toBeNull();
      expect(screen.queryByRole("button", { name: /목표 추산|예상 값|카드 이미지/ }), name).toBeNull();
      // 요약 카드는 어느 탭에서나 보인다
      expect(screen.getByRole("region", { name: "내 레이팅" })).toBeInTheDocument();
    }
  });

  it("다른 탭에 다녀오면 상태 줄·도구 칩이 다시 보이고, 펼쳐 둔 도구는 닫혀 있다", async () => {
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: /목표 추산/ }));
    expect(screen.getByRole("button", { name: /목표 추산/ })).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("tab", { name: "후보곡" }));
    fireEvent.click(screen.getByRole("tab", { name: "레이팅" }));
    expect(screen.getByRole("button", { name: /목표 추산/ })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("region", { name: "레이팅 현황" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "저장" })).toBeEnabled();
  });

  it("플레이 결산 탭(D129): 이 기기에 저장된 기록 안내가 보이고 서버에는 따로 요청하지 않는다", async () => {
    renderView();
    fireEvent.click(await screen.findByRole("tab", { name: "플레이 결산" }));
    expect(await screen.findByText("이 기기에 저장된 기록입니다. 브라우저 데이터를 지우거나 기기를 바꾸면 보이지 않습니다.")).toBeInTheDocument();
    expect(screen.getByRole("tabpanel", { name: "플레이 결산" })).toBeInTheDocument();
    expect(calls("/records")).toHaveLength(0);
    expect(calls("/play")).toHaveLength(0);
  });

  it("후보곡 탭: 접지 않고 그룹 두 개를 바로 보이고, 순위 범위는 API 값으로 만들며, 줄마다 순위와 `진입선까지 N점`이 있다", async () => {
    renderView();
    fireEvent.click(await screen.findByRole("tab", { name: "후보곡" }));
    expect(await screen.findByText("레이팅에 반영되지 않은 기록입니다. 점수가 진입선을 넘으면 레이팅 탭 목록에 들어갑니다.")).toBeInTheDocument();
    expect(calls("/skills/me/candidates")).toHaveLength(1);

    const single = screen.getByRole("region", { name: "단일" });
    expect(within(single).getByRole("heading", { name: "단일 16–18위" })).toBeInTheDocument();
    const rows = within(single).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("후보단일1");
    expect(within(rows[0]).getByText("16", { selector: "[aria-hidden]" }).parentElement).toHaveClass("font-num", "w-5", "text-xs", "font-bold", "text-fg-dim"); // 순위 번호는 점수 줄 모양과 같은 숫자 글꼴
    expect(within(rows[0]).getByText("16위")).toHaveClass("sr-only");
    const gap = within(rows[0]).getByText("진입선까지 5.25점");
    expect(gap).toHaveClass("font-num", "pr-1", "text-[10px]", "leading-3", "text-fg-dim", "whitespace-nowrap"); // 숫자+단위 한 덩어리
    expect(within(rows[1]).getByText("진입선까지 10.50점")).toBeInTheDocument();
    expect(within(rows[2]).getByText("진입선까지 80.00점")).toBeInTheDocument();
    // 레이팅 카드와 같은 곡 줄(곡 상세 링크 · 점수 · 달성률)
    expect(within(rows[0]).getByRole("link", { name: "후보단일1" })).toHaveAttribute("href", "/songs/100?from=table&chart=21");
    expect(within(rows[0]).getByText("175.25")).toBeInTheDocument();

    const other = screen.getByRole("region", { name: "복합·이중·삼중" });
    expect(within(other).getByRole("heading", { name: "복합·이중·삼중 26–27위" })).toBeInTheDocument();
    expect(within(other).getAllByRole("listitem")).toHaveLength(2);
    expect(within(other).getByText("진입선까지 9.88점")).toBeInTheDocument(); // 9.875는 표시할 때 둘째 자리 반올림
    // 접는 버튼·더 보기는 없다(탭 세 개 + 곡 링크 외의 버튼이 없다)
    expect(screen.queryByRole("button", { name: /더 보기|접기|펼치기/ })).toBeNull();
    expect(screen.getByRole("tab", { name: "후보곡" })).toHaveAttribute("aria-selected", "true");
  });

  it("진입선이 없는(목록이 덜 찬) 그룹은 후보곡 대신 짧은 안내를 보인다", async () => {
    candidateResult = () => json({ single: candidates.single, other: { entryLine: null, items: [] } });
    renderView();
    fireEvent.click(await screen.findByRole("tab", { name: "후보곡" }));
    const other = await screen.findByRole("region", { name: "복합·이중·삼중" });
    expect(within(other).getByText("아직 레이팅 목록이 다 차지 않아 후보곡이 없습니다.")).toBeInTheDocument();
    expect(within(other).queryAllByRole("listitem")).toHaveLength(0);
    expect(within(screen.getByRole("region", { name: "단일" })).getAllByRole("listitem")).toHaveLength(3);
  });

  it("후보곡 불러오기: 받는 동안 자리 표시를 보이고, 실패하면 서버 문구와 `다시 시도`로 새로고침 없이 다시 받는다", async () => {
    candidateResult = () => json({ code: "INTERNAL", message: "서버에 문제가 생겼습니다.", timestamp: "t" }, 500);
    renderView();
    fireEvent.click(await screen.findByRole("tab", { name: "후보곡" }));
    expect(screen.getByText("후보곡을 불러오는 중입니다.")).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("서버에 문제가 생겼습니다.");
    candidateResult = () => json(candidates);
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByRole("heading", { name: "단일 16–18위" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("저장 내역 탭: 기존 레이팅 추이 카드(제목·설명·저장 버튼)가 그대로 나온다", async () => {
    renderView();
    fireEvent.click(await screen.findByRole("tab", { name: "저장 내역" }));
    const card = await screen.findByRole("region", { name: "레이팅 추이" });
    expect(within(card).getByText(/저장은 하루에 한 번, 점수가 달라졌을 때만 가능합니다\./)).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "지금 레이팅 저장하기" })).toBeEnabled();
    expect(await within(card).findByText("아직 저장한 레이팅이 없습니다.")).toBeInTheDocument();
    // 레이팅 목록은 이 탭에 없다
    expect(screen.queryByRole("region", { name: "단일" })).toBeNull();
    expect(screen.getByRole("tabpanel", { name: "저장 내역" })).toBeInTheDocument();
  });

  it("누른 탭이 선택되고 레이팅 탭으로 돌아오면 목록이 다시 보인다", async () => {
    renderView();
    fireEvent.click(await screen.findByRole("tab", { name: "저장 내역" }));
    fireEvent.click(screen.getByRole("tab", { name: "레이팅" }));
    expect(await screen.findByRole("region", { name: "단일" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "레이팅" })).toHaveAttribute("aria-selected", "true");
  });

  it("키보드: 선택된 탭만 Tab으로 들어가고, 좌우 화살표·Home·End로 옮기면 바로 선택되고 포커스가 따라간다", async () => {
    renderView();
    const [list, candidatesTab, history, playResult] = await screen.findAllByRole("tab");
    expect(list).toHaveAttribute("tabindex", "0");
    expect(candidatesTab).toHaveAttribute("tabindex", "-1");
    list.focus();
    fireEvent.keyDown(list, { key: "ArrowRight" });
    await waitFor(() => expect(candidatesTab).toHaveAttribute("aria-selected", "true"));
    expect(candidatesTab).toHaveFocus();
    expect(candidatesTab).toHaveAttribute("tabindex", "0");
    expect(list).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(candidatesTab, { key: "ArrowRight" });
    await waitFor(() => expect(history).toHaveAttribute("aria-selected", "true"));
    fireEvent.keyDown(history, { key: "End" });
    await waitFor(() => expect(playResult).toHaveAttribute("aria-selected", "true"));
    expect(playResult).toHaveFocus();
    fireEvent.keyDown(playResult, { key: "ArrowRight" }); // 끝에서 오른쪽은 처음으로
    await waitFor(() => expect(list).toHaveAttribute("aria-selected", "true"));
    fireEvent.keyDown(list, { key: "ArrowLeft" }); // 처음에서 왼쪽은 끝으로
    await waitFor(() => expect(playResult).toHaveAttribute("aria-selected", "true"));
    fireEvent.keyDown(playResult, { key: "Home" });
    await waitFor(() => expect(list).toHaveAttribute("aria-selected", "true"));
    expect(list).toHaveFocus();
  });

  it("상태 줄의 `저장` 버튼과 도구 칩은 같은 계열의 테두리 칸이다", async () => {
    renderView();
    const save = await screen.findByRole("button", { name: "저장" });
    const chip = screen.getByRole("button", { name: /목표 추산/ });
    for (const cls of ["border", "border-ctl", "text-fg-sub", "rounded-xl", "font-bold", "text-[13px]"]) {
      expect(save).toHaveClass(cls);
      expect(chip).toHaveClass(cls);
    }
  });
});
