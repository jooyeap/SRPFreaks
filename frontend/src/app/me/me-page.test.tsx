import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 마이페이지 주소(?tab=, ?view=)와 옛 주소(?tab=setlist, ?tab=analysis) 처리를 확인한다. 라우터와 로그인 상태는 가짜로 끼운다.
const nav = vi.hoisted(() => ({
  search: new URLSearchParams(""),
  replace: vi.fn<(href: string, options?: { scroll?: boolean }) => void>(),
  pathname: "/me",
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => nav.search,
  useRouter: () => ({ replace: nav.replace, push: vi.fn(), back: vi.fn() }),
  usePathname: () => nav.pathname,
}));
vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ status: "authenticated", user: { id: 1 } }),
  useOptionalUser: () => ({ id: 1 }),
}));

import MyPage from "@/app/me/page";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fetchMock = vi.fn<typeof fetch>();
/** 레이팅 화면이 탭까지 그려지게 하는 가장 작은 응답. 다른 요청은 실패로 둔다. */
const skill = {
  noteOption: "SUPER_RANDOM_PLUS", totalScore: 0, singleScore: 0, otherScore: 0,
  tier: { key: "WHITE", displayName: "White", minScore: 0, nextDisplayName: "Orange", nextMinScore: 1000 },
  singleLimit: 15, otherLimit: 25, single: [], other: [],
};
const serveSkill = () =>
  fetchMock.mockImplementation((input) => Promise.resolve(String(input).endsWith("/skills/me") ? json(skill) : json({ message: "no" }, 500)));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MyPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  nav.search = new URLSearchParams("");
  nav.replace.mockReset();
  fetchMock.mockReset();
  fetchMock.mockImplementation(() => Promise.resolve(json({ message: "no" }, 500)));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("마이페이지 주소", () => {
  it("쿼리가 없으면 레이팅 탭(내 레이팅)이 기본이고 주소를 바꾸지 않는다", () => {
    renderPage();
    expect(screen.getByRole("tab", { name: "레이팅" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "내 레이팅" })).toHaveAttribute("aria-current", "true");
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("옛 주소 ?tab=setlist는 리스트 탭으로 열고 ?tab=list로 replace 한다(기록을 쌓지 않고 스크롤을 유지)", async () => {
    nav.search = new URLSearchParams("tab=setlist");
    renderPage();
    expect(screen.getByRole("tab", { name: "리스트" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/me?tab=list", { scroll: false }));
  });

  it("옛 주소 ?tab=analysis는 레이팅 탭의 분석으로 열고 ?tab=rating&view=analysis로 replace 한다", async () => {
    nav.search = new URLSearchParams("tab=analysis");
    renderPage();
    expect(screen.getByRole("tab", { name: "레이팅" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "분석" })).toHaveAttribute("aria-current", "true");
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/me?tab=rating&view=analysis", { scroll: false }));
  });

  it("새 주소(?tab=rating&view=analysis, ?tab=list)는 그대로 열고 replace 하지 않는다", () => {
    nav.search = new URLSearchParams("tab=rating&view=analysis");
    const { unmount } = renderPage();
    expect(screen.getByRole("button", { name: "분석" })).toHaveAttribute("aria-current", "true");
    unmount();
    nav.search = new URLSearchParams("tab=list");
    renderPage();
    expect(screen.getByRole("tab", { name: "리스트" })).toHaveAttribute("aria-selected", "true");
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("알 수 없는 탭 값은 레이팅 탭으로 열고 주소는 그대로 둔다", () => {
    nav.search = new URLSearchParams("tab=zzz");
    renderPage();
    expect(screen.getByRole("tab", { name: "레이팅" })).toHaveAttribute("aria-selected", "true");
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("탭과 하위 전환을 누르면 replace(스크롤 유지)로 주소를 바꾼다", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "분석" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/me?tab=rating&view=analysis", { scroll: false });
    fireEvent.click(screen.getByRole("tab", { name: "리스트" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/me?tab=list", { scroll: false });
    fireEvent.click(screen.getByRole("tab", { name: "레이팅" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/me", { scroll: false });
  });

  it("`내 레이팅` 안의 탭을 누르면 ?tab=rating&sub= 로 replace 하고, 기본 탭이면 쿼리를 지운다", async () => {
    serveSkill();
    const first = renderPage();
    fireEvent.click(await screen.findByRole("tab", { name: "저장 내역" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/me?tab=rating&sub=history", { scroll: false });
    first.unmount();

    nav.search = new URLSearchParams("tab=rating&sub=history");
    renderPage();
    const list = await screen.findByRole("tablist", { name: "레이팅 보기" });
    fireEvent.click(within(list).getByRole("tab", { name: "레이팅" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/me", { scroll: false });
  });

  it.each([
    ["sub=candidates", "후보곡"],
    ["tab=rating&sub=history", "저장 내역"],
    ["tab=rating&sub=playResult", "플레이 결산"],
    ["tab=rating&sub=zzz", "레이팅"],
  ])("주소 ?%s로 열면(새로고침·뒤로 가기) `%s` 탭이 열려 있고 주소는 그대로 둔다", async (query, name) => {
    serveSkill();
    nav.search = new URLSearchParams(query);
    renderPage();
    const list = await screen.findByRole("tablist", { name: "레이팅 보기" });
    expect(within(list).getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("다른 상위 탭이나 분석으로 옮기면 `sub`를 지운다", async () => {
    serveSkill();
    nav.search = new URLSearchParams("tab=rating&sub=history");
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "분석" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/me?tab=rating&view=analysis", { scroll: false });
    fireEvent.click(screen.getByRole("tab", { name: "통계" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/me?tab=stats", { scroll: false });
  });
});
