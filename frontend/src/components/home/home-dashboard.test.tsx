import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeDashboard } from "@/components/home/HomeDashboard";
import { ProgressCard, type ProgressPanel } from "@/components/home/ProgressCard";
import type {
  ChartFolderListResponse,
  ChartFolderResponse,
  DifficultyTableResponse,
  PageResponse,
  PlayerSummaryResponse,
  SkillResponse,
  TierGroupResponse,
} from "@/lib/api-types";
import { tableProgress } from "@/lib/difficulty-table";
import { koT } from "@/i18n/ko-translator";
import { folderProgress } from "@/lib/progress";
import { WELCOME_HIDDEN_KEY, resetWelcomeGuideForTest } from "@/lib/welcome-guide";

const table: DifficultyTableResponse = {
  id: 3,
  name: "SRN+ 서열표",
  instrumentPart: "GUITAR",
  noteOption: "SUPER_RANDOM_PLUS",
  status: "ACTIVE",
  revision: 1,
};

const skill: SkillResponse = {
  noteOption: "SUPER_RANDOM_PLUS",
  totalScore: 123.45,
  singleScore: 100,
  otherScore: 23.45,
  tier: { key: "WHITE", displayName: "White", minScore: 0, nextMinScore: 500, nextDisplayName: "Gray" },
  singleLimit: 15,
  otherLimit: 25,
  single: [],
  other: [],
} as unknown as SkillResponse;

function group(over: Partial<TierGroupResponse>): TierGroupResponse {
  return {
    tier: 5.8,
    total: 10,
    recorded: 4,
    exc: 1,
    fc: 0,
    ss: 1,
    sPlus: 0,
    s: 1,
    belowS: 1,
    averageRecorded: 90,
    averageWithZero: 36,
    entries: [],
    ...over,
  };
}

const players: PlayerSummaryResponse[] = [
  { userId: 7, rank: 1, nickname: "あか", tier: { key: "GOLD", displayName: "Gold", minScore: 5500, nextMinScore: 6000, nextDisplayName: "Platinum" }, totalScore: 5842.6 },
];
const noticesPage: PageResponse<{ id: number; title: string; content: string; createdAt: string; updatedAt: string }> = {
  // 홈은 최근 7일 안의 공지만 보인다. 날짜를 고정하면 시간이 지나 깨지므로 지금 기준 하루 전으로 만든다
  content: [{ id: 1, title: "점검 안내", content: "본문", createdAt: new Date(Date.now() - 86_400_000).toISOString(), updatedAt: new Date(Date.now() - 86_400_000).toISOString() }],
  page: 0,
  size: 3,
  totalElements: 1,
  totalPages: 1,
};
const playersPage: PageResponse<PlayerSummaryResponse> = { content: players, page: 0, size: 5, totalElements: 1, totalPages: 1 };

function folder(over: Partial<ChartFolderResponse>): ChartFolderResponse {
  return { lo: 9.5, hi: 9.99, total: 10, recorded: 6, exc: 1, fc: 1, ss: 1, sPlus: 0, s: 2, belowS: 1, averageRecorded: 90, averageWithZero: 54, subFolders: [], ...over };
}
const foldersBody: ChartFolderListResponse = {
  totalSongs: 30,
  totalCharts: 30,
  versions: [], patternCounts: {},
  folders: [folder({ lo: 9.5, hi: 9.99 }), folder({ lo: 9, hi: 9.49, total: 20, recorded: 4, exc: 0, fc: 0, ss: 1, sPlus: 0, s: 1, belowS: 2 })],
};

const groups = [group({ tier: 5.8 }), group({ tier: 5.0, total: 20, recorded: 20, exc: 20, ss: 0, sPlus: 0, s: 0, belowS: 0 }), group({ tier: null, total: 2, recorded: 0, exc: 0, ss: 0, sPlus: 0, s: 0, belowS: 0 })];

