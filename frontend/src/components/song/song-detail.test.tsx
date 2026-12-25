import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/AuthProvider";
import { SongDetailView } from "@/components/song/SongDetailView";
import type {
  DifficultyTableResponse,
  SongDetailResponse,
  TableEntryResponse,
  TierGroupResponse,
} from "@/lib/api-types";
import { clearAccessToken } from "@/lib/auth-token";
import { rememberDetailNav, resetDetailNavForTest } from "@/lib/detail-nav";
import { resetDetailNavHintForTest } from "@/lib/detail-nav-hint";
import { EMPTY_FILTERS } from "@/lib/difficulty-table";
import type { PeerStatsResponse } from "@/lib/peer-stats";
import type { SongDetailOrigin } from "@/lib/songs";

const back = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ back, push: vi.fn(), replace }) }));
// 링크가 기록을 쌓는지(push) 바꿔치는지(replace) 확인할 수 있게, 진짜 Link 대신 replace 여부를 표시하는 a 태그를 쓴다
vi.mock("next/link", () => ({
  default: ({ href, replace, children, ...rest }: { href: string; replace?: boolean; children: React.ReactNode }) => (
    <a href={href} data-replace={replace ? "true" : "false"} {...rest}>
      {children}
    </a>
  ),
}));

const table: DifficultyTableResponse = {
  id: 3,
  name: "SRN+ 서열표",
  instrumentPart: "GUITAR",
  noteOption: "SUPER_RANDOM_PLUS",
  status: "ACTIVE",
  revision: 1,
};

const song: SongDetailResponse = {
  id: 1,
  title: "테스트곡",
  artist: "아티스트",
  addedVersion: "V5",
  titleFolder: null,
  bpmMin: 120,
  bpmMax: 180,
  source: null,
  titles: [],
  difficulties: [
    { id: 10, songId: 1, instrumentPart: "GUITAR", difficultyType: "MASTER", level: 9.8, noteCount: 1234 },
    { id: 11, songId: 1, instrumentPart: "GUITAR", difficultyType: "EXTREME", level: 7.2, noteCount: null },
    { id: 12, songId: 1, instrumentPart: "BASS", difficultyType: "MASTER", level: 8.5, noteCount: 900 },
  ],
};

function entry(over: Partial<TableEntryResponse> & { songDifficultyId: number }): TableEntryResponse {
  return {
    entryId: over.songDifficultyId,
    songId: 1,
    title: "테스트곡",
    addedVersion: "V5",
    part: "GUITAR",
    difficulty: "MASTER",
    level: 9.8,
    tierUncertain: false,
    recommend: "상",
    recommendUncertain: false,
    pattern: "복합",
    patternUncertain: false,
    ratingEnabled: true,
    mine: null,
    ...over,
  };
}

const prevEntry = entry({ songDifficultyId: 90, songId: 9, title: "앞곡", level: 9.9, mine: { rate: 91, fullCombo: false, stage: "S" } });
const mainEntry = entry({ songDifficultyId: 10, mine: { rate: 100, fullCombo: true, stage: "EXC" } });
const nextEntry = entry({ songDifficultyId: 91, songId: 8, title: "뒷곡", level: 9.5, mine: null });
const groups: TierGroupResponse[] = [
  {
    tier: 5.8,
    total: 3,
    recorded: 2,
    exc: 1,
    fc: 0,
    ss: 0,
    sPlus: 0,
    s: 1,
    belowS: 0,
    averageRecorded: 95.5,
    averageWithZero: 63.67,
    entries: [prevEntry, mainEntry, nextEntry],
  },
  {
    tier: 5.1,
    total: 2,
    recorded: 0,
    exc: 0,
    fc: 0,
    ss: 0,
    sPlus: 0,
    s: 0,
    belowS: 0,
    averageRecorded: null,
    averageWithZero: 0,
    entries: [
      entry({ songDifficultyId: 11, difficulty: "EXTREME", level: 7.2, recommend: "하", pattern: "단일" }),
      entry({ songDifficultyId: 12, part: "BASS", level: 8.5, recommend: null, pattern: null }),
    ],
  },
];

