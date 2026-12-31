import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChartStatsListTab } from "@/components/admin/ChartStatsListTab";
import { ChartStatsView } from "@/components/admin/ChartStatsView";
import type { ChartStatsMeta, StatsChart } from "@/lib/chart-stats";
import { listStateToParams, parseListState, type ChartListPage, type ChartListRow, type PaneState } from "@/lib/chart-stats-list";

const META: ChartStatsMeta = { publicUsers: 41, minPlayers: 3, minFolderCharts: 3, recentDays: 7, generatedAt: "2026-12-22T04:40:00Z" };

function chart(id: number, title: string, tier: number | null = 6.8): StatsChart {
  return { songDifficultyId: id, songId: 100 + id, title, part: "GUITAR", difficulty: "MASTER", level: 9.95, tier };
}

function row(over: Partial<ChartListRow> & { chart: StatsChart }): ChartListRow {
  return {
    pattern: "복합", players: 18, records: 40, recent7: 3, avgRate: 93.87, folderAvgRate: 89.5, deviation: 4.4, compareCharts: 8,
    songSe: 1.94, folderSe: 1.1, deviationSe: 2.2, lowSample: false, ...over,
  };
}

const ROWS: ChartListRow[] = [
  row({ chart: chart(1, "Nature") }),
  row({ chart: chart(2, "一網打尽"), players: 3, avgRate: 78.4, deviation: -7, songSe: 5.8, lowSample: true }),
  row({ chart: chart(3, "Far"), deviation: 15.2 }),
  row({ chart: chart(4, "New Song", null), pattern: null, players: 4, avgRate: 75, deviation: null, songSe: null, folderAvgRate: null, compareCharts: null, folderSe: null, deviationSe: null, lowSample: true }),
  row({ chart: chart(5, "Tiny"), players: 2, avgRate: null, deviation: null, songSe: null, lowSample: true }),
];