describe("tableProgress", () => {
  it("묶음별 개수를 합치고 묶음 순서를 유지한다", () => {
    const p = tableProgress(groups, koT);
    expect(p).toMatchObject({ total: 32, recorded: 24, exc: 21, fc: 0, ss: 1, sPlus: 0, s: 1, belowS: 1 });
    expect(p.groups.map((g) => g.label)).toEqual(["5.8", "5.0", "미정"]);
  });
  it("6.5 이상 묶음은 숫자를 더해 한 줄로 합치고 맨 위에 둔다 (6.4는 그대로)", () => {
    const p = tableProgress([
      group({ tier: 6.8, total: 3, recorded: 2, exc: 1, fc: 0, ss: 0, sPlus: 0, s: 1, belowS: 0 }),
      group({ tier: 6.5, total: 5, recorded: 4, exc: 0, fc: 1, ss: 1, sPlus: 0, s: 1, belowS: 1 }),
      group({ tier: 6.4, total: 7, recorded: 1, exc: 0, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 1 }),
      group({ tier: null, total: 2, recorded: 0, exc: 0, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 0 }),
    ], koT);
    expect(p.groups.map((g) => g.label)).toEqual(["6.5 이상", "6.4", "미정"]);
    expect(p.groups[0]).toMatchObject({ key: "merged-high", href: "/table", total: 8, recorded: 6, exc: 1, fc: 1, ss: 1, sPlus: 0, s: 2, belowS: 1 });
    expect(p.groups[1].href).toBe("/table/folder/6.4");
    // 합쳐도 전체 합계는 그대로다
    expect(p).toMatchObject({ total: 17, recorded: 7 });
  });
  it("6.5 바로 아래(6.4)와 정확히 6.5는 0.1 단위 정수로 비교한다 (부동소수 오차 없음)", () => {
    const p = tableProgress([group({ tier: 6.5 }), group({ tier: 6.4 })], koT);
    expect(p.groups.map((g) => g.label)).toEqual(["6.5 이상", "6.4"]);
  });
  it("6.5 이상이 하나도 없으면 합친 줄을 만들지 않는다", () => {
    expect(tableProgress([group({ tier: 5.8 })], koT).groups.map((g) => g.label)).toEqual(["5.8"]);
  });
  it("묶음이 없으면 모두 0", () => {
    expect(tableProgress([], koT)).toMatchObject({ total: 0, recorded: 0, groups: [] });
  });
});

