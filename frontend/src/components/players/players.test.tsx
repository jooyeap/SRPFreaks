import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlayerDetailView } from "@/components/players/PlayerDetailView";
import { PlayerListView } from "@/components/players/PlayerListView";
import { resetPageSizeForTest } from "@/lib/page-size";
import { pageOfRank } from "@/lib/players";
import type { PageResponse, PlayerDetailResponse, PlayerSummaryResponse, SkillEntryResponse, SkillResponse } from "@/lib/api-types";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const tier = { key: "GOLD", displayName: "Gold", minScore: 5500, nextMinScore: 6000, nextDisplayName: "Platinum" };
function player(userId: number, rank: number, nickname: string, totalScore: number): PlayerSummaryResponse {
  return { userId, rank, nickname, tier, totalScore };
}
function pageOf(content: PlayerSummaryResponse[], over: Partial<PageResponse<PlayerSummaryResponse>> = {}) {
  return { content, page: 0, size: 20, totalElements: content.length, totalPages: 1, ...over };
}

function renderWith(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("PlayerListView", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("순위·닉네임·티어·총점을 보여 주고 줄은 상세로 가는 링크다", async () => {
    fetchMock.mockResolvedValue(json(pageOf([player(7, 1, "あか", 5842.6), player(3, 2, "あお", 120)])));
    renderWith(<PlayerListView viewerId={1} />);

    const list = await screen.findByRole("list", { name: "유저 목록" });
    const rows = within(list).getAllByRole("link");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveAttribute("href", "/players/7");
    expect(rows[0]).toHaveTextContent("1");
    expect(rows[0]).toHaveTextContent("あか");
    expect(rows[0]).toHaveTextContent("Gold");
    expect(rows[0]).toHaveTextContent("5842.60"); // 총점은 소수 둘째 자리까지
    expect(rows[1]).toHaveAttribute("href", "/players/3");
  });

  it("목록 위에 `공개 유저 N명 · 총점 순`과 동점 규칙 `?` 설명이 있다 (D98)", async () => {
    fetchMock.mockResolvedValue(json(pageOf([player(7, 1, "あか", 100), player(3, 2, "あお", 50)], { totalElements: 42, totalPages: 3 })));
    renderWith(<PlayerListView viewerId={1} />);

    expect(await screen.findByText("공개 유저 42명 · 총점 순")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "순위 기준 설명 보기" }));
    expect(await screen.findByText(/총점이 같으면 먼저 달성한 사람이 위/)).toBeInTheDocument();
  });

  it("같은 닉네임이 둘이어도 userId로 구분되는 서로 다른 링크가 된다", async () => {
    fetchMock.mockResolvedValue(json(pageOf([player(1, 1, "たろう", 10), player(2, 2, "たろう", 5)])));
    renderWith(<PlayerListView viewerId={99} />);
    const hrefs = (await screen.findAllByRole("link", { name: /たろう/ })).map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/players/1", "/players/2"]);
  });

  it("본인 줄은 상세가 아니라 마이페이지(/me)로 연결하고, 다른 유저는 상세로 연결한다", async () => {
    fetchMock.mockResolvedValue(json(pageOf([player(7, 1, "あか", 100), player(1, 2, "내닉네임", 50)])));
    renderWith(<PlayerListView viewerId={1} />);

    const list = await screen.findByRole("list", { name: "유저 목록" });
    const hrefs = within(list).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/players/7", "/me"]);
    // 내 줄에만 `나` 표시(글자로도 알 수 있게)
    const links = within(list).getAllByRole("link");
    expect(within(links[1]).getByText("나")).toBeInTheDocument();
    expect(within(links[0]).queryByText("나")).toBeNull();
  });

  it("공개한 유저가 없으면 안내 문구를 보여 준다", async () => {
    fetchMock.mockResolvedValue(json(pageOf([], { totalElements: 0, totalPages: 0 })));
    renderWith(<PlayerListView viewerId={1} />);
    expect(await screen.findByText("아직 공개한 유저가 없습니다.")).toBeInTheDocument();
  });

  it("개수를 바꾸면 그 크기로 첫 쪽부터 다시 요청한다", async () => {
    fetchMock.mockImplementation((input) => {
      const params = new URL(String(input), "http://x").searchParams;
      const page = Number(params.get("page"));
      return Promise.resolve(json(pageOf([player(page + 1, 1, "user", 1)], { page, totalPages: 3 })));
    });
    renderWith(<PlayerListView viewerId={1} />);
    await screen.findByRole("list", { name: "유저 목록" });
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    await waitFor(() => expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain("page=1"));

    fireEvent.change(screen.getByRole("combobox", { name: "한 번에 보이는 개수" }), { target: { value: "50" } });

    await waitFor(() => {
      const last = new URL(String(fetchMock.mock.calls.at(-1)?.[0]), "http://x").searchParams;
      expect(last.get("size")).toBe("50");
      expect(last.get("page")).toBe("0"); // 개수가 바뀌면 보던 쪽 번호가 맞지 않아 첫 쪽으로
    });
  });

  it("페이지를 넘기면 다음 페이지를 요청한다", async () => {
    fetchMock.mockImplementation((input) => {
      const page = Number(new URL(String(input), "http://x").searchParams.get("page"));
      return Promise.resolve(json(pageOf([player(page + 1, page * 20 + 1, `유저${page}`.replace("유저", "user"), 1)], { page, totalPages: 2 })));
    });
    renderWith(<PlayerListView viewerId={1} />);
    await screen.findByText("1 / 2");
    expect(screen.getByRole("button", { name: "이전" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    await waitFor(() => expect(screen.getByText("2 / 2")).toBeInTheDocument());
    const urls = fetchMock.mock.calls.map((c) => new URL(String(c[0]), "http://x").searchParams.get("page"));
    expect(urls).toContain("1");
    expect(screen.getByRole("button", { name: "다음" })).toBeDisabled();
  });

  it("서버 오류는 서버가 준 문구로 알려 준다", async () => {
    fetchMock.mockResolvedValue(json({ code: "INTERNAL_ERROR", message: "서버에 문제가 생겼습니다.", timestamp: "t" }, 500));
    renderWith(<PlayerListView viewerId={1} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("서버에 문제가 생겼습니다.");
  });
});

describe("유저 목록 맨 위의 내 순위", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const scrolled: string[] = [];
  const ME = 1;
  const N = 46;
  const MY_RANK = 27;
  const all = Array.from({ length: N }, (_, i) => player(i + 1 === MY_RANK ? ME : 1000 + i, i + 1, `user${i + 1}`, 1000 - i));

  /** 46명 중 27위가 나인 서버. mine으로 `/players/me` 응답만 바꾼다 */
  function serve(mine: () => Response = () => json({ player: all[MY_RANK - 1] })) {
    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), "http://x");
      if (url.pathname.endsWith("/players/me")) return Promise.resolve(mine());
      const page = Number(url.searchParams.get("page"));
      const size = Number(url.searchParams.get("size"));
      return Promise.resolve(
        json(pageOf(all.slice(page * size, (page + 1) * size), { page, size, totalElements: N, totalPages: Math.ceil(N / size) })),
      );
    });
  }
  const askedMine = () => fetchMock.mock.calls.some((c) => String(c[0]).endsWith("/players/me"));
  const myButton = () => screen.queryByRole("button", { name: /내 순위/ });

  beforeEach(() => {
    fetchMock.mockReset();
    sessionStorage.clear();
    resetPageSizeForTest(); // 고른 페이지 크기는 이 탭에 기억된다
    scrolled.length = 0;
    vi.stubGlobal("fetch", fetchMock);
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.getAttribute("href") ?? "");
    };
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  });

  it("순위·티어·총점을 보이고, 누르면 내가 있는 2쪽으로 가서 내 줄로 스크롤한다", async () => {
    serve();
    renderWith(<PlayerListView viewerId={ME} showMyRank />);
    const button = await screen.findByRole("button", { name: /내 순위/ });
    expect(button).toHaveTextContent("27");
    expect(button).toHaveTextContent("Gold");
    expect(button).toHaveTextContent("974.00");
    expect(screen.getByText("1 / 3")).toBeInTheDocument();

    fireEvent.click(button);

    expect(await screen.findByText("2 / 3")).toBeInTheDocument();
    await waitFor(() => expect(scrolled).toEqual(["/me"])); // 이전 쪽이 아니라 내 줄이 그려진 뒤 한 번만
    expect(screen.getByRole("link", { name: /user27/ })).toHaveFocus();
    // 이미 그 쪽이면 다시 요청하지 않고 스크롤만 한다
    const calls = fetchMock.mock.calls.length;
    fireEvent.click(button);
    expect(scrolled).toEqual(["/me", "/me"]);
    expect(fetchMock.mock.calls).toHaveLength(calls);
  });

  it("쪽 번호는 고른 페이지 크기에 맞춘다: 10개씩이면 3쪽, 50개씩이면 1쪽", async () => {
    serve();
    renderWith(<PlayerListView viewerId={ME} showMyRank />);
    await screen.findByRole("button", { name: /내 순위/ });
    const size = screen.getByRole("combobox", { name: "한 번에 보이는 개수" });

    fireEvent.change(size, { target: { value: "10" } });
    await screen.findByText("1 / 5");
    fireEvent.click(screen.getByRole("button", { name: /내 순위/ }));
    expect(await screen.findByText("3 / 5")).toBeInTheDocument();
    await waitFor(() => expect(scrolled).toEqual(["/me"]));

    fireEvent.change(size, { target: { value: "50" } });
    await screen.findByText("1 / 1");
    fireEvent.click(screen.getByRole("button", { name: /내 순위/ }));
    expect(scrolled).toEqual(["/me", "/me"]);
  });

  it("비로그인·비공개면 요청하지 않고 줄도 없다", async () => {
    serve();
    renderWith(<PlayerListView viewerId={ME} showMyRank={false} />);
    await screen.findByText("1 / 3");
    expect(myButton()).toBeNull();
    expect(askedMine()).toBe(false);
  });

  it("서버가 값 없음(비공개)이라고 하거나 실패하면 목록은 그대로 두고 줄만 숨긴다", async () => {
    for (const mine of [() => json({ player: null }), () => json({ code: "INTERNAL_ERROR", message: "x", timestamp: "t" }, 500)]) {
      serve(mine);
      const { unmount } = renderWith(<PlayerListView viewerId={ME} showMyRank />);
      await screen.findByText("1 / 3");
      await waitFor(() => expect(askedMine()).toBe(true));
      expect(myButton()).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
      unmount();
      fetchMock.mockClear();
    }
  });

  it("`이전`·`다음` 버튼은 누르는 높이가 44px이다", async () => {
    serve();
    renderWith(<PlayerListView viewerId={ME} />);
    await screen.findByText("1 / 3");
    for (const name of ["이전", "다음"]) {
      expect(screen.getByRole("button", { name })).toHaveClass("min-h-11");
    }
  });

  it("쪽 계산: 20위는 1쪽, 21위는 2쪽", () => {
    expect([1, 20, 21, 40, 41].map((rank) => pageOfRank(rank, 20))).toEqual([0, 0, 1, 1, 2]);
  });
});