function listPage(over: Partial<ChartListPage> = {}): ChartListPage {
  return { content: ROWS, page: 0, size: 50, totalElements: 57, totalPages: 2, meta: META, sortApplied: "deviation", dir: "desc", basis: "all", minPlayers: 3, ...over };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("ChartStatsListTab (곡 목록, D122)", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let query = "";

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname.endsWith("/admin/chart-stats/folder-distribution")) {
        const folder = (tier: number) => ({ tier, cells: [] });
        return Promise.resolve(
          json({ content: [folder(6.0), folder(6.1), folder(6.5), folder(6.9), folder(8.2)], page: 0, size: 100, totalElements: 5, totalPages: 1, users: [], meta: META }),
        );
      }
      if (!url.pathname.endsWith("/admin/chart-stats/charts")) return Promise.resolve(json({}, 404));
      // 미정만 고르면 서버가 편차 정렬을 기록순으로 바꿔 알려 준다
      const undecidedOnly = url.searchParams.get("tier") === "undecided" && (url.searchParams.get("sort") ?? "deviation") === "deviation";
      // 서버는 쓴 정렬·방향을 그대로 돌려준다
      const sort = (url.searchParams.get("sort") ?? "deviation") as ChartListPage["sortApplied"];
      const dir = (url.searchParams.get("dir") ?? "desc") as ChartListPage["dir"];
      return Promise.resolve(json(listPage({ sortApplied: undecidedOnly ? "records" : sort, dir })));
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    cleanup();
  });

  /** 주소 쿼리를 상태로 들고 있는 작은 틀: 실제 화면에서는 주소(router.replace)가 하는 일을 흉내 낸다. */
  function Harness({ initial, onMeta = () => undefined }: { initial: string; onMeta?: (meta: ChartStatsMeta) => void }) {
    const [state, setState] = useState(() => parseListState(new URLSearchParams(initial)));
    query = listStateToParams(state).toString();
    const [pane, setPane] = useState<PaneState>({ chart: null, band: null });
    return <ChartStatsListTab viewerId={1} state={state} onStateChange={setState} onMeta={onMeta} pane={pane} onPaneChange={setPane} />;
  }

  function renderTab(initial = "", onMeta?: (meta: ChartStatsMeta) => void) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <Harness initial={initial} onMeta={onMeta} />
      </QueryClientProvider>,
    );
  }

  function apiUrls(): URL[] {
    return fetchMock.mock.calls.map((call) => new URL(String(call[0]), "http://localhost"));
  }

  async function rows() {
    const list = await screen.findByRole("list", { name: "곡 목록" });
    return within(list).getAllByTestId("list-row");
  }

  it("비교 기준을 바꿔 둔 목록의 줄 링크는 곡 상세 주소에 basis를 이어 준다(D123)", async () => {
    renderTab("basis=part");
    const first = (await rows())[0];

    expect(within(first).getByRole("link", { name: "Nature 유저별 상세 보기" })).toHaveAttribute("href", "/admin/chart-stats/1?basis=part");
  });

  it("줄은 곡명 / 파트·난이도 칩·속성·기준 / 편차 막대·값 / n·평균·±SE 세 줄이다", async () => {
    renderTab();
    const first = (await rows())[0];

    const link = within(first).getByRole("link", { name: "Nature 유저별 상세 보기" });
    expect(link).toHaveAttribute("href", "/admin/chart-stats/1");
    expect(first).toHaveTextContent("Guitar");
    expect(first).toHaveTextContent("MAS 9.95");
    expect(first).toHaveTextContent("복합");
    expect(first).toHaveTextContent("기준 6.8");
    expect(first).toHaveTextContent("+4.4");
    expect(first).toHaveTextContent("n=18 · 평균 93.87 · ±1.9");
    expect(within(first).getByTestId("list-bar-fill")).toHaveStyle({ left: "50%", width: "22%" });
    // 줄 순서: 곡명 → 칩 줄 → 막대 줄 → 숫자 줄
    const text = first.textContent ?? "";
    expect(text.indexOf("Nature")).toBeLessThan(text.indexOf("Guitar"));
    expect(text.indexOf("기준 6.8")).toBeLessThan(text.indexOf("+4.4"));
    expect(text.indexOf("+4.4")).toBeLessThan(text.indexOf("n=18"));
  });

  it("소표본(5명 미만)은 점선 막대와 옅은 글자이고 숫자는 그대로 보인다", async () => {
    renderTab();
    const [normal, low] = await rows();

    expect(normal).toHaveAttribute("data-low-sample", "false");
    expect(low).toHaveAttribute("data-low-sample", "true");
    expect(within(low).getByTestId("list-bar")).toHaveAttribute("data-dashed", "true");
    expect(within(low).getByTestId("list-bar-fill").className).toContain("border-dashed");
    expect(within(normal).getByTestId("list-bar-fill").className).not.toContain("border-dashed");
    expect(within(low).getByRole("link")).toHaveClass("text-fg-dim");
    expect(low).toHaveTextContent("−7.0");
    expect(low).toHaveTextContent("n=3 · 평균 78.40 · ±5.8");
  });

  it("편차가 ±10을 넘으면 막대 끝에 ›가 붙고 막대는 끝까지만 찬다", async () => {
    renderTab();
    const far = (await rows())[2];

    const fill = within(far).getByTestId("list-bar-fill");
    expect(fill).toHaveStyle({ width: "50%" });
    expect(fill).toHaveTextContent("›");
    expect(far).toHaveTextContent("+15.2");
  });

  it("미정·표본 부족 줄: 편차는 –, 막대는 가운데 선만, 평균이 없으면 표본 부족, 기준은 미정", async () => {
    renderTab();
    const all = await rows();
    const undecided = all[3];
    const tiny = all[4];

    expect(undecided).toHaveTextContent("미정");
    expect(undecided).toHaveTextContent("–");
    expect(within(undecided).queryByTestId("list-bar-fill")).toBeNull();
    expect(undecided).toHaveTextContent("n=4 · 평균 75.00");
    expect(undecided.textContent).not.toContain("±");
    expect(tiny).toHaveTextContent("n=2 · 표본 부족");
  });

  it("응답이 오면 집계 기준(meta)을 위로 올린다", async () => {
    const onMeta = vi.fn();
    renderTab("", onMeta);
    await rows();

    expect(onMeta).toHaveBeenCalledWith(META);
  });

  it("필터는 선택 즉시 반영되고(적용 버튼 없음) 조건 칩과 개수 배지가 생기며 ✕로 풀린다", async () => {
    renderTab();
    await rows();
    expect(screen.queryByTestId("filter-count")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));
    expect(screen.queryByRole("button", { name: "적용" })).toBeNull();
    const panel = document.getElementById(screen.getByRole("button", { name: /^필터/ }).getAttribute("aria-controls") ?? "") as HTMLElement;
    fireEvent.click(within(panel).getByRole("button", { name: "Guitar" }));
    fireEvent.click(within(panel).getByRole("button", { name: "복합" }));

    await waitFor(() => expect(apiUrls().some((u) => u.searchParams.get("part") === "guitar" && u.searchParams.get("pattern") === "복합")).toBe(true));
    expect(screen.getByTestId("filter-count")).toHaveTextContent("2");
    expect(query).toBe("part=guitar&pattern=%EB%B3%B5%ED%95%A9");
    const chips = within(screen.getByRole("list", { name: "적용된 조건" }));
    expect(chips.getAllByRole("button").map((b) => b.textContent)).toEqual(["Guitar ✕", "복합 ✕"]);

    fireEvent.click(chips.getByRole("button", { name: "Guitar 조건 해제" }));
    expect(screen.getByTestId("filter-count")).toHaveTextContent("1");
    expect(query).not.toContain("part=");
  });

  it("난이도·속성은 여러 개를 고를 수 있고, 서버에는 쉼표로 이어 보낸다", async () => {
    renderTab();
    await rows();
    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));

    fireEvent.click(screen.getByRole("button", { name: "MAS" }));
    fireEvent.click(screen.getByRole("button", { name: "EXT" }));
    expect(["단일", "복합(단일)", "복합", "이중", "삼중"].map((name) => screen.getByRole("button", { name }))).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "단일" }));

    await waitFor(() => expect(apiUrls().some((u) => u.searchParams.get("difficulty") === "EXT,MAS" && u.searchParams.get("pattern") === "단일")).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "MAS" }));
    expect(query).toContain("difficulty=EXT");
    expect(query).not.toContain("MAS");
  });

  it("결과 개수는 서버의 전체 개수이고 초기화는 조건을 모두 풀지만 정렬은 둔다", async () => {
    renderTab("part=bass&sort=avg&dir=asc&tier=set&minPlayers=0");
    await rows();
    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));

    expect(await screen.findByTestId("result-count")).toHaveTextContent("57개 채보");
    expect(screen.getByRole("switch", { name: "플레이어 3명 이상만" })).toHaveAttribute("aria-checked", "false");

    fireEvent.click(screen.getByRole("button", { name: "초기화" }));

    expect(query).toBe("sort=avg&dir=asc");
    expect(screen.queryByRole("list", { name: "적용된 조건" })).toBeNull();
    expect(screen.getByRole("switch", { name: "플레이어 3명 이상만" })).toHaveAttribute("aria-checked", "true");
  });

  it("표본 스위치를 끄면 minPlayers=0으로 다시 묻는다", async () => {
    renderTab();
    await rows();
    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));

    fireEvent.click(screen.getByRole("switch", { name: "플레이어 3명 이상만" }));

    await waitFor(() => expect(apiUrls().some((u) => u.searchParams.get("minPlayers") === "0")).toBe(true));
    expect(within(screen.getByRole("list", { name: "적용된 조건" })).getByRole("button", { name: "표본 제한 없음 조건 해제" })).toBeInTheDocument();
  });

  it("비교 기준과 기준 난이도 구간을 고르면 서버 쿼리와 주소에 담긴다", async () => {
    renderTab();
    await rows();
    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));

    fireEvent.click(screen.getByRole("button", { name: "같은 속성" }));
    // 선택지는 서열표 폴더(폴더 분포 응답)의 0.5 단위 구간에서 만든다
    const select = await screen.findByRole("combobox", { name: "레이팅 상수 난이도 구간" });
    await waitFor(() => expect(within(select).getAllByRole("option").length).toBeGreaterThan(1));
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["전체", "6.0~6.4", "6.5~6.9", "8.0~8.4"]);
    fireEvent.change(select, { target: { value: "6.5" } });

    await waitFor(() => expect(apiUrls().some((u) => u.searchParams.get("basis") === "pattern" && u.searchParams.get("tierMin") === "6.5" && u.searchParams.get("tierMax") === "6.9")).toBe(true));
    expect(query).toBe("tierMin=6.5&tierMax=6.9&basis=pattern");
    const chips = within(screen.getByRole("list", { name: "적용된 조건" }));
    expect(chips.getByRole("button", { name: "기준 6.5~6.9 조건 해제" })).toBeInTheDocument();
    expect(chips.getByRole("button", { name: "비교 기준: 같은 속성 조건 해제" })).toBeInTheDocument();
    expect(select).toHaveValue("6.5");

    // `전체`를 고르면 구간이 풀린다
    fireEvent.change(select, { target: { value: "all" } });
    await waitFor(() => expect(query).toBe("basis=pattern"));
  });

  it("선택지에 없는 옛 주소의 구간은 그 구간을 마지막 선택지로 보여 주고, 다른 구간을 고르기 전까지 유지한다", async () => {
    renderTab("tierMin=6.5");
    await rows();
    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));

    const select = await screen.findByRole("combobox", { name: "레이팅 상수 난이도 구간" });
    expect(select).toHaveValue("custom");
    expect(within(select).getByRole("option", { name: "기준 6.5~" })).toBeInTheDocument();
    expect(query).toBe("tierMin=6.5");
  });

  it("정렬이 기록·최근 7일일 때만 줄 끝에 값이 붙고, 기본 정렬에서는 붙지 않는다(시안 ①의 3줄 유지)", async () => {
    renderTab();
    const first = (await rows())[0];
    expect(first.textContent).not.toContain("기록 40건");
    expect(first.textContent).not.toContain("최근 7일");
    expect(document.querySelector("[data-recent-range]")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "기록" }));
    await waitFor(async () => expect((await rows())[0]).toHaveTextContent("n=18 · 평균 93.87 · ±1.9 · 기록 40건"));

    fireEvent.click(screen.getByRole("button", { name: "최근 7일" }));
    await waitFor(async () => expect((await rows())[0]).toHaveTextContent("· 최근 7일 +3건"));
    // 정렬이 최근 7일일 때만 날짜 범위 안내 한 줄(D98)
    await waitFor(() => expect(document.querySelector("[data-recent-range]")?.textContent).toMatch(/^최근 7일은 \d{2}-\d{2}~\d{2}-\d{2}입니다\(서울 기준, 오늘 포함\)\.$/));

    fireEvent.click(screen.getByRole("button", { name: "평균" }));
    await waitFor(() => expect(document.querySelector("[data-recent-range]")).toBeNull());
  });

  it("미정 필터에서는 정렬이 자동으로 기록순으로 바뀔 때도, 다른 정렬일 때도 기록 건수가 보인다", async () => {
    renderTab("tier=undecided");
    await waitFor(async () => expect((await rows())[0]).toHaveTextContent("기록 40건"));
    expect(await screen.findByTestId("sort-switched")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "평균" }));
    await waitFor(async () => expect((await rows())[0]).toHaveTextContent("기록 40건"));
  });

  it("정렬 칩과 방향을 바꾸면 서버에 그 값으로 묻고 주소에 남는다", async () => {
    renderTab();
    await rows();

    fireEvent.click(screen.getByRole("button", { name: "평균" }));
    fireEvent.click(screen.getByRole("button", { name: "정렬 방향" }));

    await waitFor(() => expect(apiUrls().some((u) => u.searchParams.get("sort") === "avg" && u.searchParams.get("dir") === "asc")).toBe(true));
    expect(query).toBe("sort=avg&dir=asc");
    expect(screen.getByRole("button", { name: "평균" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "정렬 방향" })).toHaveTextContent("작은 순 ▲");
    for (const name of ["편차", "평균", "인원", "기록", "최근 7일"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it("주소의 이상한 값은 무시하고 정상 값만 화면에 반영한다", async () => {
    renderTab("sort=name&dir=up&part=drums&difficulty=MAS,XXX&tier=weird");
    await rows();

    expect(screen.getByRole("button", { name: "편차" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "정렬 방향" })).toHaveTextContent("큰 순 ▼");
    expect(screen.getByRole("button", { name: "MAS 조건 해제" })).toBeInTheDocument();
    expect(apiUrls()[0].searchParams.get("part")).toBeNull();
    expect(apiUrls()[0].searchParams.get("difficulty")).toBe("MAS");
    expect(apiUrls()[0].searchParams.get("tier")).toBeNull();
  });

  it("미정을 고르면 편차 정렬이 기록순으로 바뀌고 그 사실이 칩과 안내로 보인다", async () => {
    renderTab();
    await rows();
    expect(screen.queryByTestId("sort-switched")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));

    fireEvent.click(within(document.getElementById(screen.getByRole("button", { name: /^필터/ }).getAttribute("aria-controls") ?? "") as HTMLElement).getByRole("button", { name: "미정" }));

    expect(await screen.findByTestId("sort-switched")).toHaveTextContent("미정은 편차를 낼 수 없어 기록 순으로 보입니다.");
    expect(screen.getByRole("button", { name: "기록" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "편차" })).toHaveAttribute("aria-pressed", "false");
    // 사용자가 고른 정렬(편차)은 주소에 그대로 둔다: 미정을 풀면 다시 편차 정렬이다
    expect(query).toBe("tier=undecided");
  });

  it("곡명 검색은 잠깐 기다렸다가 서버와 주소에 반영한다", async () => {
    renderTab();
    await rows();

    fireEvent.change(screen.getByRole("searchbox", { name: "곡명 검색" }), { target: { value: "나이트" } });

    await waitFor(() => expect(apiUrls().some((u) => u.searchParams.get("q") === "나이트")).toBe(true));
    expect(query).toBe("q=%EB%82%98%EC%9D%B4%ED%8A%B8");
  });

  it("조건에 맞는 곡이 없으면 안내를 보인다", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json(listPage({ content: [], totalElements: 0, totalPages: 0 }))));
    renderTab();

    expect(await screen.findByText("조건에 맞는 채보가 없습니다.")).toBeInTheDocument();
  });

  it("조회가 실패하면 안내와 다시 시도가 보인다", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json({ code: "INTERNAL_ERROR", message: "x" }, 500)));
    renderTab();

    expect(await screen.findByRole("button", { name: "다시 시도" })).toBeInTheDocument();
  });

  it("판정·경고 말이 화면 어디에도 없다", async () => {
    renderTab();
    await rows();
    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));

    expect(document.body.textContent).not.toMatch(/(후보|역전|적정|경고|쉬운|쉬움|어려운|어려움|너무)/);
  });
});

