import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextSeasonView } from "@/components/admin/NextSeasonView";
import { setJacketData, resetShowJacketsForTest } from "@/lib/jackets";
import type { PageResponse } from "@/lib/api-types";
import { rewardText, tabFromParam, type NextSeasonItem, type NextSeasonRatingResponse, type NextSeasonTab, nextSeasonHref, placeFromParams, type NextSeasonPlace, type NextSeasonTester } from "@/lib/next-season";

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
      key: "SINGLE", limit: 15, chartCount: 15, score: 4383.27,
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
    { key: "COMPOSITE_SINGLE", limit: 10, chartCount: 8, score: 627.95, items: [item({ songDifficultyId: 31, title: "Sample Song Composite", pattern: "복합(단일)", score: 200 })] },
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

/** 목록 한 줄 */
const tester = (over: Partial<NextSeasonTester> = {}): NextSeasonTester => ({
  rank: 1, userId: 21, nickname: "sample_ace", currentScore: 11351.87, nextScore: 11337.76, nextTier: tier("ALIEN", "Alien"), chartCount: 50, limit: 50, lackCount: 0,
  totalDiff: -14.11, me: false, ...over,
});
const testers = (): PageResponse<NextSeasonTester> => ({
  content: [
    tester(),
    tester({ rank: 2, userId: 9, nickname: "sample_me", nextScore: 10174.97, nextTier: tier("SIX", "6 Fingers"), chartCount: 48, lackCount: 2, totalDiff: -640.25, me: true }),
    tester({ rank: 3, userId: 23, nickname: null, nextScore: 0, nextTier: null, chartCount: 0, lackCount: 50, totalDiff: 0 }),
  ],
  page: 0, size: 20, totalElements: 3, totalPages: 1,
});

/** 요청 주소에 맞는 응답을 준다. 응답 본문은 한 번만 읽을 수 있어 부를 때마다 새로 만든다. */
function serve(over: { mine?: () => Response; list?: () => Response; detail?: () => Response } = {}) {
  fetchMock.mockImplementation((input) => {
    const url = String(input);
    if (/\/testers\/\d+$/.test(url)) return Promise.resolve(over.detail?.() ?? json({ userId: 21, nickname: "sample_ace", rating: response() }));
    if (url.includes("/next-season-changes/counts")) return Promise.resolve(json({ all: 6, tier: 5, pattern: 3, mine: 4 }));
    if (url.includes("/next-season-changes")) return Promise.resolve(json({ content: [], page: 0, size: 30, totalElements: 0, totalPages: 0 }));
    if (url.includes("/testers")) return Promise.resolve(over.list?.() ?? json(testers()));
    return Promise.resolve(over.mine?.() ?? json(response()));
  });
}

const moves = { onPageChange: vi.fn(), onFilterChange: vi.fn(), onOpenTester: vi.fn(), onBackToList: vi.fn() };

function Harness({ isAdmin, at }: { isAdmin?: boolean; at?: Partial<NextSeasonPlace> }) {
  const [tab, setTab] = useState<NextSeasonTab>("single");
  return <NextSeasonView viewerId={9} isAdmin={isAdmin} place={{ view: "mine", userId: null, page: 0, tab, filter: "all", ...at }} moves={{ ...moves, onTabChange: setTab }} />;
}
const tree = (isAdmin?: boolean, at?: Partial<NextSeasonPlace>) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <Harness isAdmin={isAdmin} at={at} />
  </QueryClientProvider>
);
const row = (title: string) => within(screen.getByRole("button", { name: title }).closest("li")!);

