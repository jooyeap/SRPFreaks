import { fireEvent, render as rtlRender, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/AuthProvider";
import { clearAccessToken } from "@/lib/auth-token";
import { moreColumns } from "@/lib/nav";
import { SONG_TAB_KEY, resetSongTabForTest } from "@/lib/song-tab";
import { MobileTabBar } from "@/components/MobileTabBar";

let pathname = "/";
const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ refresh: refreshMock }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/google", () => ({ loadGoogleIdentity: vi.fn(() => Promise.resolve({ disableAutoSelect: vi.fn() })) }));

const fetchMock = vi.fn<typeof fetch>();
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
const authAs = (role: "USER" | "ADMIN", tester = false) => ({
  accessToken: "t",
  tokenType: "Bearer",
  expiresIn: 900,
  user: { id: 1, email: "a@example.com", nickname: "たろう", role, profilePublic: false, rivalNotify: true, tierNotify: true, tester, createdAt: "2026-10-01T00:00:00Z" },
});

// 더보기 시트의 관리·로그인/로그아웃 줄이 로그인 상태를 읽으므로 AuthProvider 안에서 그린다
function render(ui: ReactElement) {
  return rtlRender(<AuthProvider>{ui}</AuthProvider>);
}

describe("MobileTabBar", () => {
  beforeEach(() => {
    pathname = "/";
    refreshMock.mockReset();
    clearAccessToken();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(json({}, 401)); // 기본은 로그인 전
    vi.stubGlobal("fetch", fetchMock);
    localStorage.removeItem(SONG_TAB_KEY);
    resetSongTabForTest();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("홈 · 곡 · 마이 링크와 더보기 버튼이 순서대로 있다", () => {
    render(<MobileTabBar />);
    const nav = screen.getByRole("navigation", { name: "하단 메뉴" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/", "/table", "/me"]);
    expect(links.map((link) => link.textContent)).toEqual(["홈", "곡", "마이"]);
    expect(within(nav).getByRole("link", { name: "마이페이지" })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "더보기" })).toHaveAttribute("aria-expanded", "false");
  });

  it("선택 지시선은 현재 칸(폭 1/4)으로 translateX 이동하고, 선택이 없으면 투명하다 (D82)", () => {
    pathname = "/me";
    const { rerender } = render(<MobileTabBar />);
    const bar = screen.getByTestId("tabbar-indicator");
    expect(bar).toHaveAttribute("aria-hidden", "true");
    expect(bar).toHaveClass("motion-indicator", "pointer-events-none");
    expect(bar.style.width).toBe("25%");
    expect(bar.style.transform).toBe("translateX(200%)");
    expect(bar.style.opacity).toBe("1");
    pathname = "/songs";
    rerender(<AuthProvider><MobileTabBar /></AuthProvider>);
    expect(screen.getByTestId("tabbar-indicator").style.transform).toBe("translateX(100%)");
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    expect(screen.getByTestId("tabbar-indicator").style.transform).toBe("translateX(300%)");
    pathname = "/notices";
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    expect(screen.getByTestId("tabbar-indicator").style.opacity).toBe("0");
  });

  it("lg 이상에서는 숨기고(lg:hidden) 화면 아래에 고정된다", () => {
    render(<MobileTabBar />);
    const nav = screen.getByRole("navigation", { name: "하단 메뉴" });
    expect(nav).toHaveClass("fixed", "bottom-0", "lg:hidden");
  });

  it("아이콘은 장식이라 화면 읽기 프로그램에 숨긴다", () => {
    render(<MobileTabBar />);
    for (const link of screen.getAllByRole("link")) {
      expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("서열표 화면에서 곡 탭만 aria-current와 굵은 글자로 강조한다", () => {
    pathname = "/table/6.7";
    render(<MobileTabBar />);
    expect(screen.getByRole("link", { name: "곡" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "곡" })).toHaveClass("font-bold");
    expect(screen.getByRole("link", { name: "홈" })).not.toHaveAttribute("aria-current");
  });

  it("곡 목록·곡 상세 화면에서도 곡 탭이 강조된다", () => {
    pathname = "/songs/12";
    render(<MobileTabBar />);
    expect(screen.getByRole("link", { name: "곡" })).toHaveAttribute("aria-current", "page");
  });

  it("홈 탭은 홈에서만 강조된다", () => {
    pathname = "/songs";
    render(<MobileTabBar />);
    expect(screen.getByRole("link", { name: "홈" })).not.toHaveAttribute("aria-current");
  });

  it("더보기를 누르면 시트가 열리고 가져오기·공지·유저·건의·설명서·설정 링크가 보인다", () => {
    render(<MobileTabBar />);
    expect(screen.queryByRole("region", { name: "더보기" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));

    const sheet = screen.getByRole("region", { name: "더보기" });
    const links = within(sheet).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/settings",
      "/import",
      "/notices",
      "/players",
      "/suggestions",
      "/guide",
    ]);
    // 큰 버튼이 강조를 대신하므로 배지는 없다
    expect(within(sheet).queryByText("추천")).toBeNull();
    expect(screen.getByRole("button", { name: "더보기" })).toHaveAttribute("aria-expanded", "true");
  });

  it("둥근 아이콘 줄은 공지·유저·건의·설명서 4칸이고, 설정과 가져오기는 줄 밖에 있다", () => {
    render(<MobileTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const sheet = screen.getByRole("region", { name: "더보기" });
    const list = within(sheet).getByRole("list");
    expect(within(list).getAllByRole("link").map((link) => link.textContent)).toEqual(["공지", "유저", "건의", "설명서"]);
    expect(list.style.gridTemplateColumns).toBe("repeat(4, minmax(0, 1fr))");
    expect(list).not.toContainElement(within(sheet).getByRole("link", { name: "설정" }));
    expect(within(sheet).getByRole("link", { name: "설정" })).toHaveClass("min-h-11");
    expect(list).not.toContainElement(within(sheet).getByRole("link", { name: "최근 플레이 가져오기" }));
  });

  it.each([
    ["/notices/3", "공지"],
    ["/settings", "설정"],
    ["/import", "최근 플레이 가져오기"],
  ])("%s 화면에서는 시트의 %s만 aria-current와 굵은 글자·밑줄로 표시한다", (path, name) => {
    pathname = path;
    render(<MobileTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const links = within(screen.getByRole("region", { name: "더보기" })).getAllByRole("link");
    const current = links.filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent?.replace("›", ""))).toEqual([name]);
    expect(within(current[0]).getByText(name)).toHaveClass("font-bold", "underline");
  });

  it.each([
    [4, 4],
    [5, 5],
    [6, 3],
    [7, 4],
    [8, 4],
  ])("아이콘 %i개는 한 줄에 %i칸이다 (5개까지 한 줄, 6 = 3+3, 7 = 4+3, 8 = 4+4)", (count, columns) => {
    expect(moreColumns(count)).toBe(columns);
  });

  it("비로그인 시트: 아이콘 줄에 테마·언어가 없고, 로그인은 머리줄에, 설정 띠는 문구 위에 있다", async () => {
    render(<MobileTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const sheet = screen.getByRole("region", { name: "더보기" });
    const login = await within(sheet).findByRole("link", { name: "로그인" });
    expect(login).toHaveClass("min-h-11");
    expect(login.parentElement?.parentElement).toContainElement(within(sheet).getByRole("heading", { name: "더보기" }));
    expect(within(within(sheet).getByRole("list")).queryByRole("group")).toBeNull();
    const strip = within(sheet).getByRole("group", { name: "화면 테마" }).parentElement as HTMLElement;
    const note = within(sheet).getByText("KONAMI와 무관", { exact: false });
    expect(login.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(strip.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(sheet).getByRole("group", { name: "언어" })).toBeInTheDocument();
  });

  it("로그인 시트: 로그아웃은 머리줄에, 문구 위에 같은 설정 띠가 있다", async () => {
    fetchMock.mockResolvedValueOnce(json(authAs("USER")));
    render(<MobileTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const sheet = screen.getByRole("region", { name: "더보기" });
    const logout = await within(sheet).findByRole("button", { name: "로그아웃" });
    expect(logout).toHaveClass("min-h-11");
    expect(logout.parentElement?.parentElement).toContainElement(within(sheet).getByRole("heading", { name: "더보기" }));
    const strip = within(sheet).getByRole("group", { name: "화면 테마" }).parentElement as HTMLElement;
    const note = within(sheet).getByText("KONAMI와 무관", { exact: false });
    expect(logout.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(strip.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(sheet).getByRole("group", { name: "언어" })).toBeInTheDocument();
  });

  it("설정 띠의 테마 버튼을 누르면 바로 적용·저장되고 aria-pressed가 바뀐다", () => {
    document.documentElement.setAttribute("data-theme", "dark");
    render(<MobileTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const group = within(screen.getByRole("group", { name: "화면 테마" }));
    expect(group.getByRole("button", { name: "다크" })).toHaveAttribute("aria-pressed", "true");
    expect(group.getByRole("button", { name: "라이트" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(group.getByRole("button", { name: "라이트" }));

    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(localStorage.getItem("srpfreaks-theme")).toBe("light");
    expect(group.getByRole("button", { name: "라이트" })).toHaveAttribute("aria-pressed", "true");
    expect(group.getByRole("button", { name: "다크" })).toHaveAttribute("aria-pressed", "false");
    document.documentElement.removeAttribute("data-theme");
  });

  it("설정 띠 크기: 보이는 높이 40px · 글자 13px, 눌리는 영역 44px. 라벨은 읽는 이름으로만 남는다 (2026-12-26)", () => {
    render(<MobileTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    for (const name of ["화면 테마", "언어"]) {
      const group = screen.getByRole("group", { name });
      expect(within(group).queryByText(name)).toBeNull();
      // 분할 버튼 상자 40px, 둥근 모서리가 잘리지 않도록 overflow-hidden은 쓰지 않는다
      const box = group.querySelector("button")?.parentElement as HTMLElement;
      expect(box).toHaveClass("h-10");
      expect(box).not.toHaveClass("overflow-hidden");
      for (const button of within(group).getAllByRole("button")) {
        expect(button).toHaveClass("h-full", "text-[13px]", "before:-inset-y-[3px]"); // 테두리 안쪽 38 + 3 + 3 = 44px
      }
    }
  });

  it("설정 띠 360px: 두 칸이 같은 폭으로 나뉘고 글자는 줄바꿈하지 않는다 (한국어·일본어 표기 포함)", () => {
    render(<MobileTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const strip = screen.getByRole("group", { name: "화면 테마" }).parentElement as HTMLElement;
    expect(strip).toHaveClass("grid-cols-2");
    for (const name of ["화면 테마", "언어"]) {
      const group = screen.getByRole("group", { name });
      expect(group).toHaveClass("min-w-0");
      for (const button of within(group).getAllByRole("button")) {
        expect(button).toHaveClass("whitespace-nowrap", "flex-1");
      }
    }
    // 가장 긴 표기(日本語 · 한국어)도 한 칸 160px 안의 절반(약 80px)에 13px 글자로 들어가는 길이다
    expect(["한국어", "日本語", "라이트", "다크"].every((text) => text.length <= 3)).toBe(true);
  });

  it("설정 띠의 언어 버튼은 쿠키에 저장하고 화면을 새로 받아 온다 (현재 언어는 눌림 표시)", () => {
    render(<MobileTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const group = within(screen.getByRole("group", { name: "언어" }));
    expect(group.getByRole("button", { name: "한국어" })).toHaveAttribute("aria-pressed", "true");
    expect(group.getByRole("button", { name: "日本語" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(group.getByRole("button", { name: "한국어" }));
    expect(document.cookie).not.toContain("srp.locale=ja");
    expect(refreshMock).not.toHaveBeenCalled();

    fireEvent.click(group.getByRole("button", { name: "日本語" }));
    expect(document.cookie).toContain("srp.locale=ja");
    expect(refreshMock).toHaveBeenCalledTimes(1);
    document.cookie = "srp.locale=; Path=/; Max-Age=0";
  });

  it("시트는 Esc, 바깥 누르기, 링크 누르기, 더보기 다시 누르기로 닫힌다", () => {
    const { container } = render(<MobileTabBar />);
    const more = () => screen.getByRole("button", { name: "더보기" });

    fireEvent.click(more());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "더보기" })).toBeNull();

    fireEvent.click(more());
    fireEvent.click(container.querySelector("[aria-hidden='true'].bg-black\\/55") as Element);
    expect(screen.queryByRole("region", { name: "더보기" })).toBeNull();

    fireEvent.click(more());
    fireEvent.click(screen.getByRole("link", { name: "공지" }));
    expect(screen.queryByRole("region", { name: "더보기" })).toBeNull();

    fireEvent.click(more());
    fireEvent.click(more());
    expect(screen.queryByRole("region", { name: "더보기" })).toBeNull();
  });

  it("곡 탭은 마지막으로 본 탭(곡 목록)으로 들어간다", () => {
    localStorage.setItem(SONG_TAB_KEY, "songs");
    resetSongTabForTest();
    render(<MobileTabBar />);
    expect(screen.getByRole("link", { name: "곡" })).toHaveAttribute("href", "/songs");
  });

  it("로그인 전에는 시트에 로그인 링크가 있고 관리·로그아웃은 없다", async () => {
    render(<MobileTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const sheet = screen.getByRole("region", { name: "더보기" });
    expect(await within(sheet).findByRole("link", { name: "로그인" })).toHaveAttribute("href", "/login");
    expect(within(sheet).queryByRole("link", { name: "관리" })).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "로그아웃" })).toBeNull();
  });

  it("USER는 시트에 로그아웃만 보이고 관리는 보이지 않는다", async () => {
    fetchMock.mockResolvedValueOnce(json(authAs("USER")));
    render(<MobileTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const sheet = screen.getByRole("region", { name: "더보기" });
    expect(await within(sheet).findByRole("button", { name: "로그아웃" })).toBeInTheDocument();
    expect(within(sheet).queryByRole("link", { name: "관리" })).toBeNull();
  });

  it("ADMIN은 시트에서 관리 링크를 보고, 누르면 시트가 닫힌다", async () => {
    fetchMock.mockResolvedValueOnce(json(authAs("ADMIN")));
    render(<MobileTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const admin = await screen.findByRole("link", { name: "관리" });
    expect(admin).toHaveAttribute("href", "/admin");
    const list = within(screen.getByRole("region", { name: "더보기" })).getByRole("list");
    expect(list).toContainElement(admin);
    expect(list.style.gridTemplateColumns).toBe("repeat(5, minmax(0, 1fr))");
    fireEvent.click(admin);
    expect(screen.queryByRole("region", { name: "더보기" })).toBeNull();
  });

  it("로그아웃을 누르면 시트가 닫히고 로그아웃을 요청한다", async () => {
    fetchMock.mockResolvedValueOnce(json(authAs("USER")));
    render(<MobileTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    fireEvent.click(await screen.findByRole("button", { name: "로그아웃" }));
    expect(screen.queryByRole("region", { name: "더보기" })).toBeNull();
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/auth/logout"))).toBe(true));
  });
  it("더보기 시트가 열려 있을 때 뒤로 가기를 누르면 시트만 닫히고 주소는 그대로다", async () => {
    window.history.replaceState(null, "", "/me");
    render(<MobileTabBar />);
    const nav = screen.getByRole("navigation", { name: "하단 메뉴" });
    fireEvent.click(within(nav).getByRole("button", { name: "더보기" }));
    expect(screen.getByRole("region", { name: "더보기" })).toBeInTheDocument();

    window.history.back();
    await waitFor(() => expect(screen.queryByRole("region", { name: "더보기" })).not.toBeInTheDocument());
    expect(window.location.pathname).toBe("/me");
  });

  it("시험 기능 묶음은 테스터에게만 보인다 (D132)", async () => {
    // [역할, 테스터 표시, 보이는가]. ADMIN은 관리 메뉴에 같은 항목이 있어 테스터여도 묶음을 숨긴다
    for (const [role, tester, shown] of [["USER", true, true], ["USER", false, false], ["ADMIN", false, false], ["ADMIN", true, false]] as const) {
      clearAccessToken();
      fetchMock.mockResolvedValue(json(authAs(role, tester)));
      const { unmount } = render(<MobileTabBar />);
      fireEvent.click(screen.getByRole("button", { name: "더보기" }));
      await screen.findByRole("button", { name: "로그아웃" });
      const group = screen.queryByRole("region", { name: "시험 기능" });
      expect(group !== null, `${role} ${tester}`).toBe(shown);
      if (group) {
        expect(within(group).getByRole("link", { name: "다음 시즌 미리보기" })).toHaveAttribute("href", "/next-season");
      }
      unmount();
    }
  });

  it("비로그인에게는 시험 기능 묶음이 없다", async () => {
    render(<MobileTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByText("시험 기능")).toBeNull();
  });
});
