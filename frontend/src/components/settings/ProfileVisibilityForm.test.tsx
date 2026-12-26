import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/AuthProvider";
import { ProfileVisibilityForm } from "@/components/settings/ProfileVisibilityForm";
import type { UserResponse } from "@/lib/api-types";
import { clearAccessToken } from "@/lib/auth-token";

vi.mock("@/lib/google", () => ({ loadGoogleIdentity: vi.fn(() => Promise.resolve({ disableAutoSelect: vi.fn() })) }));

const BASE: UserResponse = {
  id: 1,
  email: "a@example.com",
  nickname: "たろう",
  role: "USER",
  profilePublic: false,
  rivalNotify: true,
  tierNotify: true,
  createdAt: "2026-10-01T00:00:00Z",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("ProfileVisibilityForm", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearAccessToken();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation((input, init) => {
      if (String(input).endsWith("/auth/refresh")) {
        return Promise.resolve(json({ accessToken: "t", tokenType: "Bearer", expiresIn: 900, user: BASE }));
      }
      if (init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { profilePublic: boolean };
        return Promise.resolve(json({ ...BASE, profilePublic: body.profilePublic }));
      }
      return Promise.resolve(json({}, 404));
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  function renderForm(user: UserResponse) {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <ProfileVisibilityForm user={user} />
        </AuthProvider>
      </QueryClientProvider>,
    );
  }
  const toggle = () => screen.getByRole("switch", { name: "레이팅 공개" });
  const patchCalls = () => fetchMock.mock.calls.filter((c) => c[1]?.method === "PATCH");

  it("기본은 비공개이고 글자로도 `비공개`를 보여 준다", () => {
    renderForm(BASE);
    expect(toggle()).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("비공개")).toBeInTheDocument();
  });

  it("켜면 공개 여부만 보내고(닉네임은 건드리지 않는다) 서버 응답으로 반영한다", async () => {
    renderForm(BASE);
    fireEvent.click(toggle());

    await waitFor(() => expect(patchCalls()).toHaveLength(1));
    const [url, init] = patchCalls()[0];
    expect(String(url)).toContain("/users/me/visibility");
    expect(JSON.parse(String(init?.body))).toEqual({ profilePublic: true }); // nickname 필드가 없어야 한다
  });

  it("공개 중이면 끌 수 있다", async () => {
    renderForm({ ...BASE, profilePublic: true });
    expect(toggle()).toHaveAttribute("aria-checked", "true");
    fireEvent.click(toggle());

    await waitFor(() => expect(patchCalls()).toHaveLength(1));
    expect(JSON.parse(String(patchCalls()[0][1]?.body))).toEqual({ profilePublic: false });
  });

  it("공개 범위는 켜기 전에도 펼쳐 볼 수 있고, `바뀐 점`은 공개 중일 때만 그 안에 있다", () => {
    const { unmount } = renderForm(BASE);
    const more = () => screen.getByRole("button", { name: "공개 범위 보기" });
    expect(screen.getByText("유저 목록에 내 레이팅과 기록을 공개합니다.")).toBeVisible();
    expect(more()).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(/^공개하면 다른 사용자/)).not.toBeVisible();
    fireEvent.click(more());
    expect(more()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/^공개하면 다른 사용자/)).toBeVisible();
    expect(screen.queryByText(/^바뀐 점/)).toBeNull();
    expect(patchCalls()).toHaveLength(0); // 펼치기는 공개를 켜지 않는다
    unmount();

    renderForm({ ...BASE, profilePublic: true });
    expect(screen.getByText(/^바뀐 점/)).not.toBeVisible();
    fireEvent.click(more());
    expect(screen.getByText(/^바뀐 점/)).toBeVisible();
  });

  it("공개 범위 설명과 `바뀐 점` 안내는 글자 그대로 남아 있다", () => {
    renderForm({ ...BASE, profilePublic: true });
    expect(toggle()).toHaveAccessibleDescription(
      "공개하면 다른 사용자(로그인하지 않은 방문자 포함)에게 닉네임, 플레이어 티어, 총점이 유저 목록에 보이고, 누르면 레이팅 목록(곡명과 달성률)을 볼 수 있습니다. 이메일은 보이지 않습니다. 언제든 끌 수 있고, 끄면 바로 사라집니다. 공개하면 같은 티어 유저 통계에도 포함됩니다. 라이벌 기능이 생긴 뒤로, 로그인한 사용자는 비교 화면에서 내 곡별 기록(최고 달성률)도 볼 수 있고, 나를 라이벌로 등록할 수 있습니다.",
    );
    expect(
      screen.getByText("바뀐 점: 지금까지는 레이팅 목록만 공개됐습니다. 라이벌 기능이 생긴 뒤로 곡별 기록도 공개됩니다."),
    ).toBeInTheDocument();
  });

  it("닉네임이 없으면 켤 수 없고 안내한다", () => {
    renderForm({ ...BASE, nickname: null });
    expect(toggle()).toBeDisabled();
    expect(screen.getByText("닉네임을 먼저 설정해 주세요.")).toBeInTheDocument();
    fireEvent.click(toggle());
    expect(patchCalls()).toHaveLength(0);
  });

  it("서버가 거부하면 서버 문구를 보여 준다", async () => {
    fetchMock.mockImplementation((_input, init) =>
      Promise.resolve(
        init?.method === "PATCH"
          ? json({ code: "VALIDATION_ERROR", message: "요청 값을 확인해 주세요.", timestamp: "t" }, 400)
          : json({ accessToken: "t", tokenType: "Bearer", expiresIn: 900, user: BASE }),
      ),
    );
    renderForm(BASE);
    // 오류가 없으면 빈 자리도 없다
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(toggle());
    expect(await screen.findByRole("alert")).toHaveTextContent("요청 값을 확인해 주세요.");
    expect(toggle()).toHaveAccessibleDescription(/요청 값을 확인해 주세요\./);
  });
});
