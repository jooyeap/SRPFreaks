import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/components/AuthProvider";
import { SiteHeader } from "@/components/SiteHeader";
import { clearAccessToken } from "@/lib/auth-token";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/google", () => ({ loadGoogleIdentity: vi.fn(() => Promise.resolve({ disableAutoSelect: vi.fn() })) }));

describe("SiteHeader", () => {
  beforeEach(() => {
    clearAccessToken();
    pathname = "/";
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", { status: 401 })));
  });

  it("언어·테마 스위치는 lg 이상에서만 보인다 (lg 미만에서는 하단 더보기 시트가 맡는다)", () => {
    render(
      <AuthProvider>
        <SiteHeader />
      </AuthProvider>,
    );
    const wrapper = screen.getByRole("button", { name: "다크/라이트 테마 전환" }).parentElement as HTMLElement;
    expect(wrapper).toHaveClass("hidden", "lg:flex");
    expect(wrapper).toContainElement(screen.getByRole("button", { name: "언어를 日本語(으)로 바꾸기" }));
  });

  it("좁은 폭·큰 글꼴에서 헤더가 화면보다 넓어지지 않게 이름이 줄어들 수 있다 (D101)", () => {
    // 접힌 폴더블(280~344px)에서 글꼴을 키우면 이름 + 검색 + 알림이 한 줄에 못 들어가 페이지 전체가 오른쪽으로 밀렸다.
    // jsdom은 배치를 재지 못해서 클래스 규칙으로 지킨다(이름: 줄어들 수 있음, 오른쪽 묶음: 줄어들지 않음).
    render(
      <AuthProvider>
        <SiteHeader />
      </AuthProvider>,
    );
    const brand = screen.getByRole("link", { name: "SRPFreaks" });
    expect(brand).toHaveClass("min-w-0", "truncate");
    expect(screen.getByRole("button", { name: "다크/라이트 테마 전환" }).closest("div.ml-auto")).toHaveClass("shrink-0");
  });

  it("1024px 근처에서 로그아웃 버튼과 검색칸이 겹치지 않게, 검색칸과 이름만 줄어든다", async () => {
    // 일본어 1024px에서 `ログアウト`가 자기 칸 밖으로 밀려 검색칸과 겹쳤다.
    // jsdom은 배치를 재지 못해서 줄어드는 순서를 클래스 규칙으로 지킨다.
    const user = { id: 1, email: "a@example.com", nickname: "가나다라마바사아자차카타", role: "ADMIN", createdAt: "2026-10-01T00:00:00Z" };
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockImplementation((input) =>
      Promise.resolve(
        String(input).endsWith("/auth/refresh")
          ? new Response(JSON.stringify({ accessToken: "t", tokenType: "Bearer", expiresIn: 900, user }), { status: 200, headers: { "Content-Type": "application/json" } })
          : new Response("{}", { status: 404 }),
      ),
    ));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthProvider>
          <SiteHeader />
        </AuthProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("button", { name: "로그아웃" })).toHaveClass("shrink-0");
    expect(screen.getByText(user.nickname).closest("a")).toHaveClass("truncate", "lg:max-w-[6rem]", "xl:max-w-[10rem]");
    expect(screen.getByRole("button", { name: "곡 검색" })).toHaveClass("lg:shrink-[99999]", "lg:min-w-11");
    // 메뉴 항목과 순서는 그대로 두고 좌우 여백만 줄인다
    const links = within(screen.getByRole("navigation", { name: "주요 메뉴" })).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["홈", "곡", "유저", "공지", "건의", "설명서", "관리", "마이페이지"]);
    links.forEach((link) => expect(link).toHaveClass("px-2", "xl:px-3"));
  });

  // 곡 검색은 헤더가 직접 그린다(포털 자리 없음, D107). 로그인 전·홈이 아닌 화면에서도 같은 자리에 있다
  it("홈이 아닌 화면·로그인 전에도 알림 종 왼쪽에 곡 검색 버튼이 있고, 누르면 검색 창이 열린다", async () => {
    pathname = "/table";
    const { container } = render(
      <AuthProvider>
        <QueryClientProvider client={new QueryClient()}>
          <SiteHeader />
        </QueryClientProvider>
      </AuthProvider>,
    );
    const button = screen.getByRole("button", { name: "곡 검색" });
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    // 오른쪽 묶음 안(알림 종 자리 왼쪽)에 있다
    expect(button.closest("div.ml-auto")).toHaveClass("shrink-0");
    expect(container.querySelector("#header-search-slot, #header-home-search-slot")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(button);
    expect(await screen.findByRole("dialog", { name: "곡 검색" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "곡 검색" })).toHaveFocus();
  });
});