describe("HomeDashboard", () => {
  const fetchMock = vi.fn<typeof fetch>();
  function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }
  function renderView() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <HomeDashboard userId={1} name="홍길동" />
      </QueryClientProvider>,
    );
  }

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    localStorage.removeItem(WELCOME_HIDDEN_KEY);
    resetWelcomeGuideForTest();
  });
  afterEach(() => vi.unstubAllGlobals());

  function mockHome(skillBody: SkillResponse) {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/songs/chart-folders")) return Promise.resolve(json(foldersBody));
      if (url.includes("/skills/me")) return Promise.resolve(json(skillBody));
      if (url.includes("/notices")) return Promise.resolve(json(noticesPage));
      if (url.includes("/players")) return Promise.resolve(json(playersPage));
      if (url.includes("/entries")) {
        const page: PageResponse<TierGroupResponse> = { content: groups, page: 0, size: 20, totalElements: 3, totalPages: 1 };
        return Promise.resolve(json(page));
      }
      return Promise.resolve(json([table]));
    });
  }

  it("레이팅 목록이 비어 있으면 시작 안내를 보이고, 숨기면 이 기기에 기억한다", async () => {
    mockHome(skill); // single/other가 비어 있다
    renderView();
    const guide = await screen.findByRole("region", { name: "시작하기" });
    expect(within(guide).getByText("0/3 완료")).toBeInTheDocument();
    expect(within(guide).getByRole("link", { name: "가져오는 방법 보기" })).toHaveAttribute("href", "/import");
    expect(within(guide).getByRole("link", { name: "서열표로 이동" })).toHaveAttribute("href", "/table");
    // 가져오기 안내가 겹치므로 별도 가져오기 카드는 없다
    expect(screen.queryByRole("link", { name: /최근 플레이 가져오기.*한 번에 기록으로/ })).toBeNull();

    fireEvent.click(within(guide).getByRole("button", { name: "시작 안내 숨기기" }));
    expect(screen.queryByRole("region", { name: "시작하기" })).toBeNull();
    expect(localStorage.getItem(WELCOME_HIDDEN_KEY)).toBe("1");
    // 숨기면 평소의 가져오기 카드가 돌아온다(홈은 설명 문장도 그대로 있다)
    expect(screen.getByRole("link", { name: /최근 플레이 가져오기.*한 번에 기록으로/ })).toBeInTheDocument();
  });

  it("레이팅 목록에 기록이 있으면 시작 안내를 보이지 않는다", async () => {
    mockHome({ ...skill, single: [{ songDifficultyId: 1 }] } as unknown as SkillResponse);
    renderView();
    // 레이팅 요약이 그려진 뒤(= 레이팅 응답이 도착한 뒤)에도 시작 안내는 없다
    expect(await screen.findByRole("link", { name: "마이페이지로" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "시작하기" })).toBeNull();
  });

  it("레이팅을 불러오기 전에는 시작 안내를 깜빡이지 않는다", () => {
    mockHome(skill);
    renderView();
    expect(screen.queryByRole("region", { name: "시작하기" })).toBeNull();
  });

  function mockWithPlayLevel(playLevel: unknown, skillBody: SkillResponse = skill) {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/songs/chart-folders")) return Promise.resolve(json(foldersBody));
      if (url.includes("/skills/me/play-level")) return Promise.resolve(json(playLevel));
      if (url.includes("/skills/me")) return Promise.resolve(json(skillBody));
      if (url.includes("/notices")) return Promise.resolve(json(noticesPage));
      if (url.includes("/players")) return Promise.resolve(json(playersPage));
      if (url.includes("/entries")) {
        const page: PageResponse<TierGroupResponse> = { content: groups, page: 0, size: 20, totalElements: 3, totalPages: 1 };
        return Promise.resolve(json(page));
      }
      return Promise.resolve(json([table]));
    });
  }

  it("내 평균이 5.7이면 서열표 탭의 가장 빈 구간은 평균 ±0.1 안(5.8)에서 고르고 평균을 함께 알린다", async () => {
    mockWithPlayLevel({ status: "READY", tier: 5.7 });
    renderView();
    const progress = await screen.findByRole("region", { name: "서열표 진행도" });
    await waitFor(() => expect(progress).toHaveTextContent("내 평균 5.7 근처인 5.8 구간 채우기를 추천합니다."));
    // 평균 근처 안내 끝에 `?` 설명 버튼(서열표 첫 화면·세트리스트 추천과 같은 컴포넌트·같은 문구)
    expect(within(progress).getByRole("button", { name: "내 평균 난이도 설명 보기" })).toBeInTheDocument();
  });

  it("레이팅 목록이 가득 찼으면 평균 근처 안내 뒤에 몇 % 이상이면 반영되는지 붙인다 (5.8 구간: 맨 아래 226점 → 84.22% → 85%)", async () => {
    // 5.8 → R = 10×5.8−45 = 13. 226점 → V=11.3, 가산 0.9 → 80+0.9/3.2×15 = 84.22 → 안내 단계 85
    const single = Array.from({ length: 15 }, (_, i) => ({ rank: i + 1, score: i === 14 ? 226 : 300 }));
    mockWithPlayLevel({ status: "READY", tier: 5.7 }, { ...skill, single } as unknown as SkillResponse);
    renderView();
    const progress = await screen.findByRole("region", { name: "서열표 진행도" });
    await waitFor(() => expect(progress).toHaveTextContent("내 평균 5.7 근처인 5.8 구간 채우기를 추천합니다. 85% 이상이면 레이팅에 반영됩니다."));
  });

  it("범위(±0.1) 안에 비어 있는 구간이 없으면 안내를 그리지 않는다 (평균 5.0 → 5.0 구간은 모두 채움)", async () => {
    mockWithPlayLevel({ status: "READY", tier: 5.0 });
    renderView();
    const progress = await screen.findByRole("region", { name: "서열표 진행도" });
    await waitFor(() => expect(progress).toHaveTextContent("기록 24 / 30곡"));
    await waitFor(() => expect(progress).not.toHaveTextContent("가장 비어 있어요"));
    expect(progress).not.toHaveTextContent("채우기를 추천합니다");
  });

  it("평균을 알 수 없으면(신규·기록 부족) 안내를 두지 않는다", async () => {
    mockWithPlayLevel({ status: "INSUFFICIENT", tier: null });
    renderView();
    const progress = await screen.findByRole("region", { name: "서열표 진행도" });
    await waitFor(() => expect(progress).toHaveTextContent("기록 24 / 30곡"));
    expect(progress).not.toHaveTextContent("채우기를 추천합니다");
    expect(progress).not.toHaveTextContent("가장 비어 있어요");
    expect(within(progress).queryByRole("link", { name: "구간 보기" })).toBeNull();
  });

  it("내 레이팅 요약, 서열표 진행도(전체·묶음별), 바로가기를 보여 준다", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/songs/chart-folders")) return Promise.resolve(json(foldersBody));
      if (url.includes("/skills/me")) return Promise.resolve(json(skill));
      if (url.includes("/notices")) return Promise.resolve(json(noticesPage));
      if (url.includes("/players")) return Promise.resolve(json(playersPage));
      if (url.includes("/entries")) {
        const page: PageResponse<TierGroupResponse> = { content: groups, page: 0, size: 20, totalElements: 3, totalPages: 1 };
        return Promise.resolve(json(page));
      }
      return Promise.resolve(json([table]));
    });
    renderView();

    expect(screen.getByRole("heading", { name: /홍길동님의 홈/ })).toBeInTheDocument();
    // 새소식: 접힌 한 줄(새 공지 1건), 펼치면 공지 탭에 최근 공지 제목과 전체 보기 링크
    const news = await screen.findByRole("region", { name: "새소식" });
    fireEvent.click(within(news).getByRole("button", { name: /새소식/ }));
    expect(within(news).getByRole("link", { name: "전체 보기 ›" })).toHaveAttribute("href", "/notices");
    expect(await within(news).findByText("점검 안내")).toBeInTheDocument();
    // 바로가기 3개에는 아이콘(장식)이 붙는다: 이름은 글자 그대로이고 아이콘은 화면 읽기 프로그램에 숨겨진다
    for (const name of ["곡 목록", "서열표", "마이페이지"]) {
      const link = screen.getAllByRole("link").find((el) => el.textContent?.includes(name) && el.querySelector("svg[aria-hidden='true']"));
      expect(link, `${name} 바로가기 아이콘`).toBeDefined();
    }
    expect(await screen.findByLabelText("플레이어 티어 White")).toBeInTheDocument();
    expect(screen.getByText("123.45")).toBeInTheDocument();

    const progress = await screen.findByRole("region", { name: "서열표 진행도" });
    expect(progress).toHaveTextContent("기록 24 / 30곡"); // 미정 묶음(2개)은 합계에서도 뺀다
    const legend = within(progress).getByRole("list", { name: "전체 달성 현황" });
    // 범례는 단계 글자 + 개수(점은 장식). EXC 21
    expect(within(legend).getByText("EXC").closest("li")).toHaveTextContent("EXC21");
    expect(legend).toHaveTextContent("기록 없음6");
    // 묶음별 진행: 각 줄은 묶음 페이지로 가는 링크
    const rows = within(within(progress).getByRole("list", { name: "묶음별 진행" })).getAllByRole("link");
    expect(rows.map((r) => r.getAttribute("href"))).toEqual([
      "/table/folder/5.8",
      "/table/folder/5.0",
    ]); // 기준 난이도가 없는 미정 묶음은 칸 지도에 없다
    expect(rows[0]).toHaveTextContent("4/10");
    // 기록이 모두 채워진 묶음(5.0, 20/20)만 완료 색(막대·기준 난이도 글자)이 붙는다. `완료` 글자는 쓰지 않는다
    expect(rows[0].closest("li")).not.toHaveAttribute("data-done");
    expect(rows[1]).toHaveTextContent("20/20");
    expect(rows[1]).not.toHaveTextContent("완료");
    expect(rows[1].closest("li")).toHaveAttribute("data-done", "true");
    // 전부 EXC로 채운 줄은 단계 색(EXC 그라데이션 글자)이 완료 색을 대신한다(D85). 완료 색(text-done-text)은 S 미만이 섞인 완료 줄에만 남는다
    expect(rows[1].querySelector(".stage-grad-text[data-stage='EXC']")).not.toBeNull();
    // 완료한 줄은 막대에 완료 색 테두리가 붙는다 (막대 안은 단계 비율 칸이다)
    expect(rows[1].querySelector("[data-stage-bar].ring-done")).not.toBeNull();
    // 넓은 화면에서 보이는 단계 칩(EXC/FC/SS/S/S 미만 개수)이 칸마다 있고, 숫자가 글자로 있다
    expect(rows[1]).toHaveTextContent("EXC 20");
    expect(rows[0].querySelector("[data-stage-bar].ring-done")).toBeNull();
    // 다음 목표: SS 이상(EXC 21 + SS 1 = 22곡)을 다음 10곡 단위(30곡)까지. 평균을 모르면 구간 안내는 없다
    expect(progress).toHaveTextContent("SS 이상 22곡 → 30곡까지 8곡 남음");
    expect(progress).not.toHaveTextContent("약함"); // 칸에는 약함 뱃지를 달지 않는다(구분이 어렵다). 안내 문장과 링크만 있다
    // 평균(play-level)을 모르는 상태라 평균 근처 구간 안내는 없다
    expect(progress).not.toHaveTextContent("채우기를 추천합니다");
    expect(within(progress).queryByRole("link", { name: "구간 보기" })).toBeNull();

    expect(screen.getByRole("link", { name: /^서열표.*레이팅 상수 난이도별로/ })).toHaveAttribute("href", "/table");
    expect(screen.getByRole("link", { name: /^마이페이지.*달성 현황/ })).toHaveAttribute("href", "/me");
    expect(screen.getByRole("link", { name: "마이페이지로" })).toHaveAttribute("href", "/me"); // 레이팅 요약 카드

    // 유저 목록 미리보기: 공개한 유저 줄(상세 링크)과 전체 보기 링크
    const preview = await screen.findByRole("region", { name: "유저 목록 미리보기" });
    expect(within(preview).getByRole("link", { name: /あか/ })).toHaveAttribute("href", "/players/7");
    expect(within(preview).getByRole("link", { name: "전체 보기" })).toHaveAttribute("href", "/players");
  });

  it("레이팅 요약이 맨 위, 폴더 히어로·새소식, 진행도, 유저 목록 순서다 (시안 개선 B)", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/songs/chart-folders")) return Promise.resolve(json(foldersBody));
      if (url.includes("/skills/me/play-level")) return Promise.resolve(json({ status: "READY", tier: 5.8 }));
      if (url.includes("/skills/me")) return Promise.resolve(json(skill));
      if (url.includes("/notices")) return Promise.resolve(json(noticesPage));
      if (url.includes("/players")) return Promise.resolve(json(playersPage));
      if (url.includes("/entries")) {
        const page: PageResponse<TierGroupResponse> = { content: groups, page: 0, size: 20, totalElements: 3, totalPages: 1 };
        return Promise.resolve(json(page));
      }
      return Promise.resolve(json([table]));
    });
    renderView();
    const rating = await screen.findByRole("link", { name: "마이페이지로" });
    const progress = await screen.findByRole("region", { name: "서열표 진행도" });
    const hero = await screen.findByRole("region", { name: "내 평균 난이도 폴더" });
    const news = await screen.findByRole("region", { name: "새소식" });
    const players = await screen.findByRole("region", { name: "유저 목록 미리보기" });
    const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(rating, hero)).toBe(true);
    expect(before(hero, news)).toBe(true);
    expect(before(news, progress)).toBe(true);
    expect(before(progress, players)).toBe(true);
    // 별도의 홈 하단 공지 구역은 없다
    expect(screen.queryByRole("region", { name: "공지사항" })).toBeNull();
    expect(within(hero).getByRole("link", { name: "5.8 폴더 열기" })).toHaveAttribute("href", "/table/folder/5.8");
  });

  it("바로가기는 모바일에서 숨기고(hidden) md 이상에서만 보인다 (하단 탭바와 겹침)", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/songs/chart-folders")) return Promise.resolve(json(foldersBody));
      if (url.includes("/skills/me")) return Promise.resolve(json(skill));
      if (url.includes("/notices")) return Promise.resolve(json(noticesPage));
      if (url.includes("/players")) return Promise.resolve(json(playersPage));
      return Promise.resolve(json([]));
    });
    renderView();
    const shortcut = await screen.findByRole("link", { name: /^마이페이지.*달성 현황/ });
    const list = shortcut.closest("ul") as HTMLElement;
    expect(list).toHaveClass("hidden", "md:grid");
  });

  it("공개한 유저가 없으면 설정에서 공개할 수 있다는 안내를 보여 준다", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/songs/chart-folders")) return Promise.resolve(json(foldersBody));
      if (url.includes("/notices")) return Promise.resolve(json(noticesPage));
      if (url.includes("/players")) return Promise.resolve(json({ ...playersPage, content: [], totalElements: 0, totalPages: 0 }));
      return Promise.resolve(url.includes("/skills/me") ? json(skill) : json([{ ...table, noteOption: "NORMAL" }]));
    });
    renderView();
    const preview = await screen.findByRole("region", { name: "유저 목록 미리보기" });
    expect(await within(preview).findByText(/아직 공개한 유저가 없습니다/)).toBeInTheDocument();
    expect(within(preview).getByRole("link", { name: "설정" })).toHaveAttribute("href", "/settings");
  });

  it("유저 목록을 못 불러와도 홈의 나머지는 그대로 보여 준다", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/songs/chart-folders")) return Promise.resolve(json(foldersBody));
      if (url.includes("/notices")) return Promise.resolve(json(noticesPage));
      if (url.includes("/players")) return Promise.resolve(json({ code: "INTERNAL", message: "x", timestamp: "t" }, 500));
      return Promise.resolve(url.includes("/skills/me") ? json(skill) : json([{ ...table, noteOption: "NORMAL" }]));
    });
    renderView();
    expect(await screen.findByText("유저 목록을 불러오지 못했습니다.")).toBeInTheDocument();
    expect(await screen.findByLabelText("플레이어 티어 White")).toBeInTheDocument();
  });

  it("레이팅이 실패해도 서열표 진행도는 보여 주고, 실패한 칸에만 안내를 둔다", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/songs/chart-folders")) return Promise.resolve(json(foldersBody));
      if (url.includes("/skills/me")) return Promise.resolve(json({ code: "INTERNAL", message: "x", timestamp: "t" }, 500));
      if (url.includes("/notices")) return Promise.resolve(json(noticesPage));
      if (url.includes("/players")) return Promise.resolve(json(playersPage));
      if (url.includes("/entries")) {
        const page: PageResponse<TierGroupResponse> = { content: groups, page: 0, size: 20, totalElements: 3, totalPages: 1 };
        return Promise.resolve(json(page));
      }
      return Promise.resolve(json([table]));
    });
    renderView();
    expect(await screen.findByText("레이팅을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.")).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "서열표 진행도" })).toBeInTheDocument();
  });

  it("SRN+ 서열표가 없으면 안내 문구를 보여 준다", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/songs/chart-folders")) return Promise.resolve(json(foldersBody));
      if (url.includes("/notices")) return Promise.resolve(json(noticesPage));
      if (url.includes("/players")) return Promise.resolve(json(playersPage));
      return Promise.resolve(url.includes("/skills/me") ? json(skill) : json([{ ...table, noteOption: "NORMAL" }]));
    });
    renderView();
    expect(await screen.findByText("SRN+ 서열표가 아직 없습니다.")).toBeInTheDocument();
  });
});

