import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage from "@/app/login/page";
import { LoginLink } from "@/components/LoginLink";

const nav = vi.hoisted(() => ({ replace: vi.fn(), pathname: "/", search: "", status: "anonymous" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ status: nav.status, user: null }) }));
vi.mock("@/components/GoogleLoginButton", () => ({ GoogleLoginButton: () => null }));

beforeEach(() => {
  nav.replace.mockClear();
  nav.status = "anonymous";
  nav.pathname = "/";
  nav.search = "";
});
afterEach(() => window.history.replaceState(null, "", "/"));

describe("로그인 뒤 돌아가기", () => {
  it("로그인하기 전에는 이동하지 않고, 로그인되면 보던 화면으로 간다", () => {
    window.history.replaceState(null, "", "/login?next=%2Fsongs%2F12%3Fchart%3D34");
    const { rerender } = render(<LoginPage />);
    expect(nav.replace).not.toHaveBeenCalled();

    nav.status = "authenticated";
    rerender(<LoginPage />);
    expect(nav.replace).toHaveBeenCalledExactlyOnceWith("/songs/12?chart=34");
  });

  it.each(["/login", "/login?next=%2F%2Fexample.com", "/login?next=%2Flogin"])("%s 에서는 홈으로 간다", (address) => {
    window.history.replaceState(null, "", address);
    nav.status = "authenticated";
    render(<LoginPage />);
    expect(nav.replace).toHaveBeenCalledExactlyOnceWith("/");
  });
});

describe("LoginLink", () => {
  it("지금 화면의 경로와 쿼리를 싣는다", () => {
    nav.pathname = "/me";
    nav.search = "tab=stats";
    render(<LoginLink>로그인</LoginLink>);
    expect(screen.getByRole("link", { name: "로그인" })).toHaveAttribute("href", "/login?next=%2Fme%3Ftab%3Dstats");
  });

  it("홈에서는 쿼리가 없다", () => {
    render(<LoginLink>로그인</LoginLink>);
    expect(screen.getByRole("link", { name: "로그인" })).toHaveAttribute("href", "/login");
  });
});
