import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GuidePage from "@/app/guide/page";
import NextSeasonPage from "@/app/next-season/page";
import { AuthProvider, useAuth } from "@/components/AuthProvider";
import { HomeDashboard } from "@/components/home/HomeDashboard";
import { MyPageView } from "@/components/mypage/MyPageView";
import { PlayResultHost } from "@/components/play-result/PlayResultHost";
import { SeasonBanner } from "@/components/season/SeasonBanner";
import { SeasonGate } from "@/components/season/SeasonGate";
import { seasonRating, seasonUser } from "@/components/season/season-test-data";
import type { UserResponse } from "@/lib/api-types";
import { clearAccessToken } from "@/lib/auth-token";
import type { MyPageState } from "@/lib/my-page";
import { SEASON_MODE_KEY, SEASON_PENDING_ATTR, seasonInitScript } from "@/lib/season-init";
import { enterSeasonMode, leaveSeasonMode, useSeasonMode } from "@/lib/season-mode";
import ja from "../../../messages/ja.json";
import ko from "../../../messages/ko.json";

let pathname = "/";
const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ replace: vi.fn(), push, back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/google", () => ({ loadGoogleIdentity: vi.fn(() => Promise.resolve({ disableAutoSelect: vi.fn() })) }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fetchMock = vi.fn<typeof fetch>();
const urls = () => fetchMock.mock.calls.map(([input]) => String(input));
const called = (part: string) => urls().some((url) => url.includes(part));

const currentSkill = {
  noteOption: "SUPER_RANDOM_PLUS", totalScore: 8123.45, singleScore: 3000.11, otherScore: 5123.34,
  tier: { key: "GOLD", displayName: "Gold", minScore: 8000, nextDisplayName: "Rainbow", nextMinScore: 8500 },
  singleLimit: 15, otherLimit: 25, single: [], other: [],
};

function serve(user: UserResponse | null, season: () => Response = () => json(seasonRating())) {
  fetchMock.mockImplementation((input) => {
    const url = String(input);
    if (url.includes("/auth/refresh")) {
      return Promise.resolve(user ? json({ accessToken: "t", tokenType: "Bearer", expiresIn: 900, user }) : json({ code: "UNAUTHORIZED", message: "x" }, 401));
    }
    if (url.includes("/auth/logout")) return Promise.resolve(json({}));
    if (url.includes("/next-season-rating/testers")) return Promise.resolve(json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }));
    if (url.includes("/next-season-rating")) return Promise.resolve(season());
    if (url.endsWith("/skills/me")) return Promise.resolve(json(currentSkill));
    if (url.includes("/snapshots/status") || url.includes("/status")) return Promise.resolve(json({ available: true, reason: null, replacesToday: false }));
    return Promise.resolve(json({ code: "NOT_FOUND", message: "없음" }, 404));
  });
}

function Probe() {
  const on = useSeasonMode();
  const { status, logout } = useAuth();
  return (
    <>
      <output>{`${status}:${on ? "on" : "off"}`}</output>
      <button type="button" onClick={() => void logout()}>
        로그아웃
      </button>
    </>
  );
}

/** 홈과 마이페이지는 실제로도 로그인이 확인된 뒤에만 그려진다(app/page.tsx, app/me/page.tsx) */
function LoggedIn({ children }: { children: ReactNode }) {
  return useAuth().status === "authenticated" ? <>{children}</> : null;
}

function app(children: ReactNode) {
  return (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <SeasonBanner />
        <PlayResultHost />
        <Probe />
        <SeasonGate>{children}</SeasonGate>
      </AuthProvider>
    </QueryClientProvider>
  );
}
const state = (text: string) => waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(text));
const banner = () => screen.queryByRole("region", { name: "다음 시즌 모드" });

beforeEach(() => {
  clearAccessToken();
  pathname = "/";
  push.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  leaveSeasonMode();
  document.documentElement.removeAttribute(SEASON_PENDING_ATTR);
  vi.unstubAllGlobals();
});

