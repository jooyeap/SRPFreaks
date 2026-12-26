import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/AuthProvider";
import { applyTheme } from "@/components/ThemeToggle";
import { clearAccessToken } from "@/lib/auth-token";
import { setJacketData } from "@/lib/jackets";
import SettingsPage from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), refresh: vi.fn() }), usePathname: () => "/settings", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/google", () => ({ loadGoogleIdentity: vi.fn(() => Promise.resolve({ disableAutoSelect: vi.fn() })) }));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("설정 화면", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    clearAccessToken();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const renderPage = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <SettingsPage />
        </AuthProvider>
      </QueryClientProvider>,
    );

  it("로그인했으면 프로필 카드, 로그아웃, 탈퇴 화면으로 가는 링크를 보여 준다", async () => {
    fetchMock.mockResolvedValueOnce(
      json({
        accessToken: "t",
        tokenType: "Bearer",
        expiresIn: 900,
        user: { id: 1, email: "a@example.com", nickname: null, role: "USER", createdAt: "2026-10-01T00:00:00Z" },
      }),
    );
    renderPage();
    expect(await screen.findByText("a@example.com")).toBeInTheDocument();
    expect(screen.getByText("Google")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "닉네임 수정" })).toBeInTheDocument();
    expect(screen.getByText("비밀번호는 저장하지 않습니다. 로그인은 Google 계정으로만 합니다.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "로그아웃" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "회원 탈퇴" })).toHaveAttribute("href", "/settings/withdraw");
    // 역할은 관리 권한이 있는 사람에게만 보인다
    expect(screen.queryByText("역할")).toBeNull();
    expect(screen.queryByText("USER")).toBeNull();
  });

  describe("켜고 끄는 설정 카드", () => {
    const login = () =>
      json({
        accessToken: "t",
        tokenType: "Bearer",
        expiresIn: 900,
        user: { id: 1, email: "a@example.com", nickname: "tester", role: "USER", profilePublic: true, rivalNotify: true, tierNotify: true, createdAt: "2026-10-01T00:00:00Z" },
      });
    function serve(jackets: boolean, patch: () => Response = () => json({}, 404)) {
      fetchMock.mockImplementation((input, init) => {
        const url = String(input);
        if (init?.method === "PATCH") return Promise.resolve(patch());
        if (url.endsWith("/auth/refresh")) return Promise.resolve(login());
        return Promise.resolve(json({}, 404));
      });
      setJacketData({ enabled: jackets, jackets: {} }); // 실제로는 Providers의 JacketsLoader가 넣는다
    }
    afterEach(() => setJacketData(null));

    it("서버에 저장되는 스위치 3개가 카드 하나에 순서대로 있고, 재킷 표시는 따로 있다", async () => {
      serve(true);
      renderPage();
      await screen.findByRole("switch", { name: "재킷 표시" });
      const card = within(screen.getByTestId("settings-switches"));
      const names = ["레이팅 공개", "라이벌 알림", "서열표 변경 알림"];
      expect(card.getAllByRole("heading").map((h) => h.textContent)).toEqual(names);
      const switches = card.getAllByRole("switch");
      expect(switches).toHaveLength(3);
      switches.forEach((s, i) => expect(s).toHaveAccessibleName(names[i]));
      expect(within(screen.getByTestId("settings-jacket")).getByRole("switch", { name: "재킷 표시" })).toHaveAccessibleDescription(
        "이 기기에만 적용됩니다.",
      );
      // 비어 있는 오류 자리를 두지 않는다
      expect(card.queryByRole("alert")).toBeNull();
    });

    it("재킷 기능이 꺼져 있으면 재킷 카드가 비어 숨는다", async () => {
      serve(false);
      renderPage();
      await screen.findByText("a@example.com");
      expect(within(screen.getByTestId("settings-switches")).getAllByRole("switch")).toHaveLength(3);
      // 빈 테두리가 남지 않도록 카드째 숨긴다(empty:hidden)
      expect(screen.getByTestId("settings-jacket")).toBeEmptyDOMElement();
      expect(screen.getByTestId("settings-jacket")).toHaveClass("empty:hidden");
    });

    it("알림 설명은 화면에서 빼고 스위치 설명으로만 읽힌다", async () => {
      serve(false);
      renderPage();
      const rival = "서로 라이벌로 등록한 사람이 내 기록을 역전하면 알려 드립니다.";
      expect(await screen.findByRole("switch", { name: "라이벌 알림" })).toHaveAccessibleDescription(rival);
      expect(screen.getByText(rival)).toHaveClass("sr-only");
      const tier = screen.getByRole("switch", { name: "서열표 변경 알림" });
      expect(tier).toHaveAccessibleDescription(/켠 뒤의 변경부터 알려 드립니다\./);
    });

    it("저장에 실패하면 누른 줄 안에만 오류가 나타난다", async () => {
      serve(true, () => json({ code: "VALIDATION_ERROR", message: "요청 값을 확인해 주세요.", timestamp: "t" }, 400));
      renderPage();
      fireEvent.click(await screen.findByRole("switch", { name: "라이벌 알림" }));
      const alert = await within(screen.getByTestId("settings-switches")).findByRole("alert");
      expect(alert).toHaveTextContent("요청 값을 확인해 주세요.");
      expect(alert.parentElement).toContainElement(screen.getByRole("switch", { name: "라이벌 알림" }));
      expect(alert.parentElement).not.toContainElement(screen.getByRole("switch", { name: "서열표 변경 알림" }));
    });
  });

  describe("프로필 카드의 닉네임 수정", () => {
    const base = { id: 1, email: "a@example.com", nickname: "tester" as string | null, role: "USER", profilePublic: false, rivalNotify: true, tierNotify: true, createdAt: "2026-10-01T00:00:00Z" };
    function serve(nickname: string | null, patch: (next: string | null) => Response = (next) => json({ ...base, nickname: next })) {
      fetchMock.mockImplementation((input, init) => {
        if (init?.method === "PATCH") {
          return Promise.resolve(patch((JSON.parse(String(init.body)) as { nickname: string | null }).nickname));
        }
        if (String(input).endsWith("/auth/refresh")) {
          return Promise.resolve(json({ accessToken: "t", tokenType: "Bearer", expiresIn: 900, user: { ...base, nickname } }));
        }
        return Promise.resolve(json({}, 404));
      });
    }
    const editButton = () => screen.getByRole("button", { name: "닉네임 수정" });

    it("누르면 폼이 펼쳐져 입력칸에 초점이 가고, 취소하면 접히고 초점이 버튼으로 돌아온다", async () => {
      serve("tester");
      renderPage();
      expect(await screen.findByText("tester")).toBeInTheDocument();
      expect(screen.queryByLabelText("닉네임")).toBeNull();
      expect(editButton()).toHaveAttribute("aria-expanded", "false");

      fireEvent.click(editButton());
      expect(editButton()).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByLabelText("닉네임")).toHaveValue("tester");
      await waitFor(() => expect(screen.getByLabelText("닉네임")).toHaveFocus());

      fireEvent.click(screen.getByRole("button", { name: "취소" }));
      expect(screen.queryByLabelText("닉네임")).toBeNull();
      expect(editButton()).toHaveFocus();
      expect(fetchMock.mock.calls.some((c) => c[1]?.method === "PATCH")).toBe(false);
    });

    it("저장하면 이름이 바뀌고 접히며 초점이 버튼으로 돌아온다", async () => {
      serve("tester");
      renderPage();
      await screen.findByText("tester");
      fireEvent.click(editButton());
      fireEvent.change(screen.getByLabelText("닉네임"), { target: { value: "newname" } });
      fireEvent.click(screen.getByRole("button", { name: "저장" }));
      expect(await screen.findByText("newname")).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByLabelText("닉네임")).toBeNull());
      expect(editButton()).toHaveFocus();
    });

    it("저장에 실패하면 펼친 채로 오류를 보여 준다", async () => {
      serve("tester", () => json({ code: "VALIDATION_ERROR", message: "요청 값을 확인해 주세요.", timestamp: "t" }, 400));
      renderPage();
      await screen.findByText("tester");
      fireEvent.click(editButton());
      fireEvent.click(screen.getByRole("button", { name: "저장" }));
      expect(await screen.findByText("요청 값을 확인해 주세요.")).toBeInTheDocument();
      expect(screen.getByLabelText("닉네임")).toBeInTheDocument();
    });

    it("닉네임이 없으면 이메일이 이름 자리에 한 번만 보인다", async () => {
      serve(null);
      renderPage();
      expect(await screen.findAllByText("a@example.com")).toHaveLength(1);
    });
  });

  it("테마와 언어를 바로 바꿀 수 있고, 헤더 스위치로 바꿔도 눌림 표시가 따라온다", async () => {
    document.documentElement.setAttribute("data-theme", "dark");
    fetchMock.mockResolvedValueOnce(
      json({
        accessToken: "t",
        tokenType: "Bearer",
        expiresIn: 900,
        user: { id: 1, email: "a@example.com", nickname: null, role: "USER", createdAt: "2026-10-01T00:00:00Z" },
      }),
    );
    renderPage();
    const theme = within(await screen.findByRole("group", { name: "화면 테마" }));
    fireEvent.click(theme.getByRole("button", { name: "라이트" }));
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    // 막 그려진 직후에는 테마 구독이 아직 붙기 전일 수 있다. 붙을 때 값을 다시 읽으므로 그때까지 기다린다
    await waitFor(() =>
      expect(theme.getByRole("button", { name: "라이트" })).toHaveAttribute("aria-pressed", "true"),
    );

    act(() => applyTheme("dark")); // 헤더의 ThemeToggle이 부르는 함수
    expect(theme.getByRole("button", { name: "다크" })).toHaveAttribute("aria-pressed", "true");

    const language = within(screen.getByRole("group", { name: "언어" }));
    expect(language.getByRole("button", { name: "한국어" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(language.getByRole("button", { name: "日本語" }));
    expect(document.cookie).toContain("srp.locale=ja");
    document.cookie = "srp.locale=; Path=/; Max-Age=0";
    document.documentElement.removeAttribute("data-theme");
  });

  it("데스크톱은 폭 760px까지 넓어지고 모바일은 448px 한 열이다", async () => {
    fetchMock.mockResolvedValueOnce(
      json({
        accessToken: "t",
        tokenType: "Bearer",
        expiresIn: 900,
        user: { id: 1, email: "a@example.com", nickname: null, role: "USER", createdAt: "2026-10-01T00:00:00Z" },
      }),
    );
    renderPage();
    await screen.findByText("a@example.com");
    const page = screen.getByRole("heading", { name: "설정", level: 1 }).parentElement!;
    expect(page).toHaveClass("max-w-md", "md:max-w-[760px]");
  });

  it("ROOT에게는 역할이 보이고, 가져오기 카드는 없다", async () => {
    fetchMock.mockResolvedValueOnce(
      json({
        accessToken: "t",
        tokenType: "Bearer",
        expiresIn: 900,
        user: { id: 1, email: "root@example.com", nickname: null, role: "ROOT", createdAt: "2026-10-01T00:00:00Z" },
      }),
    );
    renderPage();
    expect(await screen.findByText("역할")).toBeInTheDocument();
    expect(screen.getByText("ROOT")).toBeInTheDocument();
    expect(document.querySelector('a[href="/import"]')).toBeNull();
  });

  it("로그인하지 않았으면 로그인 링크만 보여 준다", async () => {
    fetchMock.mockResolvedValueOnce(json({ code: "UNAUTHORIZED", message: "로그인이 필요합니다." }, 401));
    renderPage();
    expect(await screen.findByRole("link", { name: "로그인" })).toHaveAttribute("href", "/login?next=%2Fsettings");
    expect(screen.queryByRole("link", { name: "회원 탈퇴" })).toBeNull();
  });

  it("역할은 ADMIN·ROOT에게만 보이고, 관리 링크는 누구에게도 없다(메뉴에 있다)", async () => {
    const login = (role: string) =>
      fetchMock.mockResolvedValueOnce(
        json({
          accessToken: "t",
          tokenType: "Bearer",
          expiresIn: 900,
          user: { id: 1, email: "a@example.com", nickname: null, role, createdAt: "2026-10-01T00:00:00Z" },
        }),
      );
    login("ROOT");
    const { unmount } = renderPage();
    expect(await screen.findByText("ROOT")).toBeInTheDocument();
    expect(document.querySelector('a[href="/admin"]')).toBeNull();
    unmount();

    clearAccessToken();
    login("ADMIN");
    const second = renderPage();
    expect(await screen.findByText("ADMIN")).toBeInTheDocument();
    expect(document.querySelector('a[href="/admin"]')).toBeNull();
    second.unmount();

    clearAccessToken();
    login("USER");
    renderPage();
    await screen.findByText("a@example.com");
    expect(screen.queryByText("역할")).toBeNull();
    expect(document.querySelector('a[href="/admin"]')).toBeNull();
  });
});
