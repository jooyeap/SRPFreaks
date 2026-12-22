import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChartStatsView } from "@/components/admin/ChartStatsView";
import type { ChartListRow } from "@/lib/chart-stats-list";
import type { ChartStatsMeta, FolderDistributionPage, StatsChart } from "@/lib/chart-stats";

const META: ChartStatsMeta = { publicUsers: 12, minPlayers: 3, minFolderCharts: 3, recentDays: 7 };

function chart(id: number, title: string, tier: number | null = 6.0): StatsChart {
  return { songDifficultyId: id, songId: 100 + id, title, part: "GUITAR", difficulty: "MASTER", level: 9.5, tier };
}

function page<T>(content: T[], over: Partial<{ page: number; totalPages: number }> = {}) {
  return { content, page: over.page ?? 0, size: 20, totalElements: content.length, totalPages: over.totalPages ?? 1, meta: META };
}

const DIST_USERS: FolderDistributionPage["users"] = [
  { userId: 1, nickname: "알파", tier: { key: "RED", displayName: "Red", minScore: 6000, nextDisplayName: null, nextMinScore: null }, totalScore: 6100 },
  { userId: 2, nickname: "베타", tier: { key: "GOLD", displayName: "Gold", minScore: 8000, nextDisplayName: null, nextMinScore: null }, totalScore: 8100 },
  { userId: 3, nickname: "감마", tier: { key: "IRIDESCENT", displayName: "Iridescent", minScore: 9500, nextDisplayName: null, nextMinScore: null }, totalScore: 9600 },
  { userId: 4, nickname: "델타", tier: { key: "BRONZE", displayName: "Bronze", minScore: 7000, nextDisplayName: null, nextMinScore: null }, totalScore: 7100 },
];

/** 5.8 폴더 유저 4명(점 4개), 5.9 폴더 유저 2명(표본 부족), 6.0 폴더 유저 3명(점 3개) */
const DIST: FolderDistributionPage = {
  content: [
    {
      tier: 5.8,
      cells: [
        { userId: 1, charts: 2, sumRate: 160, lastRecordedAt: "2026-11-20T15:30:00Z" },
        { userId: 2, charts: 1, sumRate: 90, lastRecordedAt: "2026-11-01T00:00:00Z" },
        { userId: 3, charts: 1, sumRate: 70, lastRecordedAt: "2026-10-15T06:00:00Z" },
        { userId: 4, charts: 4, sumRate: 340, lastRecordedAt: null },
      ],
    },
    {
      tier: 5.9,
      cells: [
        { userId: 1, charts: 1, sumRate: 50, lastRecordedAt: "2026-11-20T15:30:00Z" },
        { userId: 2, charts: 1, sumRate: 60, lastRecordedAt: "2026-11-01T00:00:00Z" },
      ],
    },
    {
      tier: 6.0,
      cells: [
        { userId: 1, charts: 1, sumRate: 70, lastRecordedAt: "2026-11-20T15:30:00Z" },
        { userId: 2, charts: 1, sumRate: 80, lastRecordedAt: "2026-11-01T00:00:00Z" },
        { userId: 3, charts: 1, sumRate: 90, lastRecordedAt: "2026-10-15T06:00:00Z" },
      ],
    },
  ],
  page: 0,
  size: 100,
  totalElements: 3,
  totalPages: 1,
  users: DIST_USERS,
  meta: META,
};

