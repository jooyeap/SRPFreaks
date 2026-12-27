import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChartStatsDetailView } from "@/components/admin/ChartStatsDetailView";
import { ChartStatsCard } from "@/components/song/ChartStatsCard";
import type { ChartStatsDetail, ChartStatsMeta, ChartStatsSummary, StatsPlayerRow } from "@/lib/chart-stats";

const META: ChartStatsMeta = { publicUsers: 12, minPlayers: 3, minFolderCharts: 3, recentDays: 7 };
const CHART = { songDifficultyId: 10, songId: 1, title: "테스트곡", part: "GUITAR", difficulty: "MASTER", level: 9.5, tier: 6.0 } as const;

function summary(over: Partial<ChartStatsSummary> = {}): ChartStatsSummary {
  return {
    chart: CHART,
    players: 6,
    records: 14,
    avgRate: 87.12,
    medianRate: 88.5,
    folderAvgRate: 89.47,
    deviation: -2.35,
    folderSampleCharts: 5,
    meta: META,
    ...over,
  };
}

/** 시안 ③ 곡(n=18): 사분위 91~97, 중앙값 94.5, 평균 93.88, 폴더 평균 89.5, 구간 개수 1·2·5·8·2. */
function detail(over: Partial<ChartStatsDetail> = {}): ChartStatsDetail {
  return {
    chart: { ...CHART, tier: 6.8, level: 9.95 },
    pattern: "복합",
    players: 18,
    records: 60,
    avgRate: 93.88,
    medianRate: 94.5,
    q1Rate: 91,
    q3Rate: 97,
    folderAvgRate: 89.5,
    deviation: 4.4,
    folderSampleCharts: 6,
    compareCharts: 6,
    basis: "all",
    songSe: 1.93,
    folderSe: 2.1,
    deviationSe: 2.85,
    bins: { lt80: 1, s: 2, sp: 5, ss: 8, max: 2 },
    levelPeers: null,
    lowSample: false,
    meta: META,
    ...over,
  };
}

