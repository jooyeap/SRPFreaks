import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "use-intl/core";
import ja from "../../../messages/ja.json";
import ko from "../../../messages/ko.json";
import { resetShowJacketsForTest, setJacketData } from "@/lib/jackets";

// 공용 setup은 한국어 번역만 끼우므로, 이 파일에서는 locale을 바꿔 가며 ko/ja를 모두 확인한다.
const state = vi.hoisted(() => ({ locale: "ko" as "ko" | "ja" }));
vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) =>
    createTranslator({ locale: state.locale, messages: state.locale === "ja" ? ja : ko, namespace } as never),
  useLocale: () => state.locale,
  NextIntlClientProvider: ({ children }: { children: unknown }) => children,
}));

import { RivalCompareView } from "@/components/rivals/RivalCompareView";
import type {
  RivalCompareRatingResponse,
  RivalPatternSummary,
  RivalSummaryResponse,
} from "@/lib/api-types";

const gold = { key: "GOLD", displayName: "Gold", minScore: 5500, nextMinScore: 6000, nextDisplayName: "Platinum" };
const MINUS = "−";

const rating: RivalCompareRatingResponse = {
  userId: 7, nickname: "Rumi", tier: gold, totalScore: 9516.42, myTier: gold, myTotalScore: 9204.32,
  counts: { win: 1, lose: 1, tie: 1, theirsOnly: 1 }, single: [], other: [],
};

function pattern(key: RivalPatternSummary["key"], label: string, over: Partial<RivalPatternSummary> = {}): RivalPatternSummary {
  return { pattern: label, key, wins: 0, ties: 0, losses: 0, scoreDiffSum: 0, closeCount: 0, sharedCount: 0, rateDiffAvg: null, ...over };
}
const PATTERNS: RivalPatternSummary[] = [
  pattern("SINGLE", "단일", { wins: 6, ties: 1, losses: 2, scoreDiffSum: 30.5, closeCount: 2, sharedCount: 9, rateDiffAvg: 1.8 }),
  pattern("COMPOUND", "복합", { wins: 1, losses: 0, scoreDiffSum: 4, closeCount: 5, sharedCount: 6, rateDiffAvg: 0.5 }),
  pattern("COMPOSITE_SINGLE", "복합(단일)", { wins: 4, ties: 1, losses: 5, scoreDiffSum: -18, closeCount: 2, sharedCount: 10, rateDiffAvg: -0.4 }),
  pattern("DOUBLE", "이중"),
  pattern("TRIPLE", "삼중", { wins: 0, ties: 2, losses: 3, scoreDiffSum: -42.67, closeCount: 0, sharedCount: 5, rateDiffAvg: -3.2 }),
];
function summaryOf(patterns: RivalPatternSummary[]): RivalSummaryResponse {
  return {
    userId: 7, nickname: "Rumi", closeMargin: 1,
    totals: { wins: 11, ties: 4, losses: 10, closeCount: 9, sharedCount: 30, scoreDiffSum: -26.17 }, patterns,
    tiers: [],
    distribution: patterns.map((p) => ({ pattern: p.pattern, key: p.key, diffs: [] })),
    rateDistribution: patterns.map((p) => ({ pattern: p.pattern, key: p.key, diffs: [] })),
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fetchMock = vi.fn<typeof fetch>();

function show(patterns: RivalPatternSummary[] = PATTERNS, props: Partial<React.ComponentProps<typeof RivalCompareView>> = {}) {
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname.endsWith("/compare/summary")) return json(summaryOf(patterns));
    if (url.pathname.endsWith("/compare/rating")) return json(rating);
    if (url.pathname.endsWith("/setlist")) return json({ content: [], totalElements: 0, totalPages: 1, number: 0, size: 30 });
    return json({}, 404);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <RivalCompareView viewerId={1} targetId={7} {...props} />
    </QueryClientProvider>,
  );
}
const dashboard = () => screen.findByRole("region", { name: state.locale === "ja" ? "ライバルダッシュボード" : "라이벌 대시보드" });
const detailCalls = () => fetchMock.mock.calls.map((c) => new URL(String(c[0]), "http://localhost")).filter((u) => /\/compare\/summary\/[A-Z_]+$/.test(u.pathname));