const LIST_ROWS: ChartListRow[] = [
  {
    chart: chart(4, "곡 넷"), pattern: "단일", players: 3, records: 6, recent7: 1, avgRate: 70, folderAvgRate: 88.33, deviation: -18.33,
    compareCharts: 3, songSe: 1.9, folderSe: 4.41, deviationSe: 4.8, lowSample: true,
  },
];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("ChartStatsView (서열표 분석)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/admin/chart-stats/charts")) {
        return Promise.resolve(json({ ...page(LIST_ROWS), sortApplied: "deviation", dir: "desc", basis: "all", minPlayers: 3 }));
      }
      if (url.includes("/admin/chart-stats/folder-distribution")) return Promise.resolve(json(DIST));
      return Promise.resolve(json({}, 404));
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  /** 기본 탭은 곡 목록(D122)이다. 다른 탭(폴더 분포)을 보려면 tab에 이름을 준다. 기본(null)은 열린 그대로 둔다. */
  function renderView(tab: string | null = null, query?: string) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const result = render(
      <QueryClientProvider client={client}>
        <ChartStatsView viewerId={1} query={query} />
      </QueryClientProvider>,
    );
    if (tab !== null) {
      fireEvent.click(screen.getByRole("tab", { name: tab }));
    }
    return result;
  }

  function urls(): string[] {
    return fetchMock.mock.calls.map((call) => String(call[0]));
  }

  /** 폴더 분포 탭을 열고 0.1 단위·전체 구간·전체 티어로 맞춘다(기본값은 화면 폭과 데이터에 따라 달라서 테스트가 직접 고른다). */
  async function openDistribution() {
    renderView();
    fireEvent.click(await screen.findByRole("tab", { name: "폴더 분포" }));
    fireEvent.click(await screen.findByRole("button", { name: "0.1 단위" }));
    fireEvent.click(screen.getByRole("button", { name: "전체 구간" }));
    fireEvent.click(screen.getByRole("button", { name: "전체" }));
    return screen.findByRole("group", { name: "폴더별 유저 평균 달성률 점 도표" });
  }

  it("폴더 분포 탭: 유저 3명 이상인 폴더에만 점이 있고 3명 미만은 표본 부족이다", async () => {
    const plot = await openDistribution();

    // 5.8 폴더 4개 + 6.0 폴더 3개. 5.9 폴더는 유저가 2명이라 점이 없다
    expect(plot.querySelectorAll("[data-dot]")).toHaveLength(7);
    expect(plot.querySelector('[data-insufficient="5.9"]')).not.toBeNull();
    expect(screen.getByText(/표본 부족 폴더\(유저 3명 미만\): 5\.9/)).toBeInTheDocument();
  });

  it("표본 부족 칸에는 음영만이 아니라 `부족` 글자도 있다 (D98: 모바일에는 title이 없어서)", async () => {
    const plot = await openDistribution();

    const cell = plot.querySelector('[data-insufficient="5.9"]') as HTMLElement;
    expect(cell.querySelector("[data-insufficient-label]")).toHaveTextContent("부족");
    // 정상 칸에는 글자가 없다
    expect(plot.querySelectorAll("[data-insufficient-label]")).toHaveLength(plot.querySelectorAll("[data-insufficient]").length);
  });

  it("실선이 그려져 있으면 범례에 `폴더 점의 평균` 줄이 있고, 선이 없으면 없다 (D98)", async () => {
    const plot = await openDistribution();
    // 0.1 단위: 5.9 폴더가 표본 부족이라 5.8과 6.0 사이에서 선이 끊겨 이어지는 선이 없다
    expect(plot.querySelectorAll("[data-average-line]")).toHaveLength(0);
    expect(screen.getByRole("list", { name: "티어 색 범례" }).querySelector("[data-legend-average]")).toBeNull();

    // 0.5 단위: 5.5~5.9와 6.0~6.4 묶음이 이어져 실선이 생긴다
    fireEvent.click(screen.getByRole("button", { name: "0.5 단위" }));
    fireEvent.click(screen.getByRole("button", { name: "전체 구간" }));
    const wide = await screen.findByRole("group", { name: "폴더별 유저 평균 달성률 점 도표" });
    expect(wide.querySelectorAll("[data-average-line]").length).toBeGreaterThan(0);
    expect(screen.getByRole("list", { name: "티어 색 범례" })).toHaveTextContent("폴더 점의 평균");
  });

  it("표로 보기: 폴더 평균은 `유저 평균의 평균`으로 라벨하고 곡 가중이 아님을 한 줄로 밝힌다 (D98)", async () => {
    await openDistribution();
    fireEvent.click(screen.getByRole("button", { name: "표로 보기" }));

    await screen.findByRole("list", { name: "폴더별 유저 평균 달성률 표" });
    expect(screen.getByText(/곡 수로 가중하지 않아, 유저마다 같은 비중/)).toBeInTheDocument();
    expect(screen.getAllByText(/유저 평균의 평균 \d/).length).toBeGreaterThan(0);
  });

  it("점 색은 유저의 티어 key(data-tier)이고 이름은 글자로도 보인다", async () => {
    const plot = await openDistribution();

    const red = within(plot).getByRole("button", { name: "5.8 폴더 · Red · 평균 80.00%" });
    expect(red).toHaveAttribute("data-tier", "RED");
    expect(within(plot).getByRole("button", { name: "5.8 폴더 · Iridescent · 평균 70.00%" })).toHaveAttribute("data-tier", "IRIDESCENT");
    // 색 값은 컴포넌트에 없다: 반투명 색 원은 chart-dot 클래스로 CSS 변수를 쓰고, 바깥 원이 테두리(윤곽)다
    const fill = red.querySelector("i");
    expect(fill?.className).toContain("chart-dot");
    expect(fill?.className).toContain("opacity-70");
    expect(red.querySelector("span")?.className).toContain("border");
    // 범례에도 티어 이름이 글자로 있다
    expect(within(screen.getByRole("list", { name: "티어 색 범례" })).getByText("Iridescent")).toBeInTheDocument();
  });

  it("점은 작고(10px) 같은 데이터는 늘 같은 자리에 찍힌다", async () => {
    const first = (await openDistribution()).querySelectorAll<HTMLElement>("[data-dot]");
    const positions = [...first].map((dot) => `${dot.style.left}/${dot.style.top}`);
    cleanup();

    const second = (await openDistribution()).querySelectorAll<HTMLElement>("[data-dot]");

    expect([...second].map((dot) => `${dot.style.left}/${dot.style.top}`)).toEqual(positions);
    expect(first[0].querySelector("span")?.className).toContain("h-2.5");
  });

  it("점을 누르면 아래 카드에 닉네임·티어·평균·곡 수·마지막 기록 저장일(서울 날짜)이 나오고 누르기 전에는 닉네임이 없다", async () => {
    const plot = await openDistribution();
    expect(document.body.textContent).not.toContain("알파");

    const point = within(plot).getByRole("button", { name: "5.8 폴더 · Red · 평균 80.00%" });
    fireEvent.click(point);

    const card = document.querySelector("[data-pick-card]") as HTMLElement;
    expect(card).not.toBeNull();
    expect(plot.contains(card)).toBe(false);   // 도표 위에 떠서 점을 가리지 않는다
    expect(card).toHaveTextContent("Red");
    expect(card).toHaveTextContent("알파");
    expect(card).toHaveTextContent("5.8");
    expect(card).toHaveTextContent("80.00%");
    expect(card).toHaveTextContent("2곡");
    // 2026-11-20 15:30 UTC = 서울 2026-11-21 00:30
    expect(card).toHaveTextContent("2026-11-21");
    expect(within(card).getByRole("link", { name: "유저 상세 ›" })).toHaveAttribute("href", "/players/1");
    expect(point).toHaveAttribute("aria-pressed", "true");
    // 다시 누르면 닫힌다
    fireEvent.click(point);
    expect(document.querySelector("[data-pick-card]")).toBeNull();
  });

  it("저장일을 모르는 유저는 `-`로 보인다", async () => {
    const plot = await openDistribution();

    fireEvent.click(within(plot).getByRole("button", { name: "5.8 폴더 · Bronze · 평균 85.00%" }));

    expect(document.querySelector("[data-pick-card]")).toHaveTextContent("마지막 기록 저장일-");
  });

  it("티어 강조 칩은 그 티어군이 아닌 점을 색 없는 작은 회색 점으로 만들고 범례가 같은 모양으로 알려 준다", async () => {
    const plot = await openDistribution();
    expect(plot.querySelectorAll("[data-dimmed]")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "~Red Gradient" }));

    // Red(5.8·6.0 폴더 각 1개)만 색으로, 나머지는 회색
    const dimmed = plot.querySelectorAll("[data-dimmed]");
    expect(dimmed).toHaveLength(7 - 2);
    expect(plot.querySelector('[data-tier="RED"]')).not.toHaveAttribute("data-dimmed");
    const gray = plot.querySelector('[data-tier="IRIDESCENT"]') as HTMLElement;
    expect(gray).toHaveAttribute("data-dimmed");
    expect(gray.querySelector("i.chart-dot")).toBeNull();
    const legend = screen.getByRole("list", { name: "티어 색 범례" });
    expect(within(legend).queryByText("Iridescent")).toBeNull();
    expect(legend.querySelector("[data-legend-other]")).toHaveTextContent("그 밖의 티어 (회색 점)5점");
  });

  it("기본 화면은 단순하다: 점이 가장 많은 티어군과 점이 가장 많은 구간이 미리 골라져 있고 `전체`로 풀 수 있다", async () => {
    renderView();
    fireEvent.click(await screen.findByRole("tab", { name: "폴더 분포" }));
    const plot = await screen.findByRole("group", { name: "폴더별 유저 평균 달성률 점 도표" });

    // 기본 단위 0.5, 구간 4.0~5.9(점 4개)가 6.0~7.9(점 3개)보다 많다. 티어군은 Bronze~Iridescent(점 3개 + 3개)가 가장 많다
    expect(screen.getByRole("button", { name: "Bronze~Iridescent" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "4.0~5.9" })).toHaveAttribute("aria-pressed", "true");
    expect(plot.querySelectorAll("[data-dot]")).toHaveLength(4);
    expect(plot.querySelectorAll("[data-dimmed]")).toHaveLength(1);   // Red 한 점만 회색

    fireEvent.click(screen.getByRole("button", { name: "전체" }));
    expect(plot.querySelectorAll("[data-dimmed]")).toHaveLength(0);
  });

  it("구간 칩을 고르면 그 구간의 폴더만 그려지고 `전체 구간`은 모두 그린다", async () => {
    const plot = await openDistribution();
    expect(plot.querySelectorAll("[data-dot]")).toHaveLength(7);

    fireEvent.click(screen.getByRole("button", { name: "6.0~6.9" }));
    expect(plot.querySelectorAll("[data-dot]")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "6.0~6.9" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "전체 구간" }));
    expect(plot.querySelectorAll("[data-dot]")).toHaveLength(7);
  });

  it("0.5 단위로 바꾸면 0.1 폴더의 칸이 합쳐져 채보 수 가중 평균이 된다", async () => {
    const plot = await openDistribution();

    fireEvent.click(screen.getByRole("button", { name: "0.5 단위" }));

    // 5.8 + 5.9 폴더 → 5.5~5.9 묶음. 알파는 3곡 합 210 → 70.00%. (단위를 바꾸면 구간은 그 단위의 기본으로 돌아간다)
    expect(within(plot).getByRole("button", { name: "5.5~5.9 폴더 · Red · 평균 70.00%" })).toBeInTheDocument();
  });

  it("표로 보기: 폴더 줄을 누르면 그 줄 안에 유저 목록(닉네임·티어·평균·곡 수·마지막 기록 저장일)이 펼쳐진다", async () => {
    await openDistribution();
    fireEvent.click(screen.getByRole("button", { name: "표로 보기" }));

    const list = await screen.findByRole("list", { name: "폴더별 유저 평균 달성률 표" });
    // 폴더 줄 3개(5.8 · 표본 부족 5.9 · 6.0). 처음에는 모두 접혀 있고 닉네임이 보이지 않는다
    expect(list.querySelectorAll("[data-row-folder]")).toHaveLength(3);
    expect(list).toHaveTextContent("표본 부족 (유저 2명)");
    expect(document.body.textContent).not.toContain("알파");
    const toggle = within(list).getByRole("button", { name: /^5\.8 유저 4명 유저 평균의 평균 81\.25%/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(within(list).queryByRole("table")).toBeNull();
    // 표본 부족 폴더는 유저가 드러나지 않으므로 펼 수 없다(버튼이 없다)
    expect(within(list.querySelector('[data-row-folder="5.9"]') as HTMLElement).queryByRole("button")).toBeNull();

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const table = within(list).getByRole("table", { name: "5.8 폴더 유저별 평균 달성률 목록" });
    expect(document.getElementById(toggle.getAttribute("aria-controls") ?? "")).toContainElement(table);
    // 평균 높은 순: 베타 90 · 델타 85 · 알파 80 · 감마 70
    const rows = within(table).getAllByRole("row").filter((row) => row.hasAttribute("data-user-row"));
    expect(rows.map((row) => row.getAttribute("data-user-row"))).toEqual(["2", "4", "1", "3"]);
    const alpha = rows[2];
    expect(alpha).toHaveTextContent("알파");
    expect(alpha).toHaveTextContent("Red");          // 티어는 색 점과 함께 글자로 적는다
    expect(alpha).toHaveTextContent("80.00%");
    expect(alpha).toHaveTextContent("2곡");
    expect(alpha).toHaveTextContent("2026-11-21");   // UTC 15:30 → 서울 다음 날
    expect(rows[1]).toHaveTextContent("델타");
    expect(rows[1]).toHaveTextContent("-");            // 저장일을 모르면 `-`
    // 다른 폴더는 그대로 닫혀 있다(여러 폴더를 따로 펼칠 수 있다)
    expect(within(list).getByRole("button", { name: /^6\.0 / })).toHaveAttribute("aria-expanded", "false");
    expect(within(list).getAllByRole("table")).toHaveLength(1);

    // 다시 누르면 접힌다
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(within(list).queryByRole("table")).toBeNull();
    // 도표로 돌아간다
    fireEvent.click(screen.getByRole("button", { name: "점 도표" }));
    expect(screen.getByRole("group", { name: "폴더별 유저 평균 달성률 점 도표" })).toBeInTheDocument();
  });

  it("표로 보기의 폴더 줄은 키보드로 조작하는 진짜 버튼이고 상태가 글자(▸/▾)로도 보인다", async () => {
    await openDistribution();
    fireEvent.click(screen.getByRole("button", { name: "표로 보기" }));
    const list = await screen.findByRole("list", { name: "폴더별 유저 평균 달성률 표" });

    const toggle = within(list).getByRole("button", { name: /^6\.0 / });
    // <button>이라 Tab 순서에 들고 Enter·Space가 브라우저에서 click으로 바뀐다(따로 키 처리를 만들지 않는다)
    expect(toggle.tagName).toBe("BUTTON");
    expect(toggle).toHaveAttribute("type", "button");
    expect(toggle.tabIndex).toBe(0);
    toggle.focus();
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveTextContent("▸");
    fireEvent.click(toggle);   // Enter·Space와 같은 click
    expect(toggle).toHaveTextContent("▾");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });

  it("「?」를 누르면 집계 기준이 서버가 준 기준 숫자로 보인다", async () => {
    renderView();
    await screen.findByRole("list", { name: "곡 목록" });

    fireEvent.click(screen.getByRole("button", { name: "읽는 법 보기" }));

    expect(await screen.findByText(/플레이어가 3명 미만인 곡은 평균을 숨기고/)).toBeInTheDocument();
    expect(screen.getByText(/비교할 곡이 3곡 미만이면 숨깁니다/)).toBeInTheDocument();
  });

  it("어느 탭에도 판정·경고 말이 없다(숫자와 +/− 부호뿐)", async () => {
    renderView();
    const JUDGMENT = /(후보|역전|적정|경고|쉬운|쉬움|어려운|어려움|너무)/;
    await screen.findByRole("list", { name: "곡 목록" });
    expect(document.body.textContent).not.toMatch(JUDGMENT);

    for (const name of ["폴더 분포"]) {
      fireEvent.click(screen.getByRole("tab", { name }));
      await screen.findByRole("tabpanel");
      await waitFor(() => expect(screen.queryByText("서열표 분석을 불러오는 중입니다.")).toBeNull());
      expect(document.body.textContent, name).not.toMatch(JUDGMENT);
    }
  });

  it("조회가 실패하면 안내와 다시 시도가 보인다", async () => {
    fetchMock.mockImplementation((input) =>
      Promise.resolve(String(input).includes("/admin/chart-stats/charts") ? json({ code: "INTERNAL_ERROR", message: "x" }, 500) : json(DIST)),
    );
    renderView();

    expect(await screen.findByRole("button", { name: "다시 시도" })).toBeInTheDocument();
  });

  it("탭은 곡 목록(기본)과 폴더 분포 둘뿐이다 (D125)", async () => {
    renderView(null);
    const tabs = within(await screen.findByRole("tablist", { name: "서열표 분석 구분" })).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["곡 목록", "폴더 분포"]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    for (const old of ["편차", "인기", "미정"]) {
      expect(screen.queryByRole("tab", { name: old })).toBeNull();
    }
  });

  it("옛 탭 주소(?tab=deviation 등)로 들어와도 깨지지 않고 곡 목록이 열린다", async () => {
    for (const old of ["deviation", "popularity", "undecided", "folders"]) {
      cleanup();
      fetchMock.mockClear();
      renderView(null, `tab=${old}`);
      expect(await screen.findByRole("list", { name: "곡 목록" })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: "곡 목록" })).toHaveAttribute("aria-selected", "true");
      // 옛 API는 화면이 부르지 않는다
      expect(urls().some((u) => /\/(deviation|popularity|undecided|folders)(\?|$)/.test(u))).toBe(false);
    }
  });
});
