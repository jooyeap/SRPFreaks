import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChartStatsView } from "@/components/admin/ChartStatsView";
import type { ChartStatsDetail, ChartStatsMeta, StatsChart } from "@/lib/chart-stats";
import { parsePane, rangeEnd, rangeOptions, withPane, type ChartListPage, type ChartListRow } from "@/lib/chart-stats-list";

/** PC 2열(D125, 시안 ⑧): 1024px 이상에서만 줄 선택이 오른쪽 상세를 연다. jsdom에는 matchMedia가 없어서 가짜를 꽂는다. */

const META: ChartStatsMeta = { publicUsers: 41, minPlayers: 3, minFolderCharts: 3, recentDays: 7, generatedAt: "2026-12-22T04:40:00Z" };

function chart(id: number, title: string, tier: number | null = 6.8): StatsChart {
  return { songDifficultyId: id, songId: 100 + id, title, part: "GUITAR", difficulty: "MASTER", level: 9.95, tier };
}

function row(c: StatsChart): ChartListRow {
  return {
    chart: c, pattern: "복합", players: 18, records: 40, recent7: 3, avgRate: 93.87, folderAvgRate: 89.5, deviation: 4.4, compareCharts: 8,
    songSe: 1.94, folderSe: 1.1, deviationSe: 2.2, lowSample: false,
  };
}

const ROWS = [row(chart(1, "Nature")), row(chart(2, "TRIAXIS"))];