describe("ChartStatsView 곡 목록 연결 (D122)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/admin/chart-stats/charts")) return Promise.resolve(json(listPage()));
      if (url.includes("/admin/chart-stats/folder-distribution")) {
        return Promise.resolve(json({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 0, users: [], meta: META }));
      }
      return Promise.resolve(json({}, 404));
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    cleanup();
  });

  function renderView(props: { query?: string; onQueryChange?: (query: string) => void } = {}) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <ChartStatsView viewerId={1} {...props} />
      </QueryClientProvider>,
    );
  }

  it("곡 목록이 기본 탭이고 머리에 공개 프로필 N명 · 집계 시각(서울)이 보인다", async () => {
    renderView();

    expect(screen.getByRole("tab", { name: "곡 목록" })).toHaveAttribute("aria-selected", "true");
    const trust = await screen.findByTestId("trust-line");
    expect(trust).toHaveTextContent("공개 프로필 41명");
    expect(trust).toHaveTextContent("집계 12-22 13:40");
  });

  it("폴더 분포 탭에도 같은 신뢰 줄이 맨 위(탭 위)에 있다", async () => {
    renderView();
    fireEvent.click(screen.getByRole("tab", { name: "폴더 분포" }));

    await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("folder-distribution"))).toBe(true));
    const trust = await screen.findByTestId("trust-line");
    expect(trust).toHaveTextContent("공개 프로필 41명");
    expect(trust).toHaveTextContent("집계 12-22 13:40");
    // 신뢰 줄은 탭 줄보다 위에 있다
    const tablist = screen.getByRole("tablist", { name: "서열표 분석 구분" });
    expect(trust.compareDocumentPosition(tablist) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("집계 시각이 없는 옛 응답이면 시각 없이 인원만 보인다", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json(listPage({ meta: { ...META, generatedAt: undefined } }))));
    renderView();

    const trust = await screen.findByTestId("trust-line");
    expect(trust).toHaveTextContent("공개 프로필 41명");
    expect(trust.textContent).not.toContain("집계");
  });

  it("주소 쿼리(query)를 읽어 화면에 반영하고, 바꾸면 onQueryChange로 새 쿼리를 올린다", async () => {
    const onQueryChange = vi.fn();
    renderView({ query: "sort=avg&part=bass", onQueryChange });

    expect(await screen.findByRole("button", { name: "평균" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Bass 조건 해제" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "정렬 방향" }));

    expect(onQueryChange).toHaveBeenCalledWith("part=bass&sort=avg&dir=asc");
  });

  it("주소가 따라오기 전에 칩을 연달아 눌러도 앞의 선택이 사라지지 않는다", async () => {
    const onQueryChange = vi.fn();   // 주소가 바뀌어 돌아오지 않는 상황(느린 주소 갱신)
    renderView({ query: "", onQueryChange });
    await screen.findByTestId("trust-line");
    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));

    fireEvent.click(screen.getByRole("button", { name: "Guitar" }));
    fireEvent.click(screen.getByRole("button", { name: "복합" }));

    expect(onQueryChange).toHaveBeenLastCalledWith("part=guitar&pattern=%EB%B3%B5%ED%95%A9");
  });

  it("「?」를 누르면 읽는 법 시트가 시안의 문구로 열리고 닫을 수 있다", async () => {
    renderView();
    await screen.findByTestId("trust-line");

    fireEvent.click(screen.getByRole("button", { name: "읽는 법 보기" }));

    const sheet = await screen.findByRole("region", { name: "읽는 법" });
    expect(sheet).toHaveTextContent("이 채보의 평균 달성률에서 같은 레이팅 상수 난이도 폴더의 평균을 뺀 값입니다. 막대가 ›로 끝나면 ±10을 넘은 값입니다.");
    expect(sheet).toHaveTextContent("n은 이 채보를 친 공개 프로필 플레이어 수(유저별 최고 1개, 3명 미만은 미표시)입니다.");
    expect(sheet).toHaveTextContent("5명 미만이라 값이 쉽게 흔들립니다.");
    expect(sheet).toHaveTextContent("서열표를 바꿀지는 운영자가 판단합니다.");

    fireEvent.click(screen.getByRole("button", { name: "읽는 법 닫기" }));
    expect(screen.queryByRole("region", { name: "읽는 법" })).toBeNull();
  });
});