describe("PlayerDetailView", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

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
  };
  const detail: PlayerDetailResponse = { userId: 7, nickname: "あか", skill };

  it("닉네임과 읽기 전용 레이팅을 보여 주고 기록 입력 버튼은 없다", async () => {
    fetchMock.mockResolvedValue(json(detail));
    renderWith(<PlayerDetailView viewerId={1} playerId={7} />);

    expect(await screen.findByRole("heading", { name: /あか님의 레이팅/ })).toBeInTheDocument();
    expect(screen.getByLabelText("플레이어 티어 White")).toBeInTheDocument();
    expect(screen.getByText("123.45")).toBeInTheDocument();
    expect(screen.getByText("레이팅에 들어간 기록이 아직 없습니다.")).toBeInTheDocument(); // 남의 화면이라 서열표 링크는 없다
    expect(screen.queryByRole("link", { name: "서열표" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /기록/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "유저 목록으로" })).toHaveAttribute("href", "/players");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/players/7");
  });

  it("404(비공개·없는 유저)는 `유저를 찾을 수 없습니다.`로 안내한다", async () => {
    fetchMock.mockResolvedValue(json({ code: "NOT_FOUND", message: "찾을 수 없습니다.", timestamp: "t" }, 404));
    renderWith(<PlayerDetailView viewerId={1} playerId={99} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("유저를 찾을 수 없습니다.");
    expect(screen.getByRole("link", { name: "유저 목록으로" })).toBeInTheDocument();
  });

  describe("관리자 기록 삭제 (D29)", () => {
    const entry = {
      rank: 1,
      songDifficultyId: 55,
      songId: 5,
      title: "テスト曲",
      part: "GUITAR",
      difficulty: "MASTER",
      level: 9.8,
      tier: 6.5,
      pattern: "단일",
      achievementRate: 100,
      fullCombo: true,
      stage: "EXC",
      ratingConstant: 17.5,
      value: 17.5,
      score: 350,
    } as SkillEntryResponse;
    const withEntry: PlayerDetailResponse = { userId: 7, nickname: "あか", skill: { ...skill, single: [entry] } };

    it("관리자가 아니면 삭제 버튼이 없다", async () => {
      fetchMock.mockResolvedValue(json(withEntry));
      renderWith(<PlayerDetailView viewerId={1} playerId={7} />);
      await screen.findByText("テスト曲");
      expect(screen.queryByRole("button", { name: /삭제/ })).not.toBeInTheDocument();
    });

    it("관리자도 `기록 삭제 모드`를 켜야 카드에 삭제 버튼이 보이고, 다시 누르면 숨는다", async () => {
      fetchMock.mockResolvedValue(json(withEntry));
      renderWith(<PlayerDetailView viewerId={1} playerId={7} canDeleteRecords />);
      const toggle = await screen.findByRole("button", { name: "기록 삭제 모드" });
      expect(toggle).toHaveAttribute("aria-pressed", "false");
      expect(screen.queryByRole("button", { name: "テスト曲 기록 삭제" })).not.toBeInTheDocument();
      fireEvent.click(toggle);
      expect(screen.getByRole("button", { name: "삭제 모드 끝내기" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "テスト曲 기록 삭제" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "삭제 모드 끝내기" }));
      expect(screen.queryByRole("button", { name: "テスト曲 기록 삭제" })).not.toBeInTheDocument();
    });

    it("삭제를 누르면 확인 상자가 뜨고, 취소하면 요청을 보내지 않는다", async () => {
      fetchMock.mockResolvedValue(json(withEntry));
      renderWith(<PlayerDetailView viewerId={1} playerId={7} canDeleteRecords />);
      fireEvent.click(await screen.findByRole("button", { name: "기록 삭제 모드" }));
      fireEvent.click(await screen.findByRole("button", { name: "テスト曲 기록 삭제" }));

      expect(screen.getByRole("alertdialog", { name: "기록 삭제 확인" })).toHaveTextContent("모두 삭제할까요?");
      fireEvent.click(screen.getByRole("button", { name: "취소" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(fetchMock.mock.calls.every((c) => (c[1]?.method ?? "GET") === "GET")).toBe(true);
    });

    it("확인하면 DELETE 요청을 보내고 상세를 다시 받는다", async () => {
      fetchMock.mockImplementation((_input, init) =>
        Promise.resolve(init?.method === "DELETE" ? new Response(null, { status: 204 }) : json(withEntry)),
      );
      renderWith(<PlayerDetailView viewerId={1} playerId={7} canDeleteRecords />);
      fireEvent.click(await screen.findByRole("button", { name: "기록 삭제 모드" }));
      fireEvent.click(await screen.findByRole("button", { name: "テスト曲 기록 삭제" }));
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "삭제" }));

      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      const del = fetchMock.mock.calls.find((c) => c[1]?.method === "DELETE");
      expect(String(del?.[0])).toContain("/admin/players/7/charts/55/records");
      // D29 관리자 삭제는 확인 상자를 거친 뒤 바로 보내며(5초 기다리지 않음), 되돌리기는 없다
      expect(screen.queryByRole("button", { name: "되돌리기" })).not.toBeInTheDocument();
      const gets = fetchMock.mock.calls.filter((c) => (c[1]?.method ?? "GET") === "GET");
      expect(gets.length).toBeGreaterThanOrEqual(2); // 처음 + 삭제 뒤 다시 받기
    });

    it("서버가 거절하면 문구를 보여 주고 상자를 닫지 않는다", async () => {
      fetchMock.mockImplementation((_input, init) =>
        Promise.resolve(
          init?.method === "DELETE"
            ? json({ code: "FORBIDDEN", message: "권한이 없습니다.", timestamp: "t" }, 403)
            : json(withEntry),
        ),
      );
      renderWith(<PlayerDetailView viewerId={1} playerId={7} canDeleteRecords />);
      fireEvent.click(await screen.findByRole("button", { name: "기록 삭제 모드" }));
      fireEvent.click(await screen.findByRole("button", { name: "テスト曲 기록 삭제" }));
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "삭제" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("권한이 없습니다.");
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    });
  });
});