function player(userId: number, over: Partial<StatsPlayerRow> = {}): StatsPlayerRow {
  return {
    userId,
    nickname: `nick${userId}`,
    tier: { key: "gold", displayName: "Gold", minScore: 100, nextDisplayName: null, nextMinScore: null },
    totalScore: 1234.5,
    bestRate: 93.456,
    playCount: 4,
    lastPlayedAt: "2026-11-10T03:00:00Z",
    ...over,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("서열표 분석 · 곡 상세", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let detailBody: ChartStatsDetail;
  let players: StatsPlayerRow[];
  let history: { songDifficultyId: number; changedAt: string }[];

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    detailBody = detail();
    players = [player(11), player(12, { tier: null, bestRate: 100, totalScore: 0 })];
    history = [
      { songDifficultyId: 99, changedAt: "2026-12-20T03:00:00Z" },
      { songDifficultyId: 10, changedAt: "2026-12-14T03:00:00Z" },
      { songDifficultyId: 10, changedAt: "2026-11-01T03:00:00Z" },
    ];
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/detail")) return Promise.resolve(json(detailBody));
      if (url.includes("/players")) {
        return Promise.resolve(json({ content: players, page: 0, size: 20, totalElements: players.length, totalPages: 1, meta: META }));
      }
      if (url.includes("/tier-history")) {
        const content = history.map((row) => ({
          ...row, created: false, part: "GUITAR", difficulty: "MASTER", level: 9.95, beforeTier: 6.7, afterTier: 6.8,
          beforePattern: null, afterPattern: null, beforeRecommend: null, afterRecommend: null,
        }));
        return Promise.resolve(json({ content, page: 0, size: 10, totalElements: content.length, totalPages: 1 }));
      }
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

  async function open() {
    wrap(<ChartStatsDetailView viewerId={1} chartId={10} />);
    return screen.findByRole("region", { name: "집계 요약" });
  }

  it("시안 ③ 헤더: 곡명·파트 난이도 칩·속성 태그·기준 난이도", async () => {
    await open();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("테스트곡");
    expect(screen.getByText("Guitar")).toBeInTheDocument();
    expect(screen.getByText("MAS 9.95")).toBeInTheDocument();
    expect(screen.getByText("복합")).toBeInTheDocument();
    expect(screen.getByText("기준 6.8")).toBeInTheDocument();
  });

  it("시안 ③ 신뢰 줄(n · 비교 채보 · 평균 ±SE)과 평균·중앙값·편차 3칸", async () => {
    const card = await open();

    expect(card).toHaveTextContent("n 18");
    expect(card).toHaveTextContent("비교 채보 6");
    expect(card).toHaveTextContent("평균 ±1.9");
    const kv = card.querySelectorAll("dl")[0];
    expect(kv).toHaveTextContent("평균93.88");
    expect(kv).toHaveTextContent("중앙값94.50");
    expect(kv).toHaveTextContent("편차+4.4");
  });

  it("범위 막대: 축 60~100 기준 손계산 좌표(사분위 91~97, 중앙값 94.5, 평균 93.88, 폴더 평균 89.5)", async () => {
    await open();

    // (값 - 60) / 40 × 100: 91 → 77.5, 97 → 92.5(폭 15), 94.5 → 86.25, 93.88 → 84.7, 89.5 → 73.75
    expect(screen.getByTestId("range-box")).toHaveStyle({ left: "77.5%", width: "15%" });
    expect(screen.getByTestId("range-median")).toHaveStyle({ left: "86.25%" });
    expect(screen.getByTestId("range-mean")).toHaveStyle({ left: "84.7%" });
    expect(screen.getByTestId("range-folder")).toHaveStyle({ left: "73.75%" });
    // 눈금: 80 → 50%, 87.5 → 68.75%, 95 → 87.5%
    expect(screen.getAllByTestId("range-tick").map((tick) => (tick as HTMLElement).style.left)).toEqual(["50%", "68.75%", "87.5%"]);
    expect(screen.getByText("‹60")).toBeInTheDocument();
    expect(screen.getByText("┆", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("폴더 평균 89.5")).toBeInTheDocument();
  });

  it("범위 밖(60 미만) 값은 왼쪽 끝에 붙고 잘림 표시가 붙는다", async () => {
    detailBody = detail({ q1Rate: 55, avgRate: 50, medianRate: 70 });
    await open();

    expect(screen.getByTestId("range-box")).toHaveStyle({ left: "0%" });
    expect(screen.getByTestId("range-box")).toHaveAttribute("data-clipped", "true");
    expect(screen.getByTestId("range-mean")).toHaveStyle({ left: "0%" });
    expect(screen.getByTestId("range-mean")).toHaveAttribute("data-clipped", "left");
    expect(screen.getByTestId("range-median")).toHaveAttribute("data-clipped", "none");
  });

  it("히스토그램: 구간 5개의 개수·라벨·높이(가장 큰 구간 대비)", async () => {
    await open();

    const list = screen.getByRole("list", { name: "달성 단계 구간별 인원" });
    expect(within(list).getAllByRole("button").map((button) => button.textContent)).toEqual(["1", "2", "5", "8", "2"]);
    expect(screen.getByTestId("hist-bar-ss")).toHaveStyle({ height: "100%" });
    expect(screen.getByTestId("hist-bar-sp")).toHaveStyle({ height: "62.5%" });
    expect(screen.getByTestId("hist-bar-lt80")).toHaveStyle({ height: "12.5%" });
    const labels = list.nextElementSibling as HTMLElement;   // 막대 아래 구간 라벨 줄(시안: ~80 / S 80~ / S+ 87.5~ / SS 95~ / MAX 100)
    expect(Array.from(labels.querySelectorAll("li")).map((item) => item.textContent)).toEqual(["~80", "S80~", "S+87.5~", "SS95~", "MAX100"]);
    expect(screen.getByText("구간 폭은 같지 않고 높이는 인원입니다. 구간을 누르면 해당 플레이어만 아래 목록에 표시")).toBeInTheDocument();
  });

  it("구간을 누르면 강조되고 그 구간 플레이어만(bin) 아래 목록에 요청한다. 다시 누르면 해제", async () => {
    await open();
    expect(urls().some((url) => url.includes("/players"))).toBe(false);   // 목록은 입구를 열기 전에는 부르지 않는다

    fireEvent.click(screen.getByTestId("hist-ss"));

    expect(screen.getByTestId("hist-ss")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("hist-bar-ss")).toHaveAttribute("data-selected", "true");
    expect(screen.getByTestId("hist-bar-sp")).toHaveAttribute("data-selected", "false");
    expect(screen.getByText("구간 폭은 같지 않고 높이는 인원입니다. 구간을 누르면 해당 플레이어 8명만 아래 목록에 표시")).toBeInTheDocument();
    expect(screen.getByText("플레이어 8명", { selector: "b" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /플레이어 8명 \(SS 95~ 구간\)/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "공개 유저별 기록 (SS 95~ 구간)" })).toBeInTheDocument();
    await screen.findByRole("list", { name: "공개 유저별 기록" });
    expect(urls().some((url) => url.includes("/charts/10/players") && url.includes("bin=ss"))).toBe(true);

    fireEvent.click(screen.getByTestId("hist-ss"));
    expect(screen.getByTestId("hist-ss")).toHaveAttribute("aria-pressed", "false");
    await waitFor(() => expect(urls().filter((url) => url.includes("/players") && !url.includes("bin=")).length).toBeGreaterThan(0));
  });

  it("비교 기준(전체/같은 속성/같은 파트): 바꾸면 위로 알리고, 주소에서 받은 값으로 다시 묻는다", async () => {
    const onBasisChange = vi.fn();
    const { unmount } = wrap(<ChartStatsDetailView viewerId={1} chartId={10} onBasisChange={onBasisChange} />);
    const select = await screen.findByRole("combobox", { name: "비교 기준" });
    expect(select).toHaveValue("all");
    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual(["전체", "같은 속성", "같은 파트"]);

    fireEvent.change(select, { target: { value: "pattern" } });
    expect(onBasisChange).toHaveBeenCalledWith("pattern");
    unmount();

    detailBody = detail({ basis: "pattern" });
    wrap(<ChartStatsDetailView viewerId={1} chartId={10} basis="pattern" />);
    expect(await screen.findByRole("combobox", { name: "비교 기준" })).toHaveValue("pattern");
    expect(urls().some((url) => url.includes("/charts/10/detail") && url.includes("basis=pattern"))).toBe(true);
    // all이면 basis를 보내지 않는다(서버 기본값)
    expect(urls().some((url) => url.includes("/charts/10/detail") && !url.includes("basis="))).toBe(true);
  });

  it("▸ 자세히를 펼치면 곡 SE·폴더 SE·편차 오차폭을 각각 보여 준다", async () => {
    await open();
    expect(screen.queryByTestId("detail-se")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /자세히/ }));

    const more = screen.getByTestId("detail-se");
    expect(more).toHaveTextContent("곡 SE±1.9");
    expect(more).toHaveTextContent("폴더 SE±2.1");
    expect(more).toHaveTextContent("편차 오차폭±2.9");
  });

  it("입구 카드: 플레이어 N명 · 변경 이력 마지막 날짜(이 채보 줄만) · 서열표에서 수정(곡 상세로)", async () => {
    await open();

    expect(await screen.findByText("변경 이력 · 마지막 12-14")).toBeInTheDocument();   // 다른 채보(99)의 12-20이 아니라 이 채보의 12-14
    expect(screen.getByText("플레이어 18명", { selector: "b" })).toBeInTheDocument();
    const edit = screen.getByRole("link", { name: /서열표에서 수정/ });
    expect(edit).toHaveAttribute("href", "/songs/1?chart=10");
    expect(document.body.textContent).not.toMatch(/@|ROOT|ADMIN|google/i);   // 바꾼 사람·이메일·역할은 없다
  });

  it("? 버튼: 읽는 법 시트가 곡 상세에서도 열리고 사분위 항목이 맨 위에 온다", async () => {
    await open();

    fireEvent.click(screen.getByRole("button", { name: "읽는 법 보기" }));

    const sheet = screen.getByRole("region", { name: "읽는 법" });
    const terms = within(sheet).getAllByRole("term");
    expect(terms[0]).toHaveTextContent("사분위 박스");
    expect(terms[1]).toHaveTextContent("편차");
    expect(sheet).toHaveTextContent("가운데 절반의 플레이어가 걸친 범위입니다(25%~75%).");
    fireEvent.click(within(sheet).getByRole("button", { name: "읽는 법 닫기" }));
    expect(screen.queryByRole("region", { name: "읽는 법" })).toBeNull();
  });

  it("시안 ⑥ 소표본(n=3): 숫자는 그대로, 박스 없이 평균·중앙값 표식만, 막대 대신 구간 개수 한 줄", async () => {
    detailBody = detail({
      players: 3, records: 4, avgRate: 78.4, medianRate: 79.1, q1Rate: null, q3Rate: null, deviation: -7, songSe: 5.8, compareCharts: 5,
      bins: { lt80: 2, s: 1, sp: 0, ss: 0, max: 0 }, lowSample: true,
    });
    const card = await open();

    expect(card).toHaveTextContent("n 3");
    expect(card).toHaveTextContent("비교 채보 5");
    expect(card).toHaveTextContent("평균 ±5.8");
    expect(card.querySelectorAll("dl")[0]).toHaveTextContent("평균78.40");
    expect(card.querySelectorAll("dl")[0]).toHaveTextContent("편차−7.0");
    expect(screen.getByTestId("range-bar")).toHaveAttribute("data-low", "true");
    expect(screen.queryByTestId("range-box")).toBeNull();
    expect(screen.getByTestId("range-mean")).toBeInTheDocument();
    expect(screen.getByTestId("range-median")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "달성 단계 구간별 인원" })).toBeNull();
    expect(screen.getByTestId("small-bins")).toHaveTextContent("표본이 적어 구간 개수만 표시합니다.");
    expect(screen.getByTestId("small-bins")).toHaveTextContent("~80: 2 · S: 1 · S+: 0 · SS: 0 · MAX: 0");
  });

  it("플레이어 2명이면 숫자·구간이 모두 표본 부족이다", async () => {
    detailBody = detail({
      players: 2, avgRate: null, medianRate: null, q1Rate: null, q3Rate: null, deviation: null, songSe: null, bins: null, lowSample: true,
    });
    const card = await open();

    expect(card).toHaveTextContent("n 2");
    expect(card.textContent?.match(/표본 부족/g)).toHaveLength(3);   // 평균·중앙값 칸 + 구간(편차 칸은 `–`)
    expect(screen.queryByTestId("range-bar")).toBeNull();
    expect(screen.queryByRole("list", { name: "달성 단계 구간별 인원" })).toBeNull();
  });

  it("시안 ④ 미정 곡: 편차 칸이 없고 기록 칸, 같은 레벨 확정 채보 최소·중앙·최대와 사실 문구, 서열표에서 정하기", async () => {
    detailBody = detail({
      chart: { ...CHART, tier: null, level: 9.1 }, pattern: null, players: 14, records: 88, avgRate: 86.3, medianRate: 87, q1Rate: 84, q3Rate: 90,
      folderAvgRate: null, deviation: null, compareCharts: 0, folderSe: null, deviationSe: null, songSe: 2.2,
      bins: { lt80: 1, s: 2, sp: 6, ss: 4, max: 1 }, levelPeers: { count: 12, min: 6.2, median: 6.5, max: 6.9 },
    });
    const card = await open();

    expect(screen.getByText("미정")).toBeInTheDocument();
    expect(card).toHaveTextContent("n 14");
    expect(card).toHaveTextContent("평균 ±2.2");
    expect(card).not.toHaveTextContent("비교 채보");
    const kv = card.querySelectorAll("dl")[0];
    expect(kv).toHaveTextContent("평균86.30");
    expect(kv).toHaveTextContent("기록88건");
    expect(kv).not.toHaveTextContent("편차");
    expect(screen.queryByTestId("range-bar")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "비교 기준" })).toBeNull();
    expect(screen.getByRole("list", { name: "달성 단계 구간별 인원" })).toBeInTheDocument();

    const peers = screen.getByRole("region", { name: "같은 레벨의 서열표 확정 채보" });
    expect(peers).toHaveTextContent("같은 레벨(9.10)의 서열표 확정 채보 · 12개");
    expect(peers).toHaveTextContent("최소6.2");
    expect(peers).toHaveTextContent("중앙6.5");
    expect(peers).toHaveTextContent("최대6.9");
    expect(peers).toHaveTextContent("사실 정보입니다. 이 곡의 레이팅 상수 난이도를 추천하지 않습니다.");
    expect(screen.getByRole("link", { name: /서열표에서 정하기/ })).toHaveAttribute("href", "/songs/1?chart=10");
  });

  it("미정 곡의 같은 레벨 확정 채보가 모자라면(null) 표시하지 않는다는 안내만", async () => {
    detailBody = detail({ chart: { ...CHART, tier: null, level: 9.1 }, pattern: null, folderAvgRate: null, deviation: null, levelPeers: null });
    await open();

    expect(screen.getByRole("region", { name: "같은 레벨의 서열표 확정 채보" })).toHaveTextContent("3개 미만이라 표시하지 않습니다");
  });

  it("판정·추천 말이 없다", async () => {
    detailBody = detail({ chart: { ...CHART, tier: null }, levelPeers: { count: 3, min: 6.2, median: 6.5, max: 6.9 } });
    const card = await open();

    expect(document.body.textContent).not.toMatch(/(후보|역전|적정|경고|쉬운|쉬움|어려운|어려움|너무)/);
    expect(card.textContent).not.toMatch(/추천/);
  });

  it("공개 유저 목록: 입구를 열면 닉네임(기존 공개 상세로 가는 링크)·티어·최고 달성률·총점·횟수·마지막 플레이", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /플레이어 18명/ }));

    const list = await screen.findByRole("list", { name: "공개 유저별 기록" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByRole("link", { name: "nick11 상세 보기" })).toHaveAttribute("href", "/players/11");
    expect(rows[0]).toHaveTextContent("Gold");
    expect(rows[0]).toHaveTextContent("93.46%");
    expect(rows[0]).toHaveTextContent("1234.50");
    expect(rows[0]).toHaveTextContent("4건");
    expect(rows[0]).toHaveTextContent("2026-11-10");
    expect(rows[1]).toHaveTextContent("MAX");
    // `마지막 플레이`는 플레이한 날(played_at)이라 분포의 `마지막 기록 저장일`과 기준이 다르다. 라벨에 기준을 밝힌다 (D98)
    expect(rows[0]).toHaveTextContent("마지막 플레이(플레이한 날)");
    expect(document.body.textContent).not.toMatch(/@|ROOT|ADMIN|google/i);
  });

  it("정렬 칩(달성률/총점/횟수)을 누르면 그 정렬로 다시 묻는다", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /플레이어 18명/ }));
    await screen.findByRole("list", { name: "공개 유저별 기록" });
    expect(urls().some((u) => u.includes("/charts/10/players") && u.includes("sort=rate"))).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "총점 순" }));
    await waitFor(() => expect(urls().some((u) => u.includes("sort=score"))).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "횟수 순" }));
    await waitFor(() => expect(urls().some((u) => u.includes("sort=plays"))).toBe(true));
  });

  it("공개 유저가 없으면 안내가 보인다", async () => {
    players = [];
    await open();
    fireEvent.click(screen.getByRole("button", { name: /플레이어 18명/ }));

    expect(await screen.findByText("이 곡을 기록한 공개 유저가 없습니다.")).toBeInTheDocument();
  });

  it("없는 채보(404)면 안내와 다시 시도가 보인다", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json({ code: "NOT_FOUND", message: "찾을 수 없습니다." }, 404)));
    wrap(<ChartStatsDetailView viewerId={1} chartId={10} />);

    expect((await screen.findAllByRole("button", { name: "다시 시도" })).length).toBeGreaterThan(0);
  });
});