describe("다음 시즌 모드 켜고 끄기 (D133)", () => {
  it("다음 시즌 화면에 들어가면 켜지고, 띠의 `지금 시즌으로`로 꺼지며 홈으로 간다", async () => {
    serve(seasonUser());
    pathname = "/next-season";
    render(app(<NextSeasonPage />));
    await state("authenticated:on");
    expect(sessionStorage.getItem(SEASON_MODE_KEY)).toBe("7");
    expect(banner()).toHaveTextContent("다음 시즌으로 보는 중 시험");
    fireEvent.click(screen.getByRole("button", { name: "지금 시즌으로" }));
    await state("authenticated:off");
    expect(banner()).toBeNull();
    expect(sessionStorage.getItem(SEASON_MODE_KEY)).toBeNull();
    expect(push).toHaveBeenCalledWith("/");
  });

  it("다른 화면에서 끄면 그 화면에 그대로 있는다", async () => {
    enterSeasonMode(7);
    serve(seasonUser());
    pathname = "/me";
    render(app(null));
    await state("authenticated:on");
    fireEvent.click(screen.getByRole("button", { name: "지금 시즌으로" }));
    await state("authenticated:off");
    expect(push).not.toHaveBeenCalled();
  });

  it("ADMIN은 테스터가 아니어도 켜진다", async () => {
    enterSeasonMode(7);
    serve(seasonUser({ role: "ADMIN", tester: false }));
    render(app(null));
    await state("authenticated:on");
  });

  it("새 탭(빈 sessionStorage)은 지금 시즌이다", async () => {
    serve(seasonUser());
    render(app(null));
    await state("authenticated:off");
    expect(banner()).toBeNull();
  });

  it("로그아웃하면 꺼지고 다시 로그인해도 켜지지 않는다", async () => {
    enterSeasonMode(7);
    serve(seasonUser());
    render(app(null));
    await state("authenticated:on");
    fireEvent.click(screen.getByRole("button", { name: "로그아웃" }));
    await state("anonymous:off");
    await waitFor(() => expect(sessionStorage.getItem(SEASON_MODE_KEY)).toBeNull());
  });

  it("테스터가 아니거나 다른 계정이면 켜지지 않는다", async () => {
    enterSeasonMode(7);
    serve(seasonUser({ tester: false }));
    const { unmount } = render(app(null));
    await state("authenticated:off");
    await waitFor(() => expect(sessionStorage.getItem(SEASON_MODE_KEY)).toBeNull());
    unmount();
    clearAccessToken();
    enterSeasonMode(8);
    serve(seasonUser());
    render(app(null));
    await state("authenticated:off");
  });

  it("보는 중에 테스터가 해제되면(403) 꺼지고 지금 시즌 값으로 돌아온다", async () => {
    enterSeasonMode(7);
    serve(seasonUser(), () => json({ code: "FORBIDDEN", message: "권한이 없습니다." }, 403));
    render(app(<LoggedIn><HomeDashboard userId={7} name="sample" /></LoggedIn>));
    await state("authenticated:off");
    expect(await screen.findByText("8123.45")).toBeInTheDocument();
  });

  it("sessionStorage를 못 써도 그 탭에서는 켜지고 꺼진다", async () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    const remove = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(blocked);
    try {
      serve(seasonUser());
      render(app(null));
      await state("authenticated:off");
      act(() => enterSeasonMode(7));
      await state("authenticated:on");
      fireEvent.click(screen.getByRole("button", { name: "지금 시즌으로" }));
      await state("authenticated:off");
    } finally {
      [get, set, remove].forEach((spy) => spy.mockRestore());
    }
  });
});

describe("모드의 홈", () => {
  it("총점·티어·두 칸(단일은 복합(단일)과 합산)이 다음 시즌 값이고, 지금 시즌 값은 요청하지도 보이지도 않는다", async () => {
    enterSeasonMode(7);
    localStorage.setItem("srp.playResult.start.7", JSON.stringify({ version: 1, userId: 7, startedAt: 1, totalScore: 1, tier: currentSkill.tier, charts: {}, scores: {} }));
    serve(seasonUser());
    render(app(<LoggedIn><HomeDashboard userId={7} name="sample" /></LoggedIn>));
    const card = await screen.findByRole("region", { name: "내 레이팅" });
    expect(card).toHaveAttribute("data-tier", "SIX_FINGERS");
    expect(card).toHaveTextContent("10181.56");
    expect(card).toHaveTextContent("단일·복합(단일) 2/255060.90복합·이중·삼중 1/255120.66");
    expect(card).toHaveTextContent("Mutant까지 318.44");
    expect(called("snapshot")).toBe(false);
    expect(urls().some((url) => url.endsWith("/skills/me"))).toBe(false);
    expect(screen.queryByText("플레이 시작")).toBeNull();
    expect(screen.queryByRole("region", { name: "플레이 중" })).toBeNull();
    expect(screen.queryByText(/마지막 저장/)).toBeNull();
  });

  it("꺼져 있으면 지금 시즌 값이고 다음 시즌 요청이 없다", async () => {
    serve(seasonUser());
    render(app(<LoggedIn><HomeDashboard userId={7} name="sample" /></LoggedIn>));
    const card = await screen.findByRole("region", { name: "내 레이팅" });
    expect(card).toHaveTextContent("단일 3000.11복합·이중·삼중 5123.34");
    expect(card).not.toHaveTextContent("복합(단일)");
    expect(screen.getByText("플레이 시작")).toBeInTheDocument();
    expect(called("/next-season-rating")).toBe(false);
  });
});