beforeEach(() => {
  state.locale = "ko";
  localStorage.clear();
  resetShowJacketsForTest();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  act(() => setJacketData(null));
});

describe("라이벌 대시보드 (D67, 6단계)", () => {
  it("머리에 총점 차(부호 글자)와 승 무 패를 보인다(속성별 합)", async () => {
    show();
    const box = await dashboard();
    expect(box).toHaveTextContent("총점 차");
    expect(box).toHaveTextContent(`${MINUS}312.10`);
    expect(box).toHaveTextContent("승 11 무 4 패 10");
  });

  it("평균 달성률 차는 부호가 글자로 보인다(+ / − / ±)와 공유 곡 0이면 `–`", async () => {
    show();
    const box = await dashboard();
    const rows = within(within(box).getByRole("list", { name: "속성별 승패" })).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("+1.8%");
    expect(rows[1]).toHaveTextContent("+0.5%");
    expect(rows[2]).toHaveTextContent("−0.4%");
    expect(rows[3]).not.toHaveTextContent("%"); // 이중 0곡
  });

  it("평균 달성률 차가 정확히 0.0이면 `±0.0%`로 보인다", async () => {
    show([pattern("SINGLE", "단일", { wins: 2, ties: 0, losses: 2, sharedCount: 4, rateDiffAvg: 0 }), pattern("COMPOUND", "복합"), pattern("COMPOSITE_SINGLE", "복합(단일)"), pattern("DOUBLE", "이중"), pattern("TRIPLE", "삼중")]);
    const box = await dashboard();
    const rows = within(within(box).getByRole("list", { name: "속성별 승패" })).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("±0.0%");
  });

  it("`%p`는 화면에 남지 않고 단위는 `%`만 나온다(2026-11-09)", async () => {
    show();
    const box = await dashboard();
    expect(box.textContent).not.toContain("%p");
    expect(box.textContent).toContain("%");
  });

  it("막대: 속성 다섯 줄이 항상 같은 순서로 나오고, 왼쪽 `패 N`·오른쪽 `승 N`·맨 오른쪽 평균 달성률 차가 글자로 있다", async () => {
    show();
    const box = await dashboard();
    const bars = within(box).getByRole("list", { name: "속성별 승패" });
    const rows = within(bars).getAllByRole("listitem");
    expect(rows.map((r) => r.getAttribute("data-key"))).toEqual(["SINGLE", "COMPOUND", "COMPOSITE_SINGLE", "DOUBLE", "TRIPLE"]);
    // 단일: 패 2 · 승 6 · +1.8%. 점수 차 합계(+30.50)는 보이지 않는다
    expect(rows[0]).toHaveTextContent("패 2");
    expect(rows[0]).toHaveTextContent("승 6");
    expect(rows[0]).toHaveTextContent("+1.8%");
    expect(rows[0]).not.toHaveTextContent("+30.50");
    // 복합(단일): −0.4%. 합계 −18.00은 보이지 않는다
    expect(rows[2]).toHaveTextContent("−0.4%");
    expect(rows[2]).not.toHaveTextContent(`${MINUS}18.00`);
    // 읽기 프로그램용 라벨 글자(숨김)가 값 앞에 붙는다
    expect(within(rows[0]).getByText("평균 달성률 차")).toHaveClass("sr-only");
    // 막대 글자는 줄바꿈하지 않고 최소 38px을 갖는다. 승 6이 가장 길다(100%), 패 5는 5/6
    const win = within(rows[0]).getByText("승 6");
    expect(win).toHaveClass("whitespace-nowrap", "min-w-[38px]");
    expect(win.style.width).toBe("100%");
    expect(within(rows[2]).getByText("패 5").style.width).toBe(`${(5 / 6) * 100}%`);
    // 승·패가 0인 쪽은 막대를 그리지 않는다(복합: 패 0)
    expect(within(rows[1]).queryByText(/^패/)).toBeNull();
  });

  it("공유 곡이 5곡 미만인 속성(0곡 포함)에 `※ 5곡 미만이라 참고용`을 보이고, 0곡은 값이 `–`다(0이 아니다)", async () => {
    show();
    const box = await dashboard();
    const rows = within(within(box).getByRole("list", { name: "속성별 승패" })).getAllByRole("listitem");
    expect(within(rows[0]).queryByText("※ 5곡 미만이라 참고용")).toBeNull(); // 9곡
    expect(within(rows[3]).getByText("※ 5곡 미만이라 참고용")).toBeInTheDocument(); // 이중 0곡
    expect(rows[3]).toHaveTextContent("–");
    expect(rows[3]).not.toHaveTextContent("%"); // 값 옆에 ※를 붙이지도, 0.0%를 쓰지도 않는다
    expect(within(rows[4]).queryByText("※ 5곡 미만이라 참고용")).toBeNull(); // 삼중 5곡
  });

  it("차트 전환 칸에는 막대·점 분포·레이더가 보이고 기본은 막대다(7단계)", async () => {
    show();
    const box = await dashboard();
    const group = within(box).getByRole("group", { name: "차트" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["막대", "점 분포", "레이더"]);
    expect(within(group).getByRole("button", { name: "막대" })).toHaveAttribute("aria-pressed", "true");
  });

  it("우세·열세·접전 요약 카드, 결론 문장, `속성별 상세` 구역이 없고 속성별 곡 목록도 요청하지 않는다(2026-12-24)", async () => {
    show();
    const box = await dashboard();
    expect(within(box).queryByRole("group", { name: "요약" })).toBeNull();
    expect(screen.queryByTestId("rival-conclusion")).toBeNull();
    expect(screen.queryByRole("region", { name: "속성별 상세" })).toBeNull();
    expect(screen.queryByText("우세 속성")).toBeNull();
    expect(screen.queryByText("가장 크게 앞선 곡")).toBeNull();
    expect(detailCalls()).toHaveLength(0);
  });

  it("승·무·패 기준 설명은 본문에 없고 승·무·패 옆 `?`를 누르면 보인다", async () => {
    show();
    const box = await dashboard();
    const note = "승·무·패는 달성률로 비교합니다. 총점은 레이팅(점수) 기준이라 승수와 순서가 다를 수 있습니다.";
    expect(screen.queryByText(note)).toBeNull();
    fireEvent.click(within(box).getByRole("button", { name: "승·무·패 기준 설명 보기" }));
    expect(within(box).getByRole("dialog", { name: "승·무·패 기준" })).toHaveTextContent(note);
  });

  it("차트 카드에 제목 `속성별 승패`와 `누르면 상세`가 있고, 막대 읽는 법은 `?`를 누르면 보인다", async () => {
    show();
    const card = within(await dashboard()).getByRole("region", { name: "차트" });
    const legend = "막대: 왼쪽 패(열세) · 오른쪽 승(우세) · 오른쪽 숫자는 평균 달성률 차";
    expect(within(card).getByRole("heading", { name: "속성별 승패" })).toBeInTheDocument();
    expect(within(card).getByText("누르면 상세")).toBeInTheDocument();
    expect(within(card).queryByText(legend)).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: "막대 읽는 법 설명 보기" }));
    expect(within(card).getByRole("dialog", { name: "막대 읽는 법" })).toHaveTextContent(legend);
  });

  it.each(["dot", "radar"] as const)("%s 차트에는 상세로 가는 링크가 없으므로 `누르면 상세`와 막대 도움말이 없다", async (chart) => {
    show(PATTERNS, { chart });
    const card = within(await dashboard()).getByRole("region", { name: "차트" });
    expect(within(card).getByRole("heading", { name: "속성별 승패" })).toBeInTheDocument();
    expect(within(card).queryByText("누르면 상세")).toBeNull();
    expect(within(card).queryByRole("button", { name: "막대 읽는 법 설명 보기" })).toBeNull();
    expect(within(card).queryByRole("link")).toBeNull();
  });

  it("막대의 속성 줄은 줄 전체가 그 속성의 상세 화면 링크이고 높이가 44px 이상이다(공유 곡 0곡인 속성도)", async () => {
    show();
    const bars = within(await dashboard()).getByRole("list", { name: "속성별 승패" });
    const links = within(bars).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(
      ["SINGLE", "COMPOUND", "COMPOSITE_SINGLE", "DOUBLE", "TRIPLE"].map((key) => `/players/7/compare/${key}`),
    );
    for (const link of links) expect(link).toHaveClass("min-h-11");
    expect(links[0]).toHaveTextContent("단일");
    expect(links[0]).toHaveTextContent("패 2");
    expect(links[0]).toHaveTextContent("승 6");
    expect(links[0]).toHaveTextContent("+1.8%");
  });

  it("아래쪽 전환은 `달성률 격차 | 레이팅 목록 | 곡별 승패` 한 줄이고, 고른 칸의 내용만 보인다(기본은 달성률 격차)", async () => {
    show();
    await dashboard();
    const group = screen.getByRole("group", { name: "보기" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["달성률 격차", "레이팅 목록", "곡별 승패"]);
    for (const b of buttons) expect(b).toHaveClass("whitespace-nowrap", "min-h-11");
    expect(buttons[0]).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "달성률 격차" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "그룹" })).toBeNull();

    fireEvent.click(buttons[1]);
    expect(screen.queryByRole("region", { name: "달성률 격차" })).toBeNull();
    expect(screen.getByRole("group", { name: "그룹" })).toBeInTheDocument();

    fireEvent.click(buttons[2]);
    expect(screen.queryByRole("region", { name: "레이팅 목록" })).toBeNull();
    expect(screen.queryByRole("group", { name: "그룹" })).toBeNull();
    expect(screen.getByRole("region", { name: "곡별 승패" })).toBeInTheDocument();
  });

  it("집계를 받지 못하면 안내 문구를 보이고 아래 비교 화면은 그대로 쓸 수 있다", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/compare/summary")) return json({ code: "X", message: "집계를 불러오지 못했습니다." }, 500);
      if (url.includes("/compare/rating")) return json(rating);
      return json({}, 404);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <RivalCompareView viewerId={1} targetId={7} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("집계를 불러오지 못했습니다.");
    expect(screen.getByRole("button", { name: "곡별 승패" })).toBeInTheDocument();
  });

  it("일본어: 제목·안내·도움말·전환 글자가 일본어다", async () => {
    state.locale = "ja";
    show();
    const box = await dashboard();
    expect(box).toHaveTextContent("総合点差");
    expect(box).toHaveTextContent("勝 11 分 4 敗 10");
    expect(within(box).getByRole("heading", { name: "属性別の勝敗" })).toBeInTheDocument();
    expect(within(box).getByText("タップで詳細")).toBeInTheDocument();
    expect(within(box).getByRole("button", { name: "棒グラフの見方の説明を見る" })).toBeInTheDocument();
    expect(within(box).getByRole("button", { name: "勝・分・敗の基準の説明を見る" })).toBeInTheDocument();
    const group = screen.getByRole("group", { name: "表示" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["達成率の差", "レーティング一覧", "曲別の勝敗"]);
    expect(screen.getByText("Rumiより達成率が低い曲はありません。")).toBeInTheDocument();
  });
});