function ready(progress: ReturnType<typeof tableProgress>): ProgressPanel {
  return { kind: "ready", progress };
}
const loading: ProgressPanel = { kind: "loading" };

describe("ProgressCard 도넛", () => {
  const arcsOf = (card: HTMLElement) =>
    Array.from(card.querySelectorAll("[data-donut] [data-arc]")).map((el) => ({
      stage: el.getAttribute("data-arc"),
      length: Number.parseFloat(el.getAttribute("stroke-dasharray")!.split(" ")[0]),
      offset: Number.parseFloat(el.getAttribute("stroke-dashoffset")!),
    }));
  const CIRCUMFERENCE = 2 * Math.PI * 40;

  it("EXC/FC/SS/S/S 미만을 개수 비율대로 높은 단계부터 이어 붙인다 (개수 0인 호는 만들지 않는다)", () => {
    render(<ProgressCard table={ready(tableProgress([group({ tier: 5.8, total: 10, recorded: 6, exc: 1, fc: 2, ss: 0, sPlus: 0, s: 2, belowS: 1 })], koT))} songs={loading} />);
    const arcs = arcsOf(screen.getByRole("region", { name: "서열표 진행도" }));
    expect(arcs.map((a) => a.stage)).toEqual(["EXC", "FC", "S", "A"]);
    expect(arcs[0].length).toBeCloseTo(0.1 * CIRCUMFERENCE, 3);
    expect(arcs[1].length).toBeCloseTo(0.2 * CIRCUMFERENCE, 3);
    // 앞 호들이 차지한 길이만큼 뒤로 밀려서 이어진다 (EXC 10% + FC 20% = 30%)
    expect(arcs[0].offset).toBeCloseTo(0, 3);
    expect(arcs[1].offset).toBeCloseTo(-0.1 * CIRCUMFERENCE, 3);
    expect(arcs[2].offset).toBeCloseTo(-0.3 * CIRCUMFERENCE, 3);
  });

  it("가운데에 기록 퍼센트와 기록/전체를 글자로 보여 주고, 범례에 기록 없음 개수가 있다", () => {
    render(<ProgressCard table={ready(tableProgress([group({ tier: 5.8, total: 10, recorded: 6, exc: 1, fc: 2, ss: 0, sPlus: 0, s: 2, belowS: 1 })], koT))} songs={loading} />);
    const card = screen.getByRole("region", { name: "서열표 진행도" });
    expect(card).toHaveTextContent("60%");
    expect(card).toHaveTextContent("기록 6 / 10곡");
    expect(within(card).getByRole("list", { name: "전체 달성 현황" })).toHaveTextContent("기록 없음4");
  });

  it("전체가 0이면 호 없이 0%만 보인다", () => {
    render(<ProgressCard table={ready(tableProgress([], koT))} songs={loading} />);
    const card = screen.getByRole("region", { name: "서열표 진행도" });
    expect(arcsOf(card)).toHaveLength(0);
    expect(card).toHaveTextContent("0%");
    expect(card).not.toHaveTextContent("다음 목표");
    expect(within(card).queryByRole("link", { name: "구간 보기" })).toBeNull();
  });
});