describe("모드의 마이페이지", () => {
  const page = (over: Partial<MyPageState> = {}) => (
    <LoggedIn>
      <MyPageView userId={7} state={{ tab: "rating", view: null, axis: "tier", ...over } as MyPageState} onStateChange={vi.fn()} />
    </LoggedIn>
  );

  it("세 구역이 15/10/25이고 점수 색은 ÷ 50 기준이다", async () => {
    enterSeasonMode(7);
    serve(seasonUser());
    render(app(page()));
    const single = await screen.findByRole("region", { name: "단일" });
    expect(single).toHaveTextContent("1/15");
    expect(single).toHaveTextContent("합산 4328.66");
    expect(within(single).getByText("200.00")).toHaveAttribute("data-tier", "SIX_FINGERS");
    const composite = screen.getByRole("region", { name: "복합(단일)" });
    expect(composite).toHaveTextContent("1/10");
    expect(within(composite).getByText("199.99")).toHaveAttribute("data-tier", "IRIDESCENT");
    expect(within(composite).queryByRole("button", { name: /설명 보기/ })).toBeNull();
    const other = screen.getByRole("region", { name: "복합·이중·삼중" });
    expect(other).toHaveTextContent("1/25");
    expect(within(other).getByText("230.00")).toHaveAttribute("data-tier", "HSB");
    // 지금 시즌 값만 있는 도구와 저장은 없고, 카드 이미지는 다음 시즌 값으로 그린다
    for (const name of [/목표 추산/, /예상 값/, "저장"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.getByRole("button", { name: "카드 이미지" })).toBeInTheDocument();
    expect(screen.getByText("저장, 목표 추산, 예상 값은 다음 시즌 기준으로 준비 중입니다.")).toBeInTheDocument();
    expect(called("/skills/me")).toBe(false);
  });

  it("도움말의 곡 수는 서버의 정원이다", async () => {
    enterSeasonMode(7);
    serve(seasonUser());
    render(app(page()));
    fireEvent.click(await screen.findByRole("button", { name: "단일 설명 보기" }));
    expect(screen.getByRole("dialog", { name: "단일 설명" })).toHaveTextContent("점수가 높은 15개가 다음 시즌 레이팅에");
  });

  it.each([
    ["저장 내역", { ratingTab: "history" }],
    ["플레이 결산", { ratingTab: "playResult" }],
    ["분석", { view: "analysis" }],
    ["라이벌", { tab: "rival" }],
  ] as const)("%s은(는) 준비 중 안내이고 지금 시즌 값을 요청하지 않는다", async (_name, over) => {
    enterSeasonMode(7);
    serve(seasonUser());
    render(app(page(over as Partial<MyPageState>)));
    expect(await screen.findByText(/다음 시즌 기준은 준비 중입니다/)).toBeInTheDocument();
    expect(called("/skills/me") || called("/rivals")).toBe(false);
  });
});

describe("화면째 막는 곳 (SeasonGate)", () => {
  it.each(["/players", "/players/3/compare", "/admin/chart-stats/5", "/admin/dashboard"])("%s", async (path) => {
    enterSeasonMode(7);
    pathname = path;
    serve(seasonUser({ role: "ROOT" }));
    render(app(<p>지금 시즌 화면</p>));
    expect(await screen.findByText(/다음 시즌 기준은 준비 중입니다/)).toBeInTheDocument();
    expect(screen.queryByText("지금 시즌 화면")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "지금 시즌으로" }));
    expect(screen.getByText("지금 시즌 화면")).toBeInTheDocument();
  });

  it("곡·서열표처럼 레이팅과 무관한 화면은 그대로다", async () => {
    enterSeasonMode(7);
    pathname = "/songs";
    serve(seasonUser());
    render(app(<p>곡 화면</p>));
    await state("authenticated:on");
    expect(screen.getByText("곡 화면")).toBeInTheDocument();
  });
});

