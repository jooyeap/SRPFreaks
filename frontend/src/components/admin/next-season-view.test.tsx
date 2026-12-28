import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextSeasonView } from "@/components/admin/NextSeasonView";
import { setJacketData, resetShowJacketsForTest } from "@/lib/jackets";
import { mergeItems, rewardText, tabFromParam, type NextSeasonItem, type NextSeasonRatingResponse, type NextSeasonTab } from "@/lib/next-season";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const tier = (key: string, displayName: string) => ({ key, displayName, minScore: 0, nextDisplayName: null, nextMinScore: null });

/** T6.3, 89.50% (직접 계산: 211.20 + 28.50 + 6 = 245.70, 지금 304.53의 80% = 243.63) */
const item = (over: Partial<NextSeasonItem> = {}): NextSeasonItem => ({
  rank: 1, songDifficultyId: 11, songId: 21, title: "Sample Song Delta", part: "BASS", difficulty: "MASTER", level: 9.31, tier: 6.3,
  pattern: "단일", achievementRate: 89.5, fullCombo: false, stage: "S+", ratingConstant: 16.5, baseRate: 80, base: 211.2, overRate: 9.5, over: 28.5,
  rewards: [{ kind: "S", points: 3 }, { kind: "S_PLUS", points: 3 }], reward: 6, floored: false, score: 245.7, currentScore: 304.53,
  currentScaled: 243.63, diff: 2.07, inCurrentList: true, ...over,
});

const response = (): NextSeasonRatingResponse => ({
  current: { totalScore: 10815.22, tier: tier("MUTANT", "Mutant"), chartCount: 40, limit: 40 },
  next: { totalScore: 10174.97, tier: tier("SIX", "6 Fingers"), chartCount: 48, limit: 50 },
  totalDiff: -640.25,
  rules: { baseMultiplier: 12.8, capRate: 80, overMultiplier: 3, comparePercent: 80 },
  groups: [
    {
      key: "SINGLE", limit: 20, chartCount: 20, score: 4383.27,
      items: [
        item(),
        item({
          rank: 2, songDifficultyId: 12, songId: 22, title: "Sample Song Lumen", achievementRate: 72.47, stage: "B", baseRate: 72.47, base: 191.32, overRate: 0, over: 0,
          rewards: [{ kind: "BELOW_A", points: -6 }], reward: -6, score: 185.32, currentScore: 239.15, currentScaled: 191.32, diff: -6, inCurrentList: false,
        }),
        item({
          rank: 3, songDifficultyId: 13, songId: 23, title: "Sample Song Zero", tier: 4.5, ratingConstant: 0, achievementRate: 50, stage: "C", baseRate: 50, base: 0,
          overRate: 0, over: 0, rewards: [{ kind: "BELOW_A", points: -6 }], reward: -6, floored: true, score: 0, currentScore: 0, currentScaled: 0, diff: 0,
        }),
        item({ rank: 4, songDifficultyId: 14, songId: 24, title: "Sample Song Plain", achievementRate: 75, stage: "A", rewards: [], reward: 0 }),
      ],
    },
    { key: "COMPOSITE_SINGLE", limit: 5, chartCount: 3, score: 627.95, items: [item({ songDifficultyId: 31, title: "Sample Song Composite", pattern: "복합(단일)", score: 200 })] },
    { key: "OTHER", limit: 25, chartCount: 0, score: 0, items: [] },
  ],
});

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  setJacketData(null);
  resetShowJacketsForTest();
});

function Harness({ isAdmin }: { isAdmin?: boolean }) {
  const [tab, setTab] = useState<NextSeasonTab>("single");
  return <NextSeasonView viewerId={9} isAdmin={isAdmin} tab={tab} onTabChange={setTab} />;
}
const tree = (isAdmin?: boolean) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <Harness isAdmin={isAdmin} />
  </QueryClientProvider>
);
const row = (title: string) => within(screen.getByRole("button", { name: title }).closest("li")!);