describe("플레이어 통계 카드 (곡 상세, ROOT·ADMIN)", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let body: ChartStatsSummary;

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    body = summary();
    fetchMock.mockImplementation(() => Promise.resolve(json(body)));
  });
  afterEach(() => vi.unstubAllGlobals());

  function renderCard() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <ChartStatsCard chartId={10} viewerId={1} />
      </QueryClientProvider>,
    );
  }

  it("인원·평균·폴더 대비(편차)와 유저별 상세 링크를 보여 준다", async () => {
    renderCard();

    const card = await screen.findByRole("region", { name: "플레이어 통계" });
    expect(card).toHaveTextContent("6명");
    expect(card).toHaveTextContent("87.12%");
    expect(card).toHaveTextContent("−2.35%p");
    expect(within(card).getByRole("link", { name: "유저별 상세 보기" })).toHaveAttribute("href", "/admin/chart-stats/10");
  });

  it("플레이어 3명 미만이면 표본 부족", async () => {
    body = summary({ players: 2, avgRate: null, medianRate: null, deviation: null });
    renderCard();

    const card = await screen.findByRole("region", { name: "플레이어 통계" });
    expect(card).toHaveTextContent("2명");
    expect(card.textContent?.match(/표본 부족/g)).toHaveLength(2);
  });

  it("폴더 비교가 부족하면 편차 줄에 폴더 표본 부족", async () => {
    body = summary({ folderAvgRate: null, deviation: null, folderSampleCharts: 0 });
    renderCard();

    expect(await screen.findByRole("region", { name: "플레이어 통계" })).toHaveTextContent("폴더 표본 부족");
  });

  it("불러오는 동안에는 아무것도 그리지 않고, 실패하면 안내와 다시 시도만 보인다", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json({ code: "INTERNAL_ERROR", message: "x" }, 500)));
    renderCard();

    expect(screen.queryByRole("region", { name: "플레이어 통계" })).toBeNull();
    expect(await screen.findByRole("button", { name: "다시 시도" })).toBeInTheDocument();
  });

  it("판정 말이 없다", async () => {
    renderCard();
    const card = await screen.findByRole("region", { name: "플레이어 통계" });

    expect(card.textContent).not.toMatch(/(후보|역전|적정|경고|쉬운|쉬움|어려운|어려움|너무)/);
  });
});