describe("ProgressCard 칸 지도", () => {
  const widthsOf = (bar: Element) =>
    Array.from(bar.querySelectorAll("[data-stage]")).map((el) => [el.getAttribute("data-stage"), (el as HTMLElement).style.width]);

  it("칸마다 같은 비율 막대가 있고, 합친 줄(6.5 이상)은 합친 숫자로 그린다", () => {
    render(
      <ProgressCard
        table={ready(
          tableProgress([
            group({ tier: 6.6, total: 4, recorded: 4, exc: 2, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 2 }),
            group({ tier: 6.5, total: 4, recorded: 0, exc: 0, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 0 }),
          ], koT),
        )}
        songs={loading}
      />,
    );
    const links = within(screen.getByRole("list", { name: "묶음별 진행" })).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent("6.5 이상");
    expect(links[0]).toHaveTextContent("4/8");
    expect(widthsOf(links[0].querySelector("[data-stage-bar]")!)).toEqual([
      ["EXC", "25%"],
      ["A", "25%"],
    ]);
  });

  it("기록이 모두 채워진 칸에만 완료 색이 붙고 `완료` 글자는 쓰지 않는다", () => {
    render(<ProgressCard table={ready(tableProgress([group({ tier: 5.0, total: 3, recorded: 3, exc: 3, ss: 0, sPlus: 0, s: 0, belowS: 0 })], koT))} songs={loading} />);
    const card = screen.getByRole("region", { name: "서열표 진행도" });
    // 완료한 칸은 하나이고, 넓은 화면 카드의 막대가 완료 색을 쓴다(모바일 표형 줄은 시안 Home4처럼 얇은 막대만 둔다)
    const doneTiles = card.querySelectorAll('li[data-done="true"]');
    expect(doneTiles).toHaveLength(1);
    expect(doneTiles[0].querySelectorAll("[data-stage-bar].ring-done")).toHaveLength(1);
    expect(card).not.toHaveTextContent("완료");
    // 비어 있는 구간이 없으면 안내와 약함 표시를 만들지 않는다
    expect(card).not.toHaveTextContent("약함");
    expect(within(card).queryByRole("link", { name: "구간 보기" })).toBeNull();
  });
});