describe("NextSeasonView (D131)", () => {
  it("뒤로 버튼은 ADMIN 이상에게만 `관리`이고 테스터에게는 관리로 가는 길이 없다 (D132)", async () => {
    fetchMock.mockResolvedValue(json(response()));
    const { unmount } = render(tree(true));
    expect(screen.getByRole("link", { name: "관리로" })).toHaveAttribute("href", "/admin");
    unmount();

    fetchMock.mockResolvedValue(json(response()));
    render(tree());
    expect(screen.getByRole("link", { name: "뒤로" })).toHaveAttribute("href", "/");
    expect(screen.queryByText("관리")).toBeNull();
    await screen.findByText("10,815.22");
  });

  it("요약·그룹 합계·목록을 서버 값 그대로 보여 준다", async () => {
    fetchMock.mockResolvedValue(json(response()));
    render(tree());

    const summary = within(await screen.findByRole("region", { name: "총점 비교" }));
    expect(summary.getByText("10,815.22")).toBeInTheDocument();
    expect(summary.getByText("10,174.97")).toBeInTheDocument();
    expect(summary.getByText("Mutant")).toBeInTheDocument();
    expect(summary.getByText("6 Fingers")).toBeInTheDocument();
    expect(summary.getByText(/−640\.25/)).toHaveTextContent("▼ −640.25");
    expect(screen.getByText("테스터에게만 보이는 시험 화면입니다. 지금 레이팅에는 반영되지 않습니다.")).toBeInTheDocument();
    expect(screen.getByText("차이: 지금 점수의 80%와 비교한 값입니다.")).toBeInTheDocument();
    const status = screen.getByRole("region", { name: "현황" });
    expect(status).toHaveTextContent("48/50곡");
    expect(within(status).getByText("4,383.27").parentElement).toHaveTextContent("단일20/20다 채움");
    expect(within(status).getByText("627.95").parentElement).toHaveTextContent("복합(단일)3/52곡 부족");
    expect(within(status).getByText("25곡 부족")).toBeInTheDocument();

    const first = row("Sample Song Delta");
    expect(first.getByText("245.70")).toBeInTheDocument();
    expect(first.getByText(/^차이/)).toHaveTextContent("차이 +2.07");
    expect(first.getByText(/^기준/)).toHaveTextContent("기준 6.3 · 상수 16.5");
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/api\/v1\/next-season-rating$/); // 유저 id를 보내지 않는다
  });

  it("지금 목록에 없던 채보에만 `새로 포함`이 붙고 음수는 − 기호다", async () => {
    fetchMock.mockResolvedValue(json(response()));
    render(tree());
    await screen.findByRole("button", { name: "Sample Song Lumen" });

    expect(row("Sample Song Lumen").getByText("새로 포함")).toBeInTheDocument();
    expect(row("Sample Song Lumen").getByText(/^차이/)).toHaveTextContent("차이 −6.00");
    expect(screen.getAllByText("새로 포함")).toHaveLength(1);
  });

  it("줄을 누르면 계산 내역이 펼쳐지고 aria-expanded로 알린다", async () => {
    fetchMock.mockResolvedValue(json(response()));
    render(tree());
    const button = await screen.findByRole("button", { name: "Sample Song Delta" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("80%까지 (상수 16.5 × 12.8)")).toBeNull();

    fireEvent.click(button);

    expect(button).toHaveAttribute("aria-expanded", "true");
    const panel = within(document.getElementById(button.getAttribute("aria-controls")!)!);
    expect(panel.getByText("80%까지 (상수 16.5 × 12.8)").nextSibling).toHaveTextContent("211.20");
    expect(panel.getByText("80% 초과 (9.50% × 3)").nextSibling).toHaveTextContent("+28.50");
    expect(panel.getByText("랭크 보상 (S 3 · S+ 3)").nextSibling).toHaveTextContent("+6.00");
    expect(panel.getByText("지금 점수 304.53의 80%").nextSibling).toHaveTextContent("243.63");
    expect(panel.queryByText(/0점으로 계산/)).toBeNull();
    expect(panel.getByRole("link", { name: "곡 상세 보기" })).toHaveAttribute("href", "/songs/21?from=table&chart=11");
  });

  it("80% 미만은 비례식을, 0점 보정은 그 사실을, 보상이 없으면 없음을 적는다", async () => {
    fetchMock.mockResolvedValue(json(response()));
    render(tree());

    fireEvent.click(await screen.findByRole("button", { name: "Sample Song Lumen" }));
    expect(row("Sample Song Lumen").getByText("80%까지 (상수 16.5 × 12.8 × 72.47/80)")).toBeInTheDocument();
    expect(row("Sample Song Lumen").getByText("랭크 보상 (A 미만 −6)").nextSibling).toHaveTextContent("−6.00");

    fireEvent.click(screen.getByRole("button", { name: "Sample Song Zero" }));
    expect(row("Sample Song Zero").getByText("합계가 0점보다 낮아 0점으로 계산했습니다.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sample Song Plain" }));
    expect(row("Sample Song Plain").getByText("랭크 보상 (없음)")).toBeInTheDocument();
  });

  it("단일과 복합(단일)은 한 탭에 점수순으로 섞이고 모자란 칸은 그룹 이름과 함께 알린다", async () => {
    fetchMock.mockResolvedValue(json(response()));
    render(tree());
    expect(await screen.findByRole("button", { name: "단일·복합(단일) 25" })).toHaveAttribute("aria-pressed", "true");

    const list = within(screen.getByRole("list", { name: "단일·복합(단일) 목록" }));
    const order = list.getAllByRole("button").map((b) => b.textContent);
    expect(order).toEqual(["Sample Song Delta", "Sample Song Plain", "Sample Song Composite", "Sample Song Lumen", "Sample Song Zero"]);
    expect(row("Sample Song Composite").getByText("3위")).toBeInTheDocument(); // 순위는 탭 안에서 다시 매긴다
    expect(screen.getByText("복합(단일) 2곡 비어 있음")).toBeInTheDocument();
    expect(screen.queryByText(/^단일 .*비어 있음/)).toBeNull(); // 단일은 다 찼다

    fireEvent.click(screen.getByRole("button", { name: "그 외 25" }));
    expect(screen.getByText("이 그룹에 들어갈 기록이 없습니다.")).toBeInTheDocument();
    expect(screen.getByText("그 외 25곡 비어 있음")).toBeInTheDocument();
  });

  it("재킷 표시가 꺼져 있으면 재킷 칸이 없고, 켜져 있으면 이미지가 나온다", async () => {
    fetchMock.mockResolvedValue(json(response()));
    const { unmount } = render(tree());
    await screen.findByRole("button", { name: "Sample Song Delta" });
    expect(screen.queryByRole("img", { name: "Sample Song Delta" })).toBeNull();
    expect(screen.queryByTestId("pattern-chip")).toBeNull();
    expect(row("Sample Song Composite").getByText("복합(단일)")).toBeInTheDocument(); // 재킷이 없으면 글자로
    unmount();

    setJacketData({ enabled: true, jackets: { "21": "/jackets/21.webp" } });
    fetchMock.mockResolvedValue(json(response()));
    render(tree());
    expect(await screen.findByRole("img", { name: "Sample Song Delta" })).toHaveAttribute("src", "/jackets/21.webp");
    expect(row("Sample Song Composite").getByTestId("pattern-chip")).toHaveTextContent("복합(단일)");
  });

  it("실패하면 서버 문구와 다시 시도 버튼을 보여 준다", async () => {
    fetchMock.mockResolvedValueOnce(json({ code: "FORBIDDEN", message: "권한이 없습니다." }, 403));
    render(tree());
    expect(await screen.findByRole("alert")).toHaveTextContent("권한이 없습니다.");

    fetchMock.mockResolvedValue(json(response()));
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("10,815.22")).toBeInTheDocument();
  });
});

describe("next-season 도우미", () => {
  it("모르는 주소 값은 첫 탭이다", () => {
    expect(tabFromParam("other")).toBe("other");
    expect(tabFromParam("single")).toBe("single");
    expect(tabFromParam("composite")).toBe("single"); // 묶기 전의 주소
    expect(tabFromParam(null)).toBe("single");
  });

  it("같은 점수면 채보 id가 작은 쪽이 먼저다", () => {
    const group = (key: "SINGLE" | "COMPOSITE_SINGLE", id: number) => ({ key, limit: 1, chartCount: 1, score: 1, items: [item({ songDifficultyId: id })] });
    expect(mergeItems([group("SINGLE", 9), group("COMPOSITE_SINGLE", 4)]).map((x) => x.songDifficultyId)).toEqual([4, 9]);
  });

  it("보상 글자는 S_PLUS를 S+로, 감점을 − 기호로 쓴다", () => {
    expect(rewardText({ kind: "S_PLUS", points: 3 }, "A 미만")).toBe("S+ 3");
    expect(rewardText({ kind: "EXC", points: 1 }, "A 미만")).toBe("EXC 1");
    expect(rewardText({ kind: "BELOW_A", points: -6 }, "A 미만")).toBe("A 미만 −6");
  });
});