describe("모드의 설명서", () => {
  it("점수표와 규칙 설명이 다음 시즌 것으로 바뀌고, 아직 없는 기능의 설명에만 지금 시즌 표시가 붙는다", async () => {
    enterSeasonMode(7);
    serve(seasonUser());
    render(app(<GuidePage />));
    const table = await screen.findByRole("table", { name: /다음 시즌 레이팅 점수표/ });
    const row = within(table).getByRole("rowheader", { name: "6.0" }).closest("tr") as HTMLElement;
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual(["15", "162", "180", "195", "210", "228", "245"]);
    expect(within(row).getByText("195")).toHaveAttribute("data-tier", "IRIDESCENT");
    expect(screen.getByText(/플레이어 티어 최소 점수 ÷ 50/)).toBeInTheDocument();
    expect(screen.queryByText(/÷ 40/)).toBeNull();
    expect(screen.queryByText("참고: 달성률 1%의 점수")).toBeNull();
    expect(screen.getByRole("note")).toHaveTextContent("레이팅 설명도 다음 시즌 기준이고");
    // 요약과 고르는 방식: 15 + 10 + 25 = 50. 지금 시즌 규칙은 남지 않는다
    expect(screen.getByText("50보면")).toBeInTheDocument();
    expect(screen.getByText("단일 상위 15개, 복합(단일) 상위 10개, 그 외 속성 상위 25개를 더합니다.")).toBeInTheDocument();
    expect(screen.getByText("단일 상위 15곡, 복합(단일) 상위 10곡, 그 외 속성(복합·이중·삼중) 상위 25곡으로 산정합니다.")).toBeInTheDocument();
    expect(screen.getByText(/복합\(단일\)이 10곡을 넘어도/)).toBeInTheDocument();
    expect(screen.queryByText("40보면")).toBeNull();
    expect(screen.queryByText(/단일 속성 상위 15/)).toBeNull();
    // 점수 참고: 서버 NextSeasonRatingRules와 같은 숫자
    const ref = screen.getByRole("heading", { name: "참고: 달성률과 점수" }).parentElement as HTMLElement;
    expect(ref).toHaveTextContent("1%마다 3점씩 오릅니다.");
    expect(ref).toHaveTextContent("80%(S)에서 +3점, 87.5%(S+)에서 +3점, 95%(SS)에서 +2점");
    expect(ref).toHaveTextContent("73% 미만은 6점을 뺍니다.");
    expect(ref).toHaveTextContent("상수 20인 곡은 1%마다 3.2점입니다.");
    // 모드에서 쓸 수 없는 기능: 임계 안내, 레이팅 저장
    expect(screen.getAllByText("지금 시즌")).toHaveLength(2);
  });

  it("꺼져 있으면 지금 시즌 표와 참고가 그대로다", async () => {
    serve(null);
    render(app(<GuidePage />));
    await state("anonymous:off");
    expect(screen.getByRole("table", { name: /^레이팅 점수표/ })).toBeInTheDocument();
    expect(screen.getByText("참고: 달성률 1%의 점수")).toBeInTheDocument();
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.getByText("40보면")).toBeInTheDocument();
    expect(screen.queryByText("50보면")).toBeNull();
    expect(screen.queryByText("지금 시즌")).toBeNull();
    expect(called("/next-season-rating")).toBe(false);
  });
});

describe("새로고침 직후", () => {
  it("서버 그림과 첫 하이드레이션이 같아 경고가 없고, 로그인 확인 전까지 표시가 남는다", async () => {
    enterSeasonMode(7);
    serve(seasonUser());
    // 스크립트는 첫 그림 전에 돈다
    new Function(seasonInitScript)();
    expect(document.documentElement).toHaveAttribute(SEASON_PENDING_ATTR);
    const tree = app(<GuidePage />);
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = renderToString(tree);
    expect(container).toHaveTextContent("÷ 40"); // 서버는 모드를 모른다. 이 표는 CSS가 감춘다
    const onRecoverableError = vi.fn();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, tree, { onRecoverableError });
    });
    await waitFor(() => expect(container).toHaveTextContent("÷ 50"));
    expect(document.documentElement).not.toHaveAttribute(SEASON_PENDING_ATTR);
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
    act(() => root?.unmount());
    container.remove();
  });

  it("모드를 켜지 않은 탭에서는 스크립트가 아무것도 하지 않는다", () => {
    new Function(seasonInitScript)();
    expect(document.documentElement).not.toHaveAttribute(SEASON_PENDING_ATTR);
  });
});

describe("문구", () => {
  it("한국어와 일본어의 항목이 같고 자리표시(n)도 같다", () => {
    expect(Object.keys(ja.Season)).toEqual(Object.keys(ko.Season));
    const marks = (text: string) => (text.match(/\{\w+\}|<\/?\w+>/g) ?? []).sort();
    for (const [key, text] of Object.entries(ko.Season)) expect(marks(ja.Season[key as keyof typeof ja.Season]), key).toEqual(marks(text));
    expect(ja.Season.banner).toBe("次シーズンで表示中");
    expect(ja.Season.tableLegend).toContain("÷ 50");
  });
});