function detailOf(id: number): ChartStatsDetail {
  const c = ROWS.find((r) => r.chart.songDifficultyId === id)?.chart ?? chart(id, "?");
  return {
    chart: c, pattern: "복합", players: 18, records: 60, avgRate: 93.88, medianRate: 94.5, q1Rate: 91, q3Rate: 97, folderAvgRate: 89.5, deviation: 4.4,
    folderSampleCharts: 6, compareCharts: 6, basis: "all", songSe: 1.93, folderSe: 2.1, deviationSe: 2.85, bins: { lt80: 1, s: 2, sp: 5, ss: 8, max: 2 },
    levelPeers: null, lowSample: false, meta: META,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function setWide(wide: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: wide && query.includes("1024px"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe("서열표 분석 PC 목록+상세 (D125)", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const pushed: string[] = [];

  beforeEach(() => {
    fetchMock.mockReset();
    pushed.length = 0;
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), "http://localhost");
      const path = url.pathname;
      if (path.endsWith("/admin/chart-stats/charts")) {
        const page: ChartListPage = { content: ROWS, page: 0, size: 50, totalElements: 57, totalPages: 1, meta: META, sortApplied: "deviation", dir: "desc", basis: "all", minPlayers: 3 };
        return Promise.resolve(json(page));
      }
      const detail = /\/charts\/(\d+)\/detail$/.exec(path);
      if (detail) return Promise.resolve(json(detailOf(Number(detail[1]))));
      if (/\/charts\/\d+\/bands$/.test(path)) return Promise.resolve(json({ players: 0, bands: [], scatter: null, meta: META }));
      if (/\/charts\/\d+\/players$/.test(path)) return Promise.resolve(json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0, meta: META }));
      if (path.endsWith("/tier-history")) return Promise.resolve(json({ content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 }));
      if (path.endsWith("/folder-distribution")) return Promise.resolve(json({ content: [{ tier: 6.0, cells: [] }, { tier: 6.7, cells: [] }], page: 0, size: 100, totalElements: 2, totalPages: 1, users: [], meta: META }));
      return Promise.resolve(json({}, 404));
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    cleanup();
  });

  /** 주소(query)를 들고 있는 작은 틀: 실제 화면에서 router.push/replace가 하는 일을 흉내 낸다. */
  function Harness({ initial = "" }: { initial?: string }) {
    const [query, setQuery] = useState(initial);
    return (
      <ChartStatsView
        viewerId={1}
        query={query}
        onQueryChange={(next, mode = "replace") => {
          if (mode === "push") pushed.push(next);
          setQuery(next);
        }}
      />
    );
  }

  function renderView(initial = "") {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <Harness initial={initial} />
      </QueryClientProvider>,
    );
  }

  function urls(): string[] {
    return fetchMock.mock.calls.map((call) => String(call[0]));
  }

  it("PC: 줄을 누르면 페이지 이동 없이 오른쪽에 상세가 열리고 그 줄이 강조된다", async () => {
    setWide(true);
    renderView();
    const link = await screen.findByRole("link", { name: "TRIAXIS 유저별 상세 보기" });
    expect(screen.getByText("목록에서 곡을 고르면 상세가 열립니다.")).toBeInTheDocument();

    fireEvent.click(link);

    const pane = await screen.findByTestId("detail-pane");
    expect(await within(pane).findByRole("heading", { name: "TRIAXIS" })).toBeInTheDocument();
    await waitFor(() => expect(urls().some((u) => u.includes("/charts/2/detail"))).toBe(true));
    // 선택 줄 강조(aria-current)는 그 줄 하나뿐이고, 곡을 고르는 것은 주소 기록(push)에 남는다
    const rows = screen.getAllByTestId("list-row");
    expect(rows.filter((r) => r.getAttribute("aria-current") === "true")).toEqual([rows[1]]);
    expect(pushed).toEqual(["chart=2"]);
    // 상세 헤더에 서열표에서 수정, 뒤로 가기 링크는 없다
    expect(within(pane).getByRole("link", { name: "서열표에서 수정" })).toHaveAttribute("href", "/songs/102?chart=2");
    expect(within(pane).queryByRole("link", { name: "서열표 분석으로 돌아가기" })).toBeNull();
    // 정보량은 모바일과 같다: 신뢰 줄·3칸·히스토그램, 입구 카드(수정 줄은 헤더가 맡는다)
    expect(within(pane).getByText("비교 채보")).toBeInTheDocument();
    expect(within(pane).getAllByText("중앙값").length).toBeGreaterThan(0);
    expect(within(pane).getByRole("button", { name: /플레이어 18명/ })).toBeInTheDocument();
    expect(within(pane).getAllByRole("link", { name: "서열표에서 수정" })).toHaveLength(1);
  });

  it("다른 줄을 누르면 오른쪽 상세가 그 곡으로 바뀐다", async () => {
    setWide(true);
    renderView("chart=1");
    const pane = await screen.findByTestId("detail-pane");
    expect(await within(pane).findByRole("heading", { name: "Nature" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "TRIAXIS 유저별 상세 보기" }));

    expect(await within(pane).findByRole("heading", { name: "TRIAXIS" })).toBeInTheDocument();
  });

  it("주소의 chart(새로고침·링크 공유)로 상세가 열리고, 조건을 바꿔도 열린 상세가 닫히지 않는다", async () => {
    setWide(true);
    renderView("chart=2&part=guitar");
    const pane = await screen.findByTestId("detail-pane");
    expect(await within(pane).findByRole("heading", { name: "TRIAXIS" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "평균" }));

    await waitFor(() => expect(urls().some((u) => u.includes("sort=avg"))).toBe(true));
    expect(within(screen.getByTestId("detail-pane")).getByRole("heading", { name: "TRIAXIS" })).toBeInTheDocument();
  });

  it("PC: 필터는 패널이 아니라 가로 줄이다(필터 버튼 없음). 같은 값이 즉시 반영되고 결과 개수는 오른쪽에 있다", async () => {
    setWide(true);
    renderView();
    await screen.findByRole("list", { name: "곡 목록" });

    expect(screen.queryByRole("button", { name: /^필터/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Bass" }));
    await waitFor(() => expect(urls().some((u) => u.includes("part=bass"))).toBe(true));
    expect(screen.getByTestId("result-count")).toHaveTextContent("57개 채보");
    // 기준 난이도 구간은 같은 선택 상자(폴더에서 만든 선택지)
    const select = await screen.findByRole("combobox", { name: "레이팅 상수 난이도 구간" });
    await waitFor(() => expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["전체", "6.0~6.4", "6.5~6.9"]));
  });

  it("모바일(1024px 미만): 줄은 상세 화면으로 가는 링크이고 오른쪽 상세 칸이 없다", async () => {
    setWide(false);
    renderView();
    const link = await screen.findByRole("link", { name: "TRIAXIS 유저별 상세 보기" });
    expect(link).toHaveAttribute("href", "/admin/chart-stats/2");

    fireEvent.click(link);

    expect(screen.queryByTestId("detail-pane")).toBeNull();
    expect(pushed).toEqual([]);
    expect(urls().some((u) => u.includes("/detail"))).toBe(false);
  });

  it("주소 도우미: chart·band는 화이트리스트·숫자 검사 후에만 읽고, 선택이 없으면 조건 쿼리 그대로다", () => {
    expect(parsePane(new URLSearchParams("chart=12&band=mid"))).toEqual({ chart: 12, band: "mid" });
    expect(parsePane(new URLSearchParams("chart=abc&band=zzz"))).toEqual({ chart: null, band: null });
    expect(parsePane(new URLSearchParams("chart=-3"))).toEqual({ chart: null, band: null });
    expect(withPane("part=guitar", { chart: null, band: "high" })).toBe("part=guitar");
    expect(withPane("part=guitar", { chart: 5, band: null })).toBe("part=guitar&chart=5");
    expect(withPane("", { chart: 5, band: "low" })).toBe("chart=5&band=low");
  });

  it("구간 선택지는 폴더의 0.5 단위 묶음이고, 끝값은 시작 + 0.4다", () => {
    expect(rangeOptions([{ tier: 6.9 }, { tier: 6.0 }, { tier: 6.2 }, { tier: 8.5 }])).toEqual([
      { start: 6, label: "6.0~6.4" },
      { start: 6.5, label: "6.5~6.9" },
      { start: 8.5, label: "8.5~8.9" },
    ]);
    expect(rangeEnd(6.5)).toBe(6.9);
    expect(rangeEnd(0)).toBe(0.4);
  });
});
