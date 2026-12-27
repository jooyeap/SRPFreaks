import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeNews, NEW_NOTICE_DAYS, isNewNotice } from "@/components/home/HomeNews";
import type { TierChangeResponse } from "@/lib/api-types";
import { koT } from "@/i18n/ko-translator";
import { newsChangeTexts } from "@/lib/tier-change-texts";
import { mergeSameChart } from "@/lib/tier-changes";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
const DAY = 24 * 60 * 60 * 1000;
/** 지금으로부터 daysAgo일 전에 올라온 공지. 날짜를 고정하면 시간이 지나 "새 공지" 조건이 깨지므로 지금 시각 기준으로 만든다 */
function notice(id: number, title: string, daysAgo: number) {
  const at = new Date(Date.now() - daysAgo * DAY).toISOString();
  return { id, title, content: "본문은 홈에 보이지 않는다", createdAt: at, updatedAt: at };
}
const page = <T,>(content: T[]) => ({ content, page: 0, size: 10, totalElements: content.length, totalPages: 1 });

function change(over: Partial<TierChangeResponse> & { id: number; title: string; daysAgo: number }): TierChangeResponse {
  const { id, title, daysAgo, ...rest } = over;
  return {
    changedAt: new Date(Date.now() - daysAgo * DAY).toISOString(),
    created: false,
    songDifficultyId: id,
    songId: id * 10,
    title,
    part: "GUITAR",
    difficulty: "MASTER",
    level: 9.1,
    beforeTier: 5.8,
    afterTier: 5.7,
    beforePattern: "단일",
    afterPattern: "단일",
    beforeRecommend: "상",
    afterRecommend: "상",
    ...rest,
  };
}

describe("isNewNotice", () => {
  const now = Date.parse("2026-11-02T00:00:00Z");
  it("올린 지 7일 이내면 새 공지, 그보다 오래되면 아니다", () => {
    expect(NEW_NOTICE_DAYS).toBe(7);
    expect(isNewNotice("2026-10-26T00:00:00Z", now)).toBe(true);
    expect(isNewNotice("2026-10-25T23:59:59Z", now)).toBe(false);
  });
});

describe("newsChangeTexts", () => {
  const texts = (rows: TierChangeResponse[]) => newsChangeTexts(mergeSameChart(rows)[0], koT);
  it("바뀐 항목은 이전 → 이후로 쓰고 기준 난이도가 바뀌면 상수도 같이 쓴다 (5.8 → 5.7 = 13.00 → 12.00 아님: 5×5.8−15… 공식대로)", () => {
    // T ≤ 6.0 이면 10×T − 45: 5.8 → 13.00, 5.7 → 12.00
    expect(texts([change({ id: 1, title: "a", daysAgo: 1 })])).toEqual(["기준 5.8 → 5.7", "상수 13.00 → 12.00"]);
  });
  it("속성·추천이 바뀐 것도 이전 → 이후", () => {
    const row = change({ id: 1, title: "a", daysAgo: 1, beforeTier: 5.7, afterTier: 5.7, beforePattern: "단일", afterPattern: "복합(단일)", beforeRecommend: "상", afterRecommend: "중" });
    expect(texts([row])).toEqual(["속성 단일 → 복합(단일)", "추천 상 → 중"]);
  });
  it("추가된 채보는 새 값만 쓴다(상수·이전 값 없음)", () => {
    const row = change({ id: 1, title: "a", daysAgo: 1, created: true, beforeTier: null, afterTier: 5.7, beforePattern: null, afterPattern: "복합", beforeRecommend: null, afterRecommend: "상" });
    expect(texts([row])).toEqual(["기준 5.7", "속성 복합"]);
  });
});

