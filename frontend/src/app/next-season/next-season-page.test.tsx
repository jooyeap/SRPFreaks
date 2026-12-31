import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NextSeasonPage from "@/app/next-season/page";
import { AuthProvider } from "@/components/AuthProvider";
import { actionKind, actionLabel, canUseTestFeatures, visibleTestFeatures } from "@/lib/admin";
import { clearAccessToken } from "@/lib/auth-token";
import { TEST_FEATURES } from "@/lib/test-features";
import { jaT } from "@/i18n/ja-translator";
import { koT } from "@/i18n/ko-translator";

vi.mock("next/navigation", () => ({
  usePathname: () => "/next-season",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/google", () => ({ loadGoogleIdentity: vi.fn(() => Promise.resolve({ disableAutoSelect: vi.fn() })) }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fetchMock = vi.fn<typeof fetch>();

/** 로그인 응답과 미리보기 응답을 주소로 나눠 준다. role이 null이면 비로그인이다. */
function serve(role: "USER" | "ADMIN" | null, tester = false) {
  fetchMock.mockImplementation((input) =>
    Promise.resolve(
      String(input).includes("/auth/refresh")
        ? role === null
          ? json({ code: "UNAUTHORIZED", message: "x" }, 401)
          : json({ accessToken: "t", tokenType: "Bearer", expiresIn: 900, user: { id: 1, email: "a@example.com", nickname: "a1", role, tester, createdAt: "2026-10-01T00:00:00Z" } })
        : json({ code: "FORBIDDEN", message: "권한이 없습니다." }, 403),
    ),
  );
}
const calledPreview = () => fetchMock.mock.calls.some(([input]) => String(input).includes("/next-season-rating"));
const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <NextSeasonPage />
      </AuthProvider>
    </QueryClientProvider>,
  );

describe("/next-season 화면의 문지기 (D132)", () => {
  beforeEach(() => {
    clearAccessToken();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("일반 유저는 권한 없음이고 미리보기를 요청하지 않는다", async () => {
    serve("USER");
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("권한이 없습니다.");
    expect(calledPreview()).toBe(false);
  });

  it("비로그인은 로그인 안내다", async () => {
    serve(null);
    renderPage();
    expect(await screen.findByText("시험 화면을 보려면 로그인해 주세요.")).toBeInTheDocument();
    expect(calledPreview()).toBe(false);
  });

  it("테스터와 ADMIN은 들어간다", async () => {
    for (const [role, tester] of [["USER", true], ["ADMIN", false]] as const) {
      clearAccessToken();
      fetchMock.mockReset();
      serve(role, tester);
      const { unmount } = renderPage();
      await waitFor(() => expect(calledPreview(), role).toBe(true));
      unmount();
    }
  });
});

describe("시험 기능 조건과 문구", () => {
  it("볼 수 있는 사람과 메뉴에 보이는 사람", () => {
    expect(canUseTestFeatures({ role: "USER", tester: true })).toBe(true);
    expect(canUseTestFeatures({ role: "ADMIN" })).toBe(true);
    expect(canUseTestFeatures({ role: "USER" })).toBe(false);
    expect(canUseTestFeatures(null)).toBe(false);
    expect(visibleTestFeatures({ role: "USER", tester: true })).toEqual(TEST_FEATURES);
    expect(visibleTestFeatures({ role: "ROOT", tester: true })).toEqual([]);
    expect(visibleTestFeatures(null)).toEqual([]);
  });

  it("감사 로그 이름과 분류, 두 언어의 안내 문구", () => {
    expect(actionLabel("TESTER_GRANT", koT)).toBe("테스터 지정");
    expect(actionLabel("TESTER_REVOKE", jaT)).toBe("テスターの解除");
    expect(actionKind("TESTER_GRANT")).toBe("users");
    expect(actionLabel("NEXT_SEASON_CHANGE_SAVE", koT)).toBe("다음 시즌 변경 저장");
    expect(actionKind("NEXT_SEASON_CHANGE_CANCEL")).toBe("table");
    expect(koT("NextSeason.lead")).toBe("테스터에게만 보이는 시험 화면입니다. 지금 레이팅에는 반영되지 않습니다.");
    expect(jaT("NextSeason.lead")).toBe("テスターだけに表示される試験画面です。今のレーティングには反映されません。");
    expect(jaT("Nav.testFeatures")).toBe("試験機能");
  });
});
