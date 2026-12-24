import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/components/AuthProvider";
import { QueryCacheCleaner } from "@/components/QueryCacheCleaner";
import { setAuthLostHandler } from "@/lib/api";
import { clearAccessToken } from "@/lib/auth-token";
import { readDetailNav, rememberDetailNav } from "@/lib/detail-nav";
import { EMPTY_FILTERS } from "@/lib/difficulty-table";
import { DEFAULT_SORT } from "@/lib/table-sort";
import TablePage from "@/app/table/page";

// 서열표 페이지가 주소 쿼리(useSearchParams 등)를 읽으므로 라우터 훅을 가짜로 대신한다
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
  usePathname: () => "/table",
  useSearchParams: () => new URLSearchParams(),
}));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
const AUTH = {
  accessToken: "t",
  tokenType: "Bearer",
  expiresIn: 900,
  user: { id: 1, email: "a@example.com", nickname: null, role: "USER", createdAt: "2026-10-01T00:00:00Z" },
};

function LogoutButton() {
  const { logout } = useAuth();
  return <button onClick={() => void logout()}>logout</button>;
}

describe("QueryCacheCleaner", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    clearAccessToken();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setAuthLostHandler(null);
  });

  it("로그아웃하면 서버 데이터 캐시를 비운다", async () => {
    fetchMock.mockResolvedValueOnce(json(AUTH)); // 시작 복구
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 })); // 로그아웃
    const client = new QueryClient();
    client.setQueryData(["secret"], { mine: "내 기록" });
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <QueryCacheCleaner />
          <LogoutButton />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(client.getQueryData(["secret"])).toBeDefined()); // 로그인 중에는 유지
    fireEvent.click(screen.getByText("logout"));
    await waitFor(() => expect(client.getQueryData(["secret"])).toBeUndefined());
  });

  it("로그아웃하면 곡 상세 이전/다음이 쓰는 목록 조건 기억도 지운다", async () => {
    fetchMock.mockResolvedValueOnce(json(AUTH)); // 시작 복구
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 })); // 로그아웃
    rememberDetailNav({ source: "table", sort: DEFAULT_SORT, filters: EMPTY_FILTERS, current: 1 });
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <QueryCacheCleaner />
          <LogoutButton />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(readDetailNav()).not.toBeNull()); // 로그인 중에는 유지
    fireEvent.click(screen.getByText("logout"));
    await waitFor(() => expect(readDetailNav()).toBeNull());
  });
});

describe("서열표 페이지", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    clearAccessToken();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("로그인하지 않아도 서열표를 요청하고(D43), 로그인 안내 배너를 함께 보여 준다", async () => {
    fetchMock.mockResolvedValue(json({ code: "AUTH_FAILED", message: "x" }, 401)); // 시작 복구 실패(로그인 안 된 상태)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <TablePage />
        </AuthProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("link", { name: "로그인" })).toHaveAttribute("href", "/login?next=%2Ftable");
    // 예전에는 로그인 안내만 보이고 서열표를 요청하지 않았지만, 지금은 공개 조회라 서열표 API를 부른다
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/difficulty-tables"))).toBe(true));
  });
});
