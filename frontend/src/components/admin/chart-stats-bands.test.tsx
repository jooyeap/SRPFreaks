import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChartStatsDetailView } from "@/components/admin/ChartStatsDetailView";
import type { BandKey, ChartBands, ChartStatsDetail, ChartStatsMeta, ScatterPoint, StatsPlayerRow } from "@/lib/chart-stats";

const META: ChartStatsMeta = { publicUsers: 12, minPlayers: 3, minFolderCharts: 3, recentDays: 7 };
const CHART = { songDifficultyId: 10, songId: 1, title: "테스트곡", part: "GUITAR", difficulty: "MASTER", level: 9.95, tier: 6.8 } as const;

function detail(): ChartStatsDetail {
  return {
    chart: CHART, pattern: "복합", players: 18, records: 60, avgRate: 93.88, medianRate: 94.5, q1Rate: 91, q3Rate: 97, folderAvgRate: 89.5,
    deviation: 4.4, folderSampleCharts: 6, compareCharts: 6, basis: "all", songSe: 1.93, folderSe: 2.1, deviationSe: 2.85,
    bins: { lt80: 1, s: 2, sp: 5, ss: 8, max: 2 }, levelPeers: null, lowSample: false, meta: META,
  };
}

/** 시안 ⑨: 저 2명(표본 부족) / 중 8명 평균 91.8·중앙 92.4 / 고 8명 평균 96.1·중앙 96.4. */
function bands(over: Partial<ChartBands> = {}): ChartBands {
  return {
    players: 18,
    scatterMinPlayers: 18,
    bands: [
      { band: "low", players: 2, avgRate: null, medianRate: null, minRate: null, maxRate: null },
      { band: "mid", players: 8, avgRate: 91.8, medianRate: 92.4, minRate: 84, maxRate: 96 },
      { band: "high", players: 8, avgRate: 96.1, medianRate: 96.4, minRate: 89, maxRate: 99 },
    ],
    points: points(),
    ...over,
  };
}

/** 저 2 + 중 8 + 고 8 = 18개. 점수는 구간 안에 있는 값이다. */
function points(): ScatterPoint[] {
  const low = [1000, 6999.99];
  const mid = [7000, 7500, 8000, 8500, 9000, 9500, 9800, 9999.99];
  const high = [10000, 10200, 10500, 10800, 11000, 11200, 11500, 12500];
  return [...low, ...mid, ...high].map((score, index) => ({ score, rate: 80 + (index % 19) }));
}