describe("ProgressCard 모바일 표형 줄", () => {
  it("줄마다 구간·달성 %·단계별 개수(0은 -)가 있고, 단계 이름은 머리글과 숨은 글자로 함께 전한다", () => {
    render(<ProgressCard table={ready(tableProgress([group({ tier: 5.6, total: 55, recorded: 16, exc: 0, fc: 0, ss: 2, sPlus: 0, s: 14, belowS: 0 })], koT))} songs={loading} />);
    const card = screen.getByRole("region", { name: "서열표 진행도" });
    const row = within(card).getByRole("list", { name: "묶음별 진행" }).querySelector("li a")!;
    const mobile = row.querySelector("span.sm\\:hidden")!;
    expect(mobile).toHaveTextContent("5.6");
    expect(mobile).toHaveTextContent("16/55");
    expect(mobile).toHaveTextContent("29%");
    // EXC FC SS S S 미만 순서로 숫자만(0은 -), 단계 이름은 sr-only 글자
    expect(mobile.textContent).toContain("EXC -");
    expect(mobile.textContent).toContain("SS 2");
    expect(mobile.textContent).toContain("S 14");
    expect(mobile.textContent).toContain("S 미만 -");
    // 머리글은 목록 밖에 한 번만 있고 보조 기술에는 숨긴다
    const header = card.querySelector('div[aria-hidden="true"].sm\\:hidden')!;
    expect(header).toHaveTextContent("구간");
    expect(header).toHaveTextContent("S 미만");
  });
});