describe("HomeNews", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let notices: ReturnType<typeof notice>[];
  let changes: TierChangeResponse[];
  beforeEach(() => {
    notices = [notice(3, "세 번째", 1), notice(2, "두 번째", 2), notice(1, "오래된 공지", 8)];
    changes = [change({ id: 1, title: "변경 곡", daysAgo: 1 }), change({ id: 2, title: "추가 곡", daysAgo: 2, created: true, beforeTier: null, afterTier: 5.7, beforePattern: null, afterPattern: "복합" }), change({ id: 3, title: "오래된 변경", daysAgo: 9 })];
    fetchMock.mockReset();
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/songs/tier-changes")) return Promise.resolve(json(page(changes)));
      if (url.includes("/notices")) return Promise.resolve(json(page(notices)));
      return Promise.resolve(json({}, 404));
    });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const renderView = () =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <HomeNews viewerId={1} />
      </QueryClientProvider>,
    );

  it("처음에는 접힌 한 줄(공지 N · 서열표 변경 N)만 보이고 본문은 없다 (7일 지난 것은 세지 않는다)", async () => {
    renderView();
    const toggle = await screen.findByRole("button", { name: /새소식/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle.textContent).toContain("공지 2 · 서열표 변경 2");
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByText("세 번째")).toBeNull();
  });

  it("누르면 같은 카드 안에서 펼쳐지고 공지 탭에 새 공지만 보인다. 접기로 다시 접는다", async () => {
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: /새소식/ }));
    const region = screen.getByRole("region", { name: "새소식" });
    expect(within(region).getByRole("tab", { name: /공지/, selected: true })).toBeInTheDocument();
    expect(within(region).getByText("세 번째")).toBeInTheDocument();
    expect(within(region).queryByText("오래된 공지")).toBeNull();
    expect(within(region).getByText("2건 중 2건")).toBeInTheDocument();
    expect(within(region).getByRole("link", { name: "전체 보기 ›" })).toHaveAttribute("href", "/notices");
    fireEvent.click(within(region).getByRole("button", { name: /접기/ }));
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("button", { name: /새소식/ })).toHaveAttribute("aria-expanded", "false");
  });

  it("서열표 변경 탭: 이전 → 이후, 추가는 새 값만, 변경/추가 표시와 MM-DD 날짜, 내 기록은 없다", async () => {
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: /새소식/ }));
    fireEvent.click(screen.getByRole("tab", { name: /서열표 변경/ }));
    const panel = screen.getByRole("tabpanel");
    const rows = within(panel).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain("변경 곡");
    expect(rows[0].textContent).toContain("변경");
    expect(rows[0].textContent).toContain("기준 5.8 → 5.7");
    expect(rows[0].textContent).toContain("상수 13.00 → 12.00");
    expect(rows[0].textContent).toMatch(/\d\d-\d\d/);
    expect(rows[0].textContent).not.toMatch(/\d{4}-\d\d-\d\d/);
    expect(rows[1].textContent).toContain("추가");
    expect(rows[1].textContent).toContain("기준 5.7");
    expect(rows[1].textContent).toContain("속성 복합");
    expect(rows[1].textContent).not.toContain("→");
    // 본인 기록 알약(랭크·달성률)은 없다
    expect(panel.textContent).not.toMatch(/%|MAX|EXC|SS|FC/);
    expect(within(screen.getByRole("region", { name: "새소식" })).getByRole("link", { name: "전체 보기 ›" })).toHaveAttribute("href", "/notices#tier-changes");
    expect(within(panel).getAllByRole("link")[0]).toHaveAttribute("href", "/songs/10?from=table&chart=1");
  });

  it("7일 안 항목이 있으면 그것만 보이고 점(NEW)은 7일 안 공지에만 붙는다", async () => {
    renderView();
    const toggle = await screen.findByRole("button", { name: /새소식/ });
    expect(toggle.querySelector("span.rounded-full")).not.toBeNull(); // 접힌 줄의 점(읽음 표시 모양)도 있다
    fireEvent.click(toggle);
    const rows = within(screen.getByRole("tabpanel")).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    rows.forEach((row) => expect(row.textContent).toContain("NEW"));
  });

  it("7일 밖 항목뿐이면 접힌 줄은 `최근 글 보기`이고, 펼치면 가장 최근 3건을 점 없이 보여 준다 (공지는 최신순 그대로)", async () => {
    notices = [notice(5, "다섯", 10), notice(4, "넷", 11), notice(3, "셋", 12), notice(2, "둘", 13), notice(1, "하나", 14)];
    changes = [change({ id: 1, title: "변경1", daysAgo: 9 }), change({ id: 2, title: "변경2", daysAgo: 10 }), change({ id: 3, title: "변경3", daysAgo: 11 }), change({ id: 4, title: "변경4", daysAgo: 12 })];
    renderView();
    const toggle = await screen.findByRole("button", { name: /새소식/ });
    expect(toggle.textContent).toContain("최근 글 보기");
    expect(toggle.textContent).not.toMatch(/\d/); // 0을 쓰지 않는다
    expect(toggle.querySelector("span.rounded-full")).toBeNull(); // 접힌 줄의 점도 없다
    fireEvent.click(toggle);
    const panel = screen.getByRole("tabpanel");
    const rows = within(panel).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining("다섯"), expect.stringContaining("넷"), expect.stringContaining("셋")]);
    rows.forEach((row) => expect(row.textContent).not.toContain("NEW"));
    expect(within(screen.getByRole("region", { name: "새소식" })).getByText("최근 3건")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "새소식" })).getByRole("link", { name: "전체 보기 ›" })).toHaveAttribute("href", "/notices");
    // 탭에는 7일 안 개수가 없으므로 숫자를 쓰지 않는다
    expect(screen.getByRole("tab", { name: "공지" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "서열표 변경" }));
    expect(within(screen.getByRole("tabpanel")).getAllByRole("listitem").map((r) => r.textContent)).toEqual([
      expect.stringContaining("변경1"),
      expect.stringContaining("변경2"),
      expect.stringContaining("변경3"),
    ]);
  });

  it("공지만 7일 안에 있고 변경은 오래됐으면 변경 탭은 가장 최근 것을 보여 준다 (공지 탭에는 점)", async () => {
    changes = [change({ id: 3, title: "오래된 변경", daysAgo: 9 })];
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: /새소식/ }));
    expect((await screen.findByRole("button", { name: /접기/ })).closest("section")).toHaveTextContent("공지 2");
    fireEvent.click(screen.getByRole("tab", { name: /서열표 변경/ }));
    const rows = within(screen.getByRole("tabpanel")).getAllByRole("listitem");
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain("오래된 변경");
  });

  it("공지·변경이 아예 없으면 영역은 그대로 그리고 각 탭에 한 줄 안내와 전체 보기 링크가 있다", async () => {
    notices = [];
    changes = [];
    renderView();
    const toggle = await screen.findByRole("button", { name: /새소식/ });
    expect(toggle.textContent).toContain("최근 글 보기");
    fireEvent.click(toggle);
    const region = screen.getByRole("region", { name: "새소식" });
    expect(within(region).getByText("아직 올라온 공지가 없습니다.")).toBeInTheDocument();
    expect(within(region).getByRole("link", { name: "전체 보기 ›" })).toHaveAttribute("href", "/notices");
    fireEvent.click(within(region).getByRole("tab", { name: /서열표 변경/ }));
    expect(within(region).getByText("아직 서열표 변경이 없습니다.")).toBeInTheDocument();
    expect(within(region).getByRole("link", { name: "전체 보기 ›" })).toHaveAttribute("href", "/notices#tier-changes");
  });

  it("불러오는 동안은 접힌 줄 높이의 자리(Skeleton)만 잡고, 끝나면 접힌 한 줄로 바뀐다", async () => {
    const { container } = renderView();
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(container.querySelector("[aria-busy='true']")?.className).toContain("h-11");
    expect(screen.queryByRole("button", { name: /새소식/ })).toBeNull();
    expect(await screen.findByRole("button", { name: /새소식/ })).toBeInTheDocument();
    expect(container.querySelector("[aria-busy='true']")).toBeNull();
  });

  it("공지만 있으면 서열표 변경 0으로 쓴다", async () => {
    changes = [];
    renderView();
    expect((await screen.findByRole("button", { name: /새소식/ })).textContent).toContain("서열표 변경 0");
  });

  it("접힌 줄의 `공지 N · 서열표 변경 N`은 줄 끝에서 쪼개지지 않게 묶여 있다 (360px)", async () => {
    renderView();
    const toggle = await screen.findByRole("button", { name: /새소식/ });
    expect(toggle.querySelector("span.truncate")?.className).toContain("whitespace-nowrap");
    expect(toggle.querySelector("span.truncate span")?.className).toContain("whitespace-nowrap");
  });

  it("공지를 못 받으면 공지 탭에 오류 문구, 변경을 못 받으면 변경 탭에 오류 문구가 나온다 (영역은 유지)", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/songs/tier-changes")) return Promise.resolve(json({}, 500));
      if (url.includes("/notices")) return Promise.resolve(json({}, 500));
      return Promise.resolve(json({}, 404));
    });
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: /새소식/ }));
    expect(screen.getByText("공지사항을 불러오지 못했습니다.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /서열표 변경/ }));
    expect(screen.getByRole("tabpanel").textContent).toMatch(/불러오지 못/);
  });
});