function player(userId: number): StatsPlayerRow {
  return {
    userId, nickname: `nick${userId}`, tier: { key: "gold", displayName: "Gold", minScore: 100, nextDisplayName: null, nextMinScore: null },
    totalScore: 9000.5, bestRate: 93.456, playCount: 4, lastPlayedAt: "2026-11-10T03:00:00Z",
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("서열표 분석 · 곡 상세 · 플레이어 구간별 (D124)", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let bandsBody: ChartBands;
  let bandsStatus: number;

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    bandsBody = bands();
    bandsStatus = 200;
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/bands")) return Promise.resolve(json(bandsBody, bandsStatus));
      if (url.includes("/detail")) return Promise.resolve(json(detail()));
      if (url.includes("/players")) {
        return Promise.resolve(json({ content: [player(11), player(12)], page: 0, size: 20, totalElements: 2, totalPages: 1, meta: META }));
      }
      if (url.includes("/tier-history")) return Promise.resolve(json({ content: [], page: 0, size: 10, totalElements: 0, totalPages: 1 }));
      return Promise.resolve(json({}, 404));
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  function wrap(node: React.ReactNode) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
  }

  function urls(): string[] {
    return fetchMock.mock.calls.map((call) => String(call[0]));
  }

  async function open(props: { band?: BandKey | null; onBandChange?: (next: BandKey | null) => void } = {}) {
    wrap(<ChartStatsDetailView viewerId={1} chartId={10} {...props} />);
    return screen.findByTestId("bands-card");
  }

  it("시안 ⑨ 구간 3줄: 구간 이름·범위 / 막대 / 인원·평균·중앙, 표본 부족 줄은 n만", async () => {
    const card = await open();

    expect(within(card).getByText("플레이어 구간별")).toBeInTheDocument();
    expect(card).toHaveTextContent("(레이팅 점수 합계 기준)");
    const low = within(card).getByTestId("band-row-low");
    const mid = within(card).getByTestId("band-row-mid");
    const high = within(card).getByTestId("band-row-high");
    expect(low).toHaveTextContent("저");
    expect(low).toHaveTextContent("~7,000");
    expect(low).toHaveTextContent("n=2 표본 부족");
    expect(mid).toHaveTextContent("중");
    expect(mid).toHaveTextContent("7,000~10,000");
    expect(mid).toHaveTextContent("n=8 · 평균 91.8 · 중앙 92.4");
    expect(high).toHaveTextContent("고");
    expect(high).toHaveTextContent("10,000~");
    expect(high).toHaveTextContent("n=8 · 평균 96.1 · 중앙 96.4");
  });

  it("구간 막대: 최저~최고 구간과 평균 표식이 축 60~100 기준 손계산 좌표에 선다, 표본 부족 줄은 막대가 없다", async () => {
    const card = await open();

    const midBar = within(card).getByTestId("band-bar-mid");
    const fill = midBar.querySelector("i") as HTMLElement;
    expect(fill.style.left).toBe("60%");      // (84 - 60) ÷ 40
    expect(fill.style.width).toBe("30%");     // (96 - 84) ÷ 40
    expect(within(card).getByTestId("band-mean-mid").style.left).toBe("79.5%");   // (91.8 - 60) ÷ 40
    expect(within(card).getByTestId("band-bar-low").querySelector("i")).toBeNull();
    expect(within(card).queryByTestId("band-mean-low")).toBeNull();
  });

  it("시안 안내 문구와 산점도 제목이 그대로 나온다(숫자는 서버·메타에서 읽는다)", async () => {
    const card = await open();

    expect(card).toHaveTextContent("구간별 인원이 3명 미만이면 값을 숨깁니다. 티어(총점)에는 이 곡의 점수가 포함되어 있어, 고구간일수록 이 곡을 잘 친 쪽으로 약하게 기울 수 있습니다.");
    expect(card).toHaveTextContent("플레이어별 (n=18 이상일 때만 표시)");
  });

  it("산점도: 점 18개, 가로 눈금 글자는 구간 경계와 같고 경계선은 33.33% · 66.67%에 선다", async () => {
    const card = await open();

    expect(within(card).getAllByTestId("scatter-dot")).toHaveLength(18);
    expect(within(card).getByTestId("scatter-tick-low")).toHaveTextContent("~7,000");
    expect(within(card).getByTestId("scatter-tick-mid")).toHaveTextContent("7,000~10,000");
    expect(within(card).getByTestId("scatter-tick-high")).toHaveTextContent("10,000~");
    expect(within(card).getAllByTestId("scatter-boundary").map((el) => el.style.left)).toEqual(["33.33%", "66.67%"]);
    expect(within(card).getByText("점수 합계")).toBeInTheDocument();
    // 세로 기준선 80·95
    expect(within(card).getByTestId("scatter-line-95")).toBeInTheDocument();
    expect(within(card).getByTestId("scatter-line-80")).toBeInTheDocument();
    // 점 위치(손계산): 7,000점 = 중의 시작 = 경계선 33.33%, 10,000점 = 고의 시작 = 66.67%, 6,999.99점은 경계 바로 왼쪽
    const dots = within(card).getAllByTestId("scatter-dot");
    expect(dots[2].style.left).toBe("33.33%");      // 7000
    expect(dots[10].style.left).toBe("66.67%");     // 10000
    expect(parseFloat(dots[1].style.left)).toBeLessThanOrEqual(33.33);
    expect(dots[17].style.left).toBe("100%");       // 12,500은 오른쪽 끝
    expect(dots[1].dataset.band).toBe("low");
    expect(dots[2].dataset.band).toBe("mid");
    expect(dots[10].dataset.band).toBe("high");
  });

  it("산점도 점이 없으면(서버가 null) 산점도 블록 제목까지 숨기고 구간 줄은 그대로다", async () => {
    bandsBody = bands({ points: null, players: 12 });
    const card = await open();

    expect(within(card).queryByTestId("scatter")).toBeNull();
    expect(card).not.toHaveTextContent("플레이어별");
    expect(within(card).getByTestId("band-row-mid")).toBeInTheDocument();
  });

  it("플레이어가 없으면 구간 카드를 그리지 않는다", async () => {
    bandsBody = bands({
      players: 0,
      points: null,
      bands: (["low", "mid", "high"] as const).map((band) => ({ band, players: 0, avgRate: null, medianRate: null, minRate: null, maxRate: null })),
    });
    wrap(<ChartStatsDetailView viewerId={1} chartId={10} />);
    await screen.findByRole("region", { name: "집계 요약" });
    await waitFor(() => expect(urls().some((url) => url.includes("/bands"))).toBe(true));

    expect(screen.queryByTestId("bands-card")).toBeNull();
  });

  it("구간 요약을 못 받아도 나머지 화면은 그대로 나온다", async () => {
    bandsStatus = 500;
    wrap(<ChartStatsDetailView viewerId={1} chartId={10} />);

    expect(await screen.findByRole("region", { name: "집계 요약" })).toBeInTheDocument();
    expect(screen.getByText("플레이어 18명")).toBeInTheDocument();
    expect(screen.queryByTestId("bands-card")).toBeNull();
  });

  it("판정 단어(쉬움·어려움·후보)가 화면에 없다", async () => {
    const card = await open();

    expect(card.textContent ?? "").not.toMatch(/쉬움|어려움|후보|역전|적정|경고/);
  });

  it("티어 필터 칩: 전체/저/중/고와 안내 문구", async () => {
    await open();

    const group = screen.getByRole("group", { name: "플레이어 구간" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["전체", "저", "중", "고"]);
    expect(within(group).getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("구간을 고르면 목록과 분포 그림이 그 구간 플레이어로 바뀝니다.")).toBeInTheDocument();
  });

  it("구간 칩을 고르면 목록이 열리고 요청에 band가 실리며 산점도는 그 구간 점만 강조된다, 요약은 다시 부르지 않는다", async () => {
    const card = await open();
    const bandCalls = urls().filter((url) => url.includes("/bands")).length;

    fireEvent.click(screen.getByRole("button", { name: "중" }));

    await waitFor(() => expect(urls().some((url) => url.includes("/players") && url.includes("band=mid"))).toBe(true));
    expect(screen.getByRole("button", { name: "중" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "false");
    // 입구: 서버 요약의 인원(8명)과 구간 이름
    expect(screen.getByText("플레이어 8명")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /플레이어 8명/ })).toHaveTextContent("(중 구간)");
    expect(await screen.findByRole("heading", { name: "공개 유저별 기록 (중 구간)" })).toBeInTheDocument();
    // 강조: 중 구간 점 8개만 on, 나머지 10개는 흐리게
    const dots = within(card).getAllByTestId("scatter-dot");
    expect(dots.filter((dot) => dot.dataset.state === "on")).toHaveLength(8);
    expect(dots.filter((dot) => dot.dataset.state === "off")).toHaveLength(10);
    expect(within(card).getByTestId("band-row-mid")).toHaveAttribute("data-selected", "true");
    // 요약(구간별 평균·SE)은 구간을 골라도 새로 계산하지 않는다: /bands는 다시 부르지 않고 /detail에도 band가 없다
    expect(urls().filter((url) => url.includes("/bands"))).toHaveLength(bandCalls);
    expect(urls().filter((url) => url.includes("/detail") || url.includes("/bands")).every((url) => !url.includes("band="))).toBe(true);
  });

  it("전체 칩을 누르면 band 없이 다시 부르고 점 강조가 풀린다", async () => {
    const card = await open();
    fireEvent.click(screen.getByRole("button", { name: "고" }));
    await waitFor(() => expect(urls().some((url) => url.includes("band=high"))).toBe(true));

    fireEvent.click(screen.getByRole("button", { name: "전체" }));

    await waitFor(() => expect(within(card).getAllByTestId("scatter-dot").every((dot) => dot.dataset.state === "plain")).toBe(true));
  });

  it("히스토그램 구간과 같이 고르면 교집합이다: 요청에 bin과 band가 함께 실린다", async () => {
    await open();
    fireEvent.click(screen.getByTestId("hist-ss"));
    await waitFor(() => expect(urls().some((url) => url.includes("bin=ss"))).toBe(true));

    fireEvent.click(screen.getByRole("button", { name: "저" }));

    await waitFor(() => expect(urls().some((url) => url.includes("/players") && url.includes("bin=ss") && url.includes("band=low"))).toBe(true));
    // 교집합 인원은 따로 계산하지 않으므로 입구에 숫자 없이 조건만 쓴다
    expect(screen.getByRole("button", { name: /플레이어/ })).toHaveTextContent("(SS 95~ · 저 구간)");
  });

  it("주소(band prop)가 저장소다: 처음 값이 칩과 목록 요청에 반영되고 칩을 누르면 위로 알린다", async () => {
    const onBandChange = vi.fn();
    await open({ band: "high", onBandChange });

    expect(screen.getByRole("button", { name: "고" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /플레이어 8명/ })).toHaveTextContent("(고 구간)");
    fireEvent.click(screen.getByRole("button", { name: /플레이어 8명/ }));   // 목록 열기
    await waitFor(() => expect(urls().some((url) => url.includes("/players") && url.includes("band=high"))).toBe(true));

    fireEvent.click(screen.getByRole("button", { name: "저" }));
    expect(onBandChange).toHaveBeenLastCalledWith("low");
    fireEvent.click(screen.getByRole("button", { name: "전체" }));
    expect(onBandChange).toHaveBeenLastCalledWith(null);
  });

  it("? 읽는 법 시트에 플레이어 구간별 항목이 있다", async () => {
    await open();

    fireEvent.click(screen.getByRole("button", { name: "읽는 법 보기" }));

    const sheet = await screen.findByRole("region", { name: "읽는 법" });
    expect(sheet).toHaveTextContent("플레이어 구간별");
    expect(sheet).toHaveTextContent("구간은 레이팅 점수 합계(~7,000 · 7,000~10,000 · 10,000~)로 나눕니다.");
    expect(sheet).toHaveTextContent("티어(총점)에는 이 곡의 점수가 포함되어 있어, 고구간일수록 이 곡을 잘 친 쪽으로 약하게 기울 수 있습니다.");
  });
});