describe("ProgressCard 탭", () => {
  it("곡 목록 탭은 레벨 폴더 통계를 합쳐 보여 주고 칸은 곡 목록으로 간다", () => {
    render(<ProgressCard table={ready(tableProgress([group({})], koT))} songs={ready(folderProgress(foldersBody.folders))} />);
    expect(screen.getByRole("button", { name: "서열표" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "곡 목록" }));
    expect(screen.getByRole("button", { name: "곡 목록" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("region", { name: "서열표 진행도" })).toBeNull();
    const card = screen.getByRole("region", { name: "곡 목록 진행도" });
    expect(card).toHaveTextContent("기록 10 / 30곡"); // (6 + 4) / (10 + 20)
    expect(within(card).getByRole("link", { name: "곡 목록 보기" })).toHaveAttribute("href", "/songs");
    const tiles = within(within(card).getByRole("list", { name: "폴더별 진행" })).getAllByRole("link");
    expect(tiles.map((t) => t.textContent)).toEqual(expect.arrayContaining([expect.stringContaining("9.50 ~ 9.99"), expect.stringContaining("9.00 ~ 9.49")]));
    expect(tiles.every((t) => t.getAttribute("href") === "/songs")).toBe(true);
    // 곡 목록 탭에는 "가장 비어 있는 구간" 안내를 보여 주지 않는다
    expect(card).not.toHaveTextContent("가장 비어 있어요");

    fireEvent.click(screen.getByRole("button", { name: "서열표" }));
    expect(screen.getByRole("region", { name: "서열표 진행도" })).toBeInTheDocument();
  });

  it("한 탭이 실패하거나 비어 있어도 다른 탭은 그대로 쓸 수 있다", () => {
    render(<ProgressCard table={{ kind: "empty", message: "SRN+ 서열표가 아직 없습니다." }} songs={{ kind: "error" }} />);
    expect(screen.getByText("SRN+ 서열표가 아직 없습니다.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "곡 목록" }));
    expect(screen.getByRole("alert")).toHaveTextContent("곡 목록 진행도를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
    expect(screen.getByRole("button", { name: "서열표" })).toBeInTheDocument();
  });

  it("불러오는 동안에는 자리를 잡는 회색 칸을 보여 준다", () => {
    render(<ProgressCard table={loading} songs={loading} />);
    expect(screen.getByText("서열표 진행도를 불러오는 중입니다.")).toBeInTheDocument();
  });
});