describe("NextSeasonView (D131)", () => {
  it("뒤로 버튼은 ADMIN 이상에게만 `관리`이고 테스터에게는 관리로 가는 길이 없다 (D132)", async () => {
    serve();
    const { unmount } = render(tree(true));
    expect(screen.getByRole("link", { name: "관리로" })).toHaveAttribute("href", "/admin");
    unmount();

    serve();
    render(tree());
    expect(screen.getByRole("link", { name: "뒤로" })).toHaveAttribute("href", "/");
    expect(screen.queryByText("관리")).toBeNull();
    await screen.findByText("10,815.22");
  });

  it("요약·그룹 합계·목록을 서버 값 그대로 보여 준다", async () => {
    serve();
    render(tree());

    const summary = within(await screen.findByRole("region", { name: "총점 비교" }));
    expect(summary.getByText("10,815.22")).toBeInTheDocument();
    expect(summary.getByText("10,174.97")).toBeInTheDocument();
    expect(summary.getByText("Mutant")).toBeInTheDocument();
    expect(summary.getByText("6 Fingers")).toBeInTheDocument();
    expect(summary.getByText(/−640\.25/)).toHaveTextContent("▼ −640.25");
    expect(screen.getByText("테스터에게만 보이는 시험 화면입니다. 지금 레이팅에는 반영되지 않습니다. 테스터끼리 서로의 점수와 기록을 볼 수 있습니다.")).toBeInTheDocument();
    expect(screen.getByText("차이: 지금 점수의 80%와 비교한 값입니다.")).toBeInTheDocument();
    const status = screen.getByRole("region", { name: "현황" });
    expect(status).toHaveTextContent("48/50곡");
    expect(within(status).getByText("4,383.27").parentElement).toHaveTextContent("단일15/15다 채움");
    expect(within(status).getByText("627.95").parentElement).toHaveTextContent("복합(단일)8/102곡 부족");
    expect(within(status).getByText("25곡 부족")).toBeInTheDocument();

    const first = row("Sample Song Delta");
    expect(first.getByText("245.70")).toBeInTheDocument();
    expect(first.getByText(/^차이/)).toHaveTextContent("차이 +2.07");
    expect(first.getByText(/^기준/)).toHaveTextContent("기준 6.3 · 상수 16.5");
    expect(fetchMock.mock.calls.some(([url]) => /\/api\/v1\/next-season-rating$/.test(String(url)))).toBe(true); // 유저 id를 보내지 않는다
  });

  it("지금 목록에 없던 채보에만 `새로 포함`이 붙고 음수는 − 기호다", async () => {
    serve();
    render(tree());
    await screen.findByRole("button", { name: "Sample Song Lumen" });

    expect(row("Sample Song Lumen").getByText("새로 포함")).toBeInTheDocument();
    expect(row("Sample Song Lumen").getByText(/^차이/)).toHaveTextContent("차이 −6.00");
    expect(screen.getAllByText("새로 포함")).toHaveLength(1);
  });

  it("지금은 레이팅 대상이 아니던 채보는 견줄 점수가 없어 `–`이고 이유를 알린다 (D135)", async () => {
    const data = response();
    data.groups[0].items = [item({ title: "Newly Rated", currentScore: null, currentScaled: null, diff: null, inCurrentList: false })];
    serve({ mine: () => json(data) });
    render(tree());
    fireEvent.click(await screen.findByRole("button", { name: "Newly Rated" }));

    expect(row("Newly Rated").getByText(/^차이/)).toHaveTextContent("차이 –");
    expect(row("Newly Rated").getByText("지금 시즌에서는 레이팅 대상이 아닙니다.")).toBeInTheDocument();
  });

  it("`변경` 탭에 바뀔 채보 수가 붙고 주소로 연다 (D135)", async () => {
    serve();
    render(tree(false, { view: "changes" }));
    expect(await screen.findByRole("link", { name: "변경 6" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "변경 6" })).toHaveAttribute("href", "/next-season?view=changes");
    expect(await screen.findByText("다음 시즌에 바뀔 예정인 채보입니다. 시즌이 시작되기 전까지 달라질 수 있습니다.")).toBeInTheDocument();
  });

  it("줄을 누르면 계산 내역이 펼쳐지고 aria-expanded로 알린다", async () => {
    serve();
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
    serve();
    render(tree());

    fireEvent.click(await screen.findByRole("button", { name: "Sample Song Lumen" }));
    expect(row("Sample Song Lumen").getByText("80%까지 (상수 16.5 × 12.8 × 72.47/80)")).toBeInTheDocument();
    expect(row("Sample Song Lumen").getByText("랭크 보상 (A 미만 −6)").nextSibling).toHaveTextContent("−6.00");

    fireEvent.click(screen.getByRole("button", { name: "Sample Song Zero" }));
    expect(row("Sample Song Zero").getByText("합계가 0점보다 낮아 0점으로 계산했습니다.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sample Song Plain" }));
    expect(row("Sample Song Plain").getByText("랭크 보상 (없음)")).toBeInTheDocument();
  });

  it("단일과 복합(단일)은 한 탭 안에서 제목·목록·순위가 나뉘고 모자란 칸은 그 구역에 알린다", async () => {
    serve();
    render(tree());
    expect(await screen.findByRole("button", { name: "단일·복합(단일) 25" })).toHaveAttribute("aria-pressed", "true");

    const single = within(screen.getByRole("region", { name: "단일" }));
    const composite = within(screen.getByRole("region", { name: "복합(단일)" }));
    expect(single.getByRole("heading", { name: "단일" }).parentElement).toHaveTextContent("단일15/15곡");
    expect(composite.getByRole("heading", { name: "복합(단일)" }).parentElement).toHaveTextContent("복합(단일)8/10곡");
    const order = within(single.getByRole("list", { name: "단일 목록" })).getAllByRole("button").map((b) => b.textContent);
    expect(order).toEqual(["Sample Song Delta", "Sample Song Lumen", "Sample Song Zero", "Sample Song Plain"]); // 서버 순서 그대로
    expect(within(composite.getByRole("list", { name: "복합(단일) 목록" })).getAllByRole("button")).toHaveLength(1);
    expect(row("Sample Song Composite").getByText("1위")).toBeInTheDocument(); // 순위는 그룹마다 1위부터
    expect(composite.getByText("복합(단일) 2곡 비어 있음")).toBeInTheDocument();
    expect(single.queryByText(/비어 있음/)).toBeNull(); // 단일은 다 찼다

    fireEvent.click(screen.getByRole("button", { name: "그 외 25" }));
    expect(screen.getByText("이 그룹에 들어갈 기록이 없습니다.")).toBeInTheDocument();
    expect(screen.getByText("그 외 25곡 비어 있음")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "그 외" })).toBeNull(); // 그룹이 하나면 탭 이름과 겹쳐 제목을 두지 않는다
  });

  it("재킷 표시가 꺼져 있으면 재킷 칸이 없고, 켜져 있으면 이미지가 나온다", async () => {
    serve();
    const { unmount } = render(tree());
    await screen.findByRole("button", { name: "Sample Song Delta" });
    expect(screen.queryByRole("img", { name: "Sample Song Delta" })).toBeNull();
    expect(screen.queryByTestId("pattern-chip")).toBeNull();
    expect(row("Sample Song Composite").getByText("복합(단일)")).toBeInTheDocument(); // 재킷이 없으면 글자로
    unmount();

    setJacketData({ enabled: true, jackets: { "21": "/jackets/21.webp" } });
    serve();
    render(tree());
    expect(await screen.findByRole("img", { name: "Sample Song Delta" })).toHaveAttribute("src", "/jackets/21.webp");
    expect(row("Sample Song Composite").getByTestId("pattern-chip")).toHaveTextContent("복합(단일)");
  });

  it("실패하면 서버 문구와 다시 시도 버튼을 보여 준다", async () => {
    serve({ mine: () => json({ code: "FORBIDDEN", message: "권한이 없습니다." }, 403) });
    render(tree());
    expect(await screen.findByRole("alert")).toHaveTextContent("권한이 없습니다.");

    serve();
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("10,815.22")).toBeInTheDocument();
  });
});