const AUTH = {
  accessToken: "t",
  tokenType: "Bearer",
  expiresIn: 900,
  user: { id: 1, email: "a@example.com", nickname: null, role: "USER", createdAt: "2026-10-01T00:00:00Z" },
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("SongDetailView", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let tables: DifficultyTableResponse[];
  let songResponse: () => Response;
  // 같은 티어 유저 기록(D53): 기본은 기준 인원에 못 미쳐 채보가 비어 있다(값 대신 기준 미달 안내 한 줄)
  let peerStats: PeerStatsResponse;
  // 서열표 분석(D77) 채보 요약(공개 유저 6명, 평균 87.12%, 폴더 평균 89.47% → 편차 -2.35)
  const chartStatsSummary = {
    chart: { songDifficultyId: 10, songId: 1, title: "테스트곡", part: "GUITAR", difficulty: "MASTER", level: 9.8, tier: 5.8 },
    players: 6,
    records: 14,
    avgRate: 87.12,
    medianRate: 88,
    folderAvgRate: 89.47,
    deviation: -2.35,
    folderSampleCharts: 5,
    meta: { publicUsers: 12, minPlayers: 3, minFolderCharts: 3, recentDays: 7 },
  };

  beforeEach(() => {
    clearAccessToken();
    back.mockReset();
    replace.mockReset();
    resetDetailNavForTest();
    resetDetailNavHintForTest();
    window.scrollTo = vi.fn();
    fetchMock.mockReset();
    tables = [table];
    songResponse = () => json(song);
    peerStats = { tierName: "SS 3", bandMinScore: 5000, bandNextMinScore: 5500, bandUsers: 4, minBandUsers: 5, minChartUsers: 5, charts: [] };
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) return Promise.resolve(json(AUTH));
      if (url.includes("/difficulty-tables/") && url.includes("/entries")) {
        return Promise.resolve(json({ content: groups, page: 0, size: 20, totalElements: 2, totalPages: 1 }));
      }
      if (url.endsWith("/difficulty-tables")) return Promise.resolve(json(tables));
      if (url.includes("/tier-history")) return Promise.resolve(json({ content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 }));
      if (url.includes("/peer-stats")) return Promise.resolve(json(peerStats));
      // 서열표 분석(D77) 채보 요약: ROOT·ADMIN(canEditTable)의 곡 상세에서만 부른다
      if (url.includes("/admin/chart-stats/")) return Promise.resolve(json(chartStatsSummary));
      // 내 리스트(D76): 기본은 리스트가 하나도 없는 사용자
      if (url.includes("/me/lists")) return Promise.resolve(json({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 0 }));
      if (url.includes("/songs/")) return Promise.resolve(songResponse());
      if (url.includes("/records?")) {
        return Promise.resolve(
          json({
            content: [{ id: 5, songDifficultyId: 10, achievementRate: 100, fullCombo: true, stage: "EXC", playedAt: "2026-10-04T15:00:00Z" }],
            page: 0,
            size: 1,
            totalElements: 1,
            totalPages: 1,
          }),
        );
      }
      return Promise.resolve(json({}, 404));
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  function renderView(origin: SongDetailOrigin, chartId: number | null, wrapAuth = false, canEditTable = false) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = <SongDetailView songId={1} chartId={chartId} origin={origin} userId={1} canEditTable={canEditTable} />;
    return render(<QueryClientProvider client={client}>{wrapAuth ? <AuthProvider>{view}</AuthProvider> : view}</QueryClientProvider>);
  }

  /** `내 기록` 아래 탭을 연다. 마지막 탭은 서열표에서 오면 `서열표`, 곡 목록에서 오면 `정보`다 */
  async function openTab(name: "비교" | "레이팅" | "다른 곡" | "서열표" | "정보") {
    fireEvent.click(await screen.findByRole("tab", { name }));
  }
  /** 서열표를 다 받아 요약 줄이 나올 때까지 기다린다 */
  async function waitForTable() {
    await waitFor(() => expect(document.querySelector('dl[aria-label="서열표 요약"]')).not.toBeNull());
  }

  it("미정 묶음의 채보는 곡 상세에서 보이되 `묶음 전체 보기` 링크는 없다 (서열표 화면에서 뺀 묶음이라)", async () => {
    const undecided: TierGroupResponse = { ...groups[1], tier: null, entries: [mainEntry] };
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) return Promise.resolve(json(AUTH));
      if (url.includes("/difficulty-tables/") && url.includes("/entries")) {
        return Promise.resolve(json({ content: [undecided], page: 0, size: 20, totalElements: 1, totalPages: 1 }));
      }
      if (url.includes("/difficulty-tables")) return Promise.resolve(json(tables));
      if (url.includes("/tier-history")) return Promise.resolve(json({ content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 }));
      // 곡별 순위(D74)는 이 테스트의 관심사가 아니다. 곡 응답을 순위 응답으로 읽지 않게 따로 돌려준다
      if (url.includes("/ranking")) return Promise.resolve(json({}, 404));
      return Promise.resolve(songResponse());
    });
    renderView("table", 10);
    await openTab("다른 곡");
    const neighbors = await screen.findByRole("region", { name: "같은 난이도의 곡" });
    expect(within(neighbors).queryByRole("link", { name: "묶음 전체 보기" })).not.toBeInTheDocument();
  });

  it("목록 맥락이 없으면(주소로 직접 들어오거나 새로고침) 이전/다음 바가 없다", async () => {
    renderView("table", 10);
    await waitForTable();
    expect(screen.queryByRole("navigation", { name: "이전·다음 곡" })).not.toBeInTheDocument();
  });

  it("다른 채보의 맥락이 남아 있어도 지금 채보와 다르면 바가 없다 (다른 길로 들어온 경우)", async () => {
    rememberDetailNav({ source: "table", sort: "level", filters: EMPTY_FILTERS, current: 91 });
    renderView("table", 10);
    await waitForTable();
    expect(screen.queryByRole("navigation", { name: "이전·다음 곡" })).not.toBeInTheDocument();
  });

  it("서열표 폴더에서 들어왔으면 아래 바에 위치와 이전/다음이 보이고, 누르면 replace로 이동한다", async () => {
    rememberDetailNav({ source: "table", sort: "level", filters: EMPTY_FILTERS, current: 10 });
    renderView("table", 10);
    const nav = await screen.findByRole("navigation", { name: "이전·다음 곡" });
    expect(nav).toHaveTextContent("2/3");
    expect(nav).toHaveTextContent("서열표 5.8");
    fireEvent.click(within(nav).getByRole("button", { name: "다음" }));
    expect(replace).toHaveBeenCalledWith("/songs/8?from=table&chart=91");
  });

  it("이전/다음 곡으로 옮겨도 보던 탭을 이어 간다", async () => {
    rememberDetailNav({ source: "table", sort: "level", filters: EMPTY_FILTERS, current: 10 });
    renderView("table", 10);
    const nav = await screen.findByRole("navigation", { name: "이전·다음 곡" });
    await openTab("서열표");
    fireEvent.click(within(nav).getByRole("button", { name: "다음" }));
    expect(replace).toHaveBeenCalledWith("/songs/8?from=table&chart=91&tab=info");
  });

  it("묶음의 끝에서 다음이 없으면 막힌 칸이고, 이전은 그대로 이동한다", async () => {
    rememberDetailNav({ source: "table", sort: "level", filters: EMPTY_FILTERS, current: 91 });
    renderView("table", 91);
    const nav = await screen.findByRole("navigation", { name: "이전·다음 곡" });
    expect(within(nav).queryByRole("button", { name: "다음" })).not.toBeInTheDocument();
    fireEvent.click(within(nav).getByRole("button", { name: "이전" }));
    expect(replace).toHaveBeenCalledWith("/songs/1?from=table&chart=10");
  });

  it("리스트에 추가는 재킷+정보 블록 아래 한 줄에 있고(남는 폭 전체) 내 기록 카드 안에는 없다 (2026-11-14)", async () => {
    renderView("table", 10, true); // 리스트에 추가는 로그인 상태(AuthProvider)에서만 그려진다
    const title = await screen.findByRole("heading", { name: "테스트곡" });
    const header = title.closest("section") as HTMLElement;
    const button = await screen.findByRole("button", { name: "테스트곡 리스트에 추가" });
    expect(button).toHaveTextContent("리스트에 추가");
    // 정보 칸(section) 안이 아니라 그 아래 줄에 있고, 권한이 없으면 관리 버튼 없이 줄 전체 폭(flex-1)을 쓴다
    expect(header.contains(button)).toBe(false);
    expect(header.nextElementSibling).toContainElement(button);
    expect(button).toHaveClass("flex-1", "h-11");
    expect(screen.queryByRole("button", { name: "관리" })).toBeNull();
    const mine = await screen.findByRole("region", { name: "내 기록" });
    expect(within(mine).queryByRole("button", { name: /리스트/ })).not.toBeInTheDocument();
  });

  it("ROOT·ADMIN이면 같은 줄 오른쪽에 작은 관리 버튼(88px)이 함께 있다 (2026-11-14)", async () => {
    renderView("table", 10, true, true);
    const title = await screen.findByRole("heading", { name: "테스트곡" });
    const header = title.closest("section") as HTMLElement;
    const add = await screen.findByRole("button", { name: "테스트곡 리스트에 추가" });
    const manage = await screen.findByRole("button", { name: "관리" });
    const row = header.nextElementSibling as HTMLElement;
    expect(row).toContainElement(add);
    expect(row).toContainElement(manage);
    expect(manage).toHaveClass("w-[88px]", "shrink-0");
    // 담기 버튼이 먼저, 관리 버튼이 오른쪽
    expect(add.compareDocumentPosition(manage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("서열표에서: 속성 칩, 내 기록, 탭 네 개, 난이도 진행도, 같은 난이도의 곡, 다른 채보를 보여 준다", async () => {
    renderView("table", 10);
    expect(await screen.findByRole("heading", { name: "테스트곡" })).toBeInTheDocument();
    expect(await screen.findByText("속성 복합")).toBeInTheDocument();
    expect(screen.getByText(/SRN\+ 서열표 ·/)).toHaveTextContent("5.8");
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["비교", "레이팅", "다른 곡", "서열표"]);

    await openTab("서열표");
    const info = await screen.findByRole("region", { name: "5.8 진행도" });
    expect(info).toHaveTextContent("기록2 / 3곡");
    expect(info).toHaveTextContent("내 평균95.50%");
    expect(info).toHaveTextContent("이 곡2곡 중 1번째");
    const folders = within(screen.getByRole("region", { name: "폴더별 진행" })).getAllByRole("link");
    expect(folders.map((a) => a.getAttribute("href"))).toEqual(["/table/folder/5.8", "/table/folder/5.1"]);
    expect(await screen.findByRole("region", { name: "서열표 변경 이력" })).toBeInTheDocument();

    const mine = screen.getByRole("region", { name: "내 기록" });
    expect(within(mine).getByText("MAX")).toBeInTheDocument();
    expect(within(mine).getByLabelText("달성 단계 EXC")).toBeInTheDocument();
    expect(within(mine).getByText("2026-10-05")).toBeInTheDocument(); // UTC 15:00 = 서울 다음 날 00:00
    expect(within(mine).getByText("SRN+")).toBeInTheDocument();
    expect(within(mine).getByText("서열표는 SRN+, Premium Free, S 랭 기준입니다.")).toBeInTheDocument();

    await openTab("다른 곡");
    const neighbors = screen.getByRole("region", { name: "같은 난이도의 곡" });
    expect(within(neighbors).getByRole("link", { name: /앞곡/ })).toHaveAttribute("href", "/songs/9?from=table&chart=90");
    expect(within(neighbors).getByRole("link", { name: /뒷곡/ })).toHaveAttribute("href", "/songs/8?from=table&chart=91");
    // 기록이 없는 곡은 `[– | –]` 알약(랭크·달성률 칸 모두 비움)
    expect(within(neighbors).getByRole("link", { name: /뒷곡/ })).toHaveTextContent("––");
    // 묶음 전체 목록: 지금 보는 곡은 강조(aria-current)와 글자("보는 중")로 표시하고, 묶음 페이지로 가는 링크가 있다
    const current = within(neighbors).getAllByRole("listitem").filter((li) => li.getAttribute("aria-current") === "true");
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent("보는 중");
    expect(within(neighbors).getAllByRole("listitem")).toHaveLength(3);
    expect(within(neighbors).getByRole("link", { name: "묶음 전체 보기" })).toHaveAttribute("href", "/table/folder/5.8");

    const others = screen.getByRole("region", { name: "이 곡의 다른 채보" });
    expect(others).toHaveTextContent("2개");
    expect(within(others).getAllByRole("link").map((a) => a.textContent)).toEqual(["GuitarEXT 7.20기록 없음", "BassMAS 8.50기록 없음"]);
    // 칩은 칸이 붙어 있으므로 읽는 이름은 띄어 적는다
    expect(within(others).getByRole("link", { name: "Guitar EXT 7.20, 기록 없음" })).toBeInTheDocument();
    expect(within(others).queryByRole("button")).toBeNull(); // 4개 이하면 펼치기가 없다
  });

  it("모인 바가 있어도 제목(h1)과 뒤로가기 버튼은 하나씩이다 (2026-12-25)", async () => {
    renderView("table", 10);
    await screen.findByRole("heading", { level: 1, name: "테스트곡" });
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "뒤로" })).toHaveLength(1);
    const bar = screen.getByTestId("song-compact-bar");
    expect(bar).toHaveAttribute("aria-hidden", "true");
    expect(bar).toHaveTextContent("테스트곡Guitar · MAS 9.80");
    expect(bar.querySelectorAll("button, a")).toHaveLength(0);
  });

  it("서열표에서: EXC 기록의 달성률 숫자는 그라데이션 글자로 나온다", async () => {
    renderView("table", 10);
    const mine = await screen.findByRole("region", { name: "내 기록" });
    await waitFor(() => expect(within(mine).getByText("MAX")).toHaveClass("stage-grad-text"));
  });

  it("곡 목록에서: 버전 카드와 레벨 정보 표를 보여 주고 BPM·노트 수·속성은 보여 주지 않는다", async () => {
    renderView("songs", 10);
    await openTab("정보");
    const cards = await screen.findByRole("list", { name: "곡 정보 요약" });
    expect(within(cards).getByText("V5")).toBeInTheDocument();
    expect(within(cards).getByRole("listitem")).toHaveClass("flex", "justify-between"); // 이름과 값이 한 줄
    // 정보 카드에는 BPM과 노트 수가 없다. BPM은 곡 정보 머리의 한 줄로만 보인다(D103)
    expect(within(cards).queryByText("BPM")).toBeNull();
    expect(within(cards).queryByText("노트 수")).toBeNull();
    expect(screen.getByTestId("song-bpm")).toHaveTextContent("BPM 120~180");
    expect(screen.queryByText("1,234")).toBeNull();

    const table = screen.getByRole("region", { name: "레벨 정보" });
    const rows = await within(table).findAllByRole("link");
    expect(rows).toHaveLength(3);
    // Guitar EXT 7.20 -> Guitar MAS 9.80 -> Bass MAS 8.50 순서, 기준 난이도와 추천이 서열표에서 채워진다
    expect(rows[0]).toHaveTextContent("Guitar");
    await waitFor(() => expect(rows[0]).toHaveTextContent("5.1"));
    expect(rows[1]).toHaveTextContent("5.8");
    expect(rows[1]).toHaveAttribute("aria-current", "true");
    expect(rows[1]).toHaveAttribute("href", "/songs/1?from=songs&chart=10");
    expect(rows[2]).toHaveTextContent("–");

    expect(screen.queryByText(/속성/)).toBeNull();
    expect(screen.queryByRole("tab", { name: "서열표" })).toBeNull();
    expect(screen.queryByRole("region", { name: /진행도/ })).toBeNull();

    // 다른 곡 탭의 링크는 곡 목록 구성(from=songs)을 이어 간다
    await openTab("다른 곡");
    const neighbors = await screen.findByRole("region", { name: "같은 난이도의 곡" });
    expect(within(neighbors).getByRole("link", { name: /앞곡/ })).toHaveAttribute("href", "/songs/9?from=songs&chart=90");
    const others = screen.getByRole("region", { name: "이 곡의 다른 채보" });
    expect(within(others).getAllByRole("link")[0]).toHaveAttribute("href", "/songs/1?from=songs&chart=11");
  });

  it("chart 값이 이 곡의 채보가 아니면 레벨이 가장 높은 채보를 고른다", async () => {
    renderView("songs", 99999);
    await openTab("정보");
    const table = await screen.findByRole("region", { name: "레벨 정보" });
    await waitFor(() => expect(within(table).getAllByRole("link")[1]).toHaveAttribute("aria-current", "true"));
  });

  /** 관리 창을 연다. 수정·삭제 항목은 모두 이 창 안에 있다 */
  async function openManage() {
    fireEvent.click(await screen.findByRole("button", { name: "관리" }));
    return await screen.findByRole("dialog", { name: "곡 관리" });
  }

  it("레이팅 반영이 꺼진 채보는 요약 줄 아래에 이유를 알려 주고, 켜진 채보에는 보이지 않는다", async () => {
    const view = renderView("table", 10);
    await waitForTable();
    expect(screen.queryByText(/레이팅 반영이 꺼져 있어/)).toBeNull();
    view.unmount();

    mainEntry.ratingEnabled = false;
    try {
      renderView("table", 10);
      expect(await screen.findByText(/레이팅 반영이 꺼져 있어/)).toBeInTheDocument();
    } finally {
      mainEntry.ratingEnabled = true;
    }
  });

  it("일반 사용자에게는 관리 버튼이 없다", async () => {
    renderView("table", 10);
    await waitForTable();
    expect(screen.queryByRole("button", { name: "관리" })).toBeNull();
    expect(screen.queryByRole("button", { name: "서열표 값 수정" })).toBeNull();
    expect(screen.queryByRole("button", { name: "서열표에 추가" })).toBeNull();
  });

  it("ROOT·ADMIN은 관리 버튼 하나만 보이고, 수정·삭제 항목은 관리 창 안에 모여 있다", async () => {
    renderView("table", 10, false, true);
    await waitForTable();
    // 화면에는 줄줄이 늘어놓지 않는다
    expect(screen.queryByRole("button", { name: "곡 정보 수정" })).toBeNull();
    expect(screen.queryByRole("button", { name: "곡 삭제" })).toBeNull();

    const dialog = await openManage();
    for (const name of ["서열표 값 수정", "곡 정보 수정", "채보 추가", "채보 수정", "채보 삭제", "곡 삭제"]) {
      expect(within(dialog).getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it("관리 창에서 항목을 누르면 관리 창은 닫히고 그 수정 창이 열린다", async () => {
    renderView("songs", 10, false, true);
    const dialog = await openManage();
    fireEvent.click(within(dialog).getByRole("button", { name: "곡 정보 수정" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "곡 관리" })).toBeNull());
    expect(await screen.findByRole("dialog", { name: "곡 정보 수정" })).toBeInTheDocument();
  });

  it("관리 창의 채보 추가를 누르면 관리 창은 닫히고 이 곡에 없는 조합만 고르는 창이 열린다", async () => {
    renderView("songs", 10, false, true);
    const dialog = await openManage();
    fireEvent.click(within(dialog).getByRole("button", { name: "채보 추가" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "곡 관리" })).toBeNull());
    const add = await screen.findByRole("dialog", { name: "채보 추가" });
    // 이 곡에는 Guitar MAS·EXT, Bass MAS가 있어서 8가지 중 5가지가 남는다
    expect(within(add).getByLabelText("파트·난이도").querySelectorAll("option")).toHaveLength(5);
  });

  it("삭제는 관리 창 안에서 확인 문구를 먼저 보여 준다", async () => {
    renderView("songs", 10, false, true);
    const dialog = await openManage();
    fireEvent.click(within(dialog).getByRole("button", { name: "곡 삭제" }));
    expect(within(dialog).getByRole("group", { name: "삭제 확인" })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url, init]) => init?.method === "DELETE" && String(url).includes("/songs/"))).toBe(false);
  });

  it("ROOT·ADMIN(canEditTable)이면 서열표 값 수정 창이 열리고 지금 값이 채워져 있다", async () => {
    renderView("table", 10, false, true);
    const manage = await openManage();
    fireEvent.click(within(manage).getByRole("button", { name: "서열표 값 수정" }));

    expect(screen.getByLabelText("레이팅 상수 난이도")).toHaveValue("5.8");
    expect(screen.getByLabelText("추천도")).toHaveValue("상");
    expect(screen.getByLabelText("속성")).toHaveValue("복합");
  });

  it("ROOT·ADMIN(canEditTable)의 곡 상세에는 플레이어 통계 카드(인원·평균·편차)가 보인다 (D77)", async () => {
    renderView("table", 10, false, true);

    const card = await screen.findByRole("region", { name: "플레이어 통계" });
    expect(card).toHaveTextContent("6명");
    expect(card).toHaveTextContent("87.12%");
    expect(card).toHaveTextContent("−2.35%p");
    expect(within(card).getByRole("link", { name: "유저별 상세 보기" })).toHaveAttribute("href", "/admin/chart-stats/10");
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/admin/chart-stats/charts/10/summary"))).toBe(true);
  });

  it("일반 사용자·비로그인(canEditTable 아님)에게는 플레이어 통계 카드가 없고 그 API도 부르지 않는다 (D77)", async () => {
    renderView("table", 10, false, false);
    await waitForTable();

    expect(screen.queryByRole("region", { name: "플레이어 통계" })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/admin/chart-stats/"))).toBe(false);
  });

  it("ROOT·ADMIN이면 곡 목록에서 들어온 곡 상세에서도 수정 버튼이 보인다", async () => {
    renderView("songs", 10, false, true);
    const manage = await openManage();
    expect(await within(manage).findByRole("button", { name: "서열표 값 수정" })).toBeInTheDocument();
  });

  it("서열표를 받지 못하면(오류) 수정·추가 버튼을 숨긴다 (이미 있는 줄을 빈 값으로 덮어쓰지 않게)", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) return Promise.resolve(json(AUTH));
      if (url.includes("/entries")) return Promise.resolve(json({ code: "INTERNAL_ERROR", message: "x", timestamp: "t" }, 500));
      if (url.endsWith("/difficulty-tables")) return Promise.resolve(json(tables));
      if (url.includes("/tier-history")) return Promise.resolve(json({ content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 }));
      if (url.includes("/songs/")) return Promise.resolve(json(song));
      return Promise.resolve(json({}, 404));
    });
    renderView("table", 10, false, true);
    expect(await screen.findByText("이 채보는 서열표에 없습니다.")).toBeInTheDocument();
    const manage = await openManage();
    expect(within(manage).queryByRole("button", { name: /서열표/ })).toBeNull();
    expect(within(manage).getByRole("button", { name: "곡 정보 수정" })).toBeInTheDocument(); // 곡 정보 수정은 서열표와 무관하게 쓸 수 있다
  });

  it("서열표에 없는 채보는 '서열표에 추가' 버튼이 보인다", async () => {
    // 13번 채보(Bass EXT)는 서열표 데이터에 없다
    songResponse = () =>
      json({
        ...song,
        difficulties: [
          ...song.difficulties,
          { id: 13, songId: 1, instrumentPart: "BASS", difficultyType: "EXTREME", level: 6.1, noteCount: null },
        ],
      });
    renderView("table", 13, false, true);
    const manage = await openManage();
    expect(await within(manage).findByRole("button", { name: "서열표에 추가" })).toBeInTheDocument();
  });

  it("곡이 없으면(404) 안내 문구를 보여 준다", async () => {
    songResponse = () => json({ code: "NOT_FOUND", message: "찾을 수 없습니다.", timestamp: "t" }, 404);
    renderView("songs", null);
    expect(await screen.findByRole("alert")).toHaveTextContent("곡을 찾을 수 없습니다.");
  });

  it("서열표가 없어도 곡 정보와 기록 등록 버튼은 쓸 수 있다", async () => {
    tables = [];
    renderView("table", 10);
    expect(await screen.findByRole("heading", { name: "테스트곡" })).toBeInTheDocument();
    expect(await screen.findByText("이 채보는 서열표에 없습니다.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "기록 등록" })).toBeEnabled();
    expect(screen.queryByText(/^속성/)).toBeNull();
  });

  it("곡 상세 안에서 다른 채보·곡으로 옮기는 링크는 기록을 쌓지 않고 바꿔치기(replace)한다", async () => {
    // 쌓으면 뒤로가기가 곡 목록이 아니라 직전에 본 곡으로 간다
    renderView("songs", 10);
    await openTab("정보");
    const table = await screen.findByRole("region", { name: "레벨 정보" });
    for (const link of within(table).getAllByRole("link")) {
      expect(link).toHaveAttribute("data-replace", "true");
    }
  });

  it("서열표에서: 같은 난이도의 곡과 다른 채보 링크도 바꿔치기(replace)한다", async () => {
    renderView("table", 10);
    await openTab("다른 곡");
    const neighbors = await screen.findByRole("region", { name: "같은 난이도의 곡" });
    for (const link of within(neighbors).getAllByRole("link")) {
      // 맨 위의 `묶음 전체 보기`는 다른 화면으로 나가는 링크라 기록을 쌓는다
      if (link.getAttribute("href")?.startsWith("/table/folder")) {
        expect(link).toHaveAttribute("data-replace", "false");
      } else {
        expect(link).toHaveAttribute("data-replace", "true");
      }
    }
    const others = screen.getByRole("region", { name: "이 곡의 다른 채보" });
    for (const link of within(others).getAllByRole("link")) {
      expect(link).toHaveAttribute("data-replace", "true");
    }
  });

  it("뒤로 버튼은 이전 화면으로 돌아간다", async () => {
    renderView("songs", 10);
    fireEvent.click(await screen.findByRole("button", { name: "뒤로" }));
    expect(back).toHaveBeenCalled();
  });

  it("기록 등록 버튼을 누르면 이 채보의 기록 창이 열린다", async () => {
    renderView("songs", 10, true);
    fireEvent.click(await screen.findByRole("button", { name: "기록 등록" }));
    expect(await screen.findByRole("heading", { name: "기록 등록", level: 2 })).toBeInTheDocument();
    expect(await screen.findByLabelText("달성률")).toBeInTheDocument();
  });

  it("모바일 순서: 곡 정보 → 내 기록(기록 등록 버튼) → 탭 순서로 문서에 놓인다", async () => {
    renderView("songs", 10, true);
    const mine = await screen.findByRole("region", { name: "내 기록" });
    const info = screen.getByRole("region", { name: "곡 정보" });
    const tabs = screen.getByRole("tablist", { name: "곡 상세 보기" });
    expect(info.compareDocumentPosition(mine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(mine.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("보이지 않는 탭의 데이터는 그 탭을 열 때 부른다", async () => {
    renderView("table", 10);
    await waitForTable();
    const called = (part: string) => fetchMock.mock.calls.some(([url]) => String(url).includes(part));
    expect(called("/ranking")).toBe(true); // 비교 탭은 처음부터 보인다
    expect(called("/skills/me/simulate")).toBe(false);
    expect(called("/tier-history")).toBe(false);
    await openTab("레이팅");
    await waitFor(() => expect(called("/skills/me/simulate")).toBe(true));
    await openTab("서열표");
    await waitFor(() => expect(called("/tier-history")).toBe(true));
  });

  it("다른 채보가 5개부터 `N개 모두 보기`로 펴고 접는다", async () => {
    songResponse = () =>
      json({
        ...song,
        difficulties: [
          ...song.difficulties,
          { id: 13, songId: 1, instrumentPart: "BASS", difficultyType: "EXTREME", level: 6.1, noteCount: null },
          { id: 14, songId: 1, instrumentPart: "BASS", difficultyType: "ADVANCED", level: 4.1, noteCount: null },
          { id: 15, songId: 1, instrumentPart: "BASS", difficultyType: "BASIC", level: 2.1, noteCount: null },
        ],
      });
    renderView("songs", 10);
    await openTab("다른 곡");
    const others = await screen.findByRole("region", { name: "이 곡의 다른 채보" });
    expect(within(others).getAllByRole("link")).toHaveLength(3);
    const more = within(others).getByRole("button", { name: "5개 모두 보기" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(within(others).getAllByRole("link")).toHaveLength(5);
    // 서열표에 없는 채보는 내 기록을 알 수 없으므로 `기록 없음`이라고 적지 않는다
    await waitFor(() => expect(within(others).getByRole("link", { name: /EXT 7\.20/ })).toHaveTextContent("기록 없음"));
    expect(within(others).getByRole("link", { name: "Bass ADV 4.10" })).not.toHaveTextContent("기록 없음");
    fireEvent.click(within(others).getByRole("button", { name: "접기" }));
    expect(within(others).getAllByRole("link")).toHaveLength(3);
  });

  it("로그인했고 같은 티어 유저 기록이 있으면 비교 탭에 카드를 보여 준다", async () => {
    peerStats = {
      ...peerStats,
      bandUsers: 8,
      charts: [{ songDifficultyId: 10, users: 6, medianRate: 88, expectedGain: 12.4, inMyList: false, myRate: null }],
    };
    renderView("table", 10);

    await screen.findByText("레이팅에 포함된 유저 수");
    const card = screen.getByRole("region", { name: "같은 티어 유저 기록" });
    expect(card).toHaveTextContent("6명 / 8명");
    expect(card).toHaveTextContent("+12.40점");
  });

  it("기준 인원에 못 미치면 값 대신 `기준 N명` 안내 한 줄만 보여 준다 (D98)", async () => {
    renderView("table", 10);

    const card = await screen.findByRole("region", { name: "같은 티어 유저 기록" });
    expect(card).toHaveTextContent("같은 티어 유저가 적어 표시하지 않습니다(기준 5명)");
    expect(card).not.toHaveTextContent("레이팅에 포함된 유저 수");
  });

  describe("서열표 요약 줄 (D117)", () => {
    const strip = () => screen.queryByRole("list", { name: "서열표 요약" }) ?? document.querySelector('dl[aria-label="서열표 요약"]');

    it("서열표에서 들어오면 헤더·버튼 줄 바로 아래, 내 기록 카드 위에 기준 5.8 · 상수 13.00 · 추천 상 · 레벨 9.80 · 속성 복합이 한 줄로 나온다", async () => {
      renderView("table", 10, true);
      const mine = await screen.findByRole("region", { name: "내 기록" });
      const dl = (await waitFor(() => {
        const el = strip();
        expect(el).not.toBeNull();
        return el;
      })) as HTMLElement;
      const cells = Array.from(dl.querySelectorAll("dt")).map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);
      // 손계산: 기준 5.8(≤6.0) → 상수 10×5.8−45 = 13.00
      expect(cells).toEqual([
        ["기준", "5.8"],
        ["상수", "13.00"],
        ["추천", "상"],
        ["레벨", "9.80"],
        ["속성", "복합"],
      ]);
      expect(dl.className).toContain("flex-wrap"); // 좁으면 칸 단위로 줄이 바뀐다
      // 위치: 헤더 영역 다음(요약 줄) → 내 기록 카드 앞
      expect(dl.compareDocumentPosition(mine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      const title = screen.getByRole("heading", { name: "테스트곡" });
      expect(title.compareDocumentPosition(dl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(dl.previousElementSibling).not.toBeNull();
    });

    it("추천·속성이 비어 있는 채보는 `–`이고 기준 5.1 · 상수 6.00(10×5.1−45)이다", async () => {
      renderView("table", 12);
      await waitForTable();
      const dl = strip() as HTMLElement;
      const cells = Array.from(dl.querySelectorAll("dt")).map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);
      expect(cells).toEqual([
        ["기준", "5.1"],
        ["상수", "6.00"],
        ["추천", "–"],
        ["레벨", "8.50"],
        ["속성", "–"],
      ]);
    });

    it("곡 목록에서 들어오면 요약 줄이 없다", async () => {
      renderView("songs", 10);
      await screen.findByRole("heading", { name: "테스트곡" });
      await waitFor(() => expect(fetchMock).toHaveBeenCalled());
      expect(strip()).toBeNull();
    });

    it("서열표에서 들어왔지만 이 채보가 서열표에 없으면 줄을 그리지 않는다 (빈 줄 없음)", async () => {
      songResponse = () => json({ ...song, difficulties: [...song.difficulties, { id: 13, songId: 1, instrumentPart: "BASS", difficultyType: "EXTREME", level: 6.1, noteCount: null }] });
      renderView("table", 13);
      await screen.findByText("이 채보는 서열표에 없습니다.", { exact: false });
      expect(strip()).toBeNull();
    });
  });
});