describe("테스터 탭과 상세 (D132 개정)", () => {
  it("탭에 테스터 수가 보이고, 내 점수 탭이 처음이다", async () => {
    serve();
    render(tree());
    const nav = within(screen.getByRole("navigation", { name: "화면 선택" }));
    expect(nav.getByRole("link", { name: "내 점수" })).toHaveAttribute("aria-current", "page");
    const link = await nav.findByRole("link", { name: "테스터 3" });
    expect(link).toHaveAttribute("href", "/next-season?view=testers");
    expect(link).not.toHaveAttribute("aria-current");
  });

  it("목록은 서버 순서대로 점수·부족한 곡·티어·차이를 보여 주고 내 줄에 `나`가 붙는다", async () => {
    serve();
    render(tree(false, { view: "testers" }));
    const list = await screen.findByRole("list", { name: "테스터 목록" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("sample_ace");
    expect(rows[0]).toHaveTextContent("50/50곡 ·다 채움");
    expect(rows[0]).toHaveTextContent("11,337.76");
    expect(rows[0]).toHaveTextContent(/Alien ·.*▼ −14\.11/);
    expect(rows[1]).toHaveTextContent("48/50곡 ·2곡 부족");
    expect(within(rows[1]).getByText("나")).toBeInTheDocument();
    expect(within(list).getAllByText("나")).toHaveLength(1);
    expect(rows[2]).toHaveTextContent("(닉네임 없음)");
    expect(rows[2]).toHaveTextContent("0.00");
    // 내 점수 본문은 그리지 않는다
    expect(screen.queryByRole("region", { name: "총점 비교" })).toBeNull();
  });

  it("줄은 이 화면의 상세로만 가고 본인은 내 점수로 간다(공개 유저 상세로 가는 링크가 없다)", async () => {
    serve();
    render(tree(false, { view: "testers", page: 1 }));
    const list = within(await screen.findByRole("list", { name: "테스터 목록" }));
    expect(list.getByRole("link", { name: "sample_ace" })).toHaveAttribute("href", "/next-season?view=testers&page=2&user=21");
    expect(list.getByRole("link", { name: "sample_me" })).toHaveAttribute("href", "/next-season");
    expect(list.getAllByRole("link").every((a) => !a.getAttribute("href")?.startsWith("/players"))).toBe(true);
  });

  it("상세는 닉네임과 내 점수와 같은 본문을 보여 주고 목록으로 돌아간다", async () => {
    serve();
    render(tree(false, { view: "testers", userId: 21 }));
    expect(await screen.findByRole("heading", { name: "sample_ace" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "총점 비교" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "현황" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sample Song Delta" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "화면 선택" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "테스터 목록" }));
    expect(moves.onBackToList).toHaveBeenCalled();
  });

  it("볼 수 없게 된 사람은 서버 문구를 보이고 목록으로 돌아갈 수 있다", async () => {
    serve({ detail: () => json({ code: "NOT_FOUND", message: "찾을 수 없습니다." }, 404) });
    render(tree(false, { view: "testers", userId: 21 }));
    expect(await screen.findByRole("alert")).toHaveTextContent("찾을 수 없습니다.");
    expect(screen.getByRole("button", { name: "테스터 목록" })).toBeInTheDocument();
  });

  it("목록을 못 받아도 내 점수는 보이고, 테스터 탭에서는 다시 시도할 수 있다", async () => {
    serve({ list: () => json({ code: "INTERNAL_ERROR", message: "서버에 문제가 생겼습니다." }, 400) });
    const { unmount } = render(tree());
    expect(await screen.findByText("10,815.22")).toBeInTheDocument();
    unmount();
    render(tree(false, { view: "testers" }));
    expect(await screen.findByRole("button", { name: "다시 시도" })).toBeInTheDocument();
  });
});

describe("next-season 주소", () => {
  const read = (query: string) => placeFromParams(new URLSearchParams(query), 9);

  it("주소를 읽고 다시 만들면 같다", () => {
    expect(read("view=changes&filter=tier")).toEqual({ view: "changes", userId: null, page: 0, tab: "single", filter: "tier" });
    expect(read("view=changes&filter=x").filter).toBe("all");
    expect(nextSeasonHref({ view: "changes", filter: "all" })).toBe("/next-season?view=changes");
    expect(nextSeasonHref({ view: "changes", filter: "mine", tab: "other" })).toBe("/next-season?view=changes&filter=mine");
    expect(read("")).toEqual({ view: "mine", userId: null, page: 0, tab: "single", filter: "all" });
    const detail = { view: "testers", userId: 21, page: 1, tab: "other", filter: "all" } as const;
    expect(nextSeasonHref(detail)).toBe("/next-season?view=testers&page=2&user=21&group=other");
    expect(read("view=testers&page=2&user=21&group=other")).toEqual(detail);
    expect(nextSeasonHref({ view: "mine", tab: "single" })).toBe("/next-season");
  });

  it("본인을 가리키면 내 점수이고, 이상한 값은 기본값이다", () => {
    expect(read("view=testers&user=9").view).toBe("mine");
    expect(read("view=testers&user=abc&page=-1")).toEqual({ view: "testers", userId: null, page: 0, tab: "single", filter: "all" });
    expect(read("view=zzz&user=21").userId).toBeNull();
  });
});

describe("next-season 도우미", () => {
  it("모르는 주소 값은 첫 탭이다", () => {
    expect(tabFromParam("other")).toBe("other");
    expect(tabFromParam("single")).toBe("single");
    expect(tabFromParam("composite")).toBe("single"); // 묶기 전의 주소
    expect(tabFromParam(null)).toBe("single");
  });

  it("보상 글자는 S_PLUS를 S+로, 감점을 − 기호로 쓴다", () => {
    expect(rewardText({ kind: "S_PLUS", points: 3 }, "A 미만")).toBe("S+ 3");
    expect(rewardText({ kind: "EXC", points: 1 }, "A 미만")).toBe("EXC 1");
    expect(rewardText({ kind: "BELOW_A", points: -6 }, "A 미만")).toBe("A 미만 −6");
  });
});
