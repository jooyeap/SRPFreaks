import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/AuthProvider";
import { SetlistTab } from "@/components/setlist/SetlistTab";
import { HomePeerPicks } from "@/components/home/HomePeerPicks";
import type { ChartRowResponse, RecommendationItem, SetlistItemResponse, SetlistRecommendationResponse } from "@/lib/api-types";
import type { SetlistTabKey } from "@/lib/my-page";
import { clearAccessToken } from "@/lib/auth-token";

vi.mock("@/lib/google", () => ({ loadGoogleIdentity: vi.fn(() => Promise.resolve({ disableAutoSelect: vi.fn() })) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }), usePathname: () => "/me" }));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function item(id: number, over: Partial<SetlistItemResponse> = {}): SetlistItemResponse {
  return {
    id, songDifficultyId: 100 + id, songId: 200 + id, title: `곡${String(id).padStart(2, "0")}`, part: "GUITAR", difficulty: "MASTER",
    level: 9.5, tier: 6.2, pattern: "복합", mine: null, done: false, createdAt: "2026-10-16T05:00:00Z", ...over,
  };
}
function pageOf(content: SetlistItemResponse[]) {
  return { content, page: 0, size: 30, totalElements: content.length, totalPages: 1 };
}

function rec(id: number, over: Partial<RecommendationItem> = {}): RecommendationItem {
  return { songDifficultyId: id, songId: 300 + id, title: `추천곡${id}`, part: "GUITAR", difficulty: "MASTER", level: 9.5, tier: 6.2, pattern: "단일", mine: null, ...over };
}
const NO_BASE: SetlistRecommendationResponse = {
  status: "UNAVAILABLE", baseTier: null, ssMin: -0.6, ssMax: -0.1, sMin: -0.1, sMax: 0.4, customRange: false,
  ratedSingle: 0, ratedOther: 0, requiredSingle: 5, requiredOther: 9, ssChallenge: [], sFill: [], ssPage: 0, sPage: 0, size: 5, ssTotalPages: 0, sTotalPages: 0,
};

const AUTH = {
  accessToken: "t", tokenType: "Bearer", expiresIn: 900,
  user: { id: 1, email: "a@example.com", nickname: null, role: "USER", createdAt: "2026-10-01T00:00:00Z" },
};

/** 부모(주소 쿼리) 역할: 고른 탭을 들고 있다가 넘긴다 */
function Tab({ initial = "mine" }: { initial?: SetlistTabKey }) {
  const [tab, setTab] = useState(initial);
  return <SetlistTab userId={1} tab={tab} onTabChange={setTab} />;
}

function chartRow(id: number, title: string): ChartRowResponse {
  return { songDifficultyId: id, songId: id, title, addedVersion: null, part: "GUITAR", difficulty: "MASTER", level: 9.5, mine: null };
}

describe("세트리스트", () => {
  const fetchMock = vi.fn<typeof fetch>();
  /** 응답 상태를 바꿔 가며 쓰는 가짜 서버: 세트리스트 목록과 로그인 복구만 응답한다. */
  let listed: SetlistItemResponse[] = [];
  let loggedIn = true;
  let found: ChartRowResponse[] = [];
  let recommended: SetlistRecommendationResponse = NO_BASE;
  const calls = (method: string) =>
    fetchMock.mock.calls.filter(([input, init]) => String(input).includes("/setlist") && (init?.method ?? "GET") === method);

  beforeEach(() => {
    clearAccessToken();
    listed = [];
    loggedIn = true;
    found = [];
    recommended = NO_BASE;
    fetchMock.mockReset();
    fetchMock.mockImplementation((input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/auth/refresh")) return Promise.resolve(loggedIn ? json(AUTH) : json({ code: "AUTH_FAILED", message: "로그인이 필요합니다." }, 401));
      if (url.includes("/setlist/recommend-range")) return Promise.resolve(method === "DELETE" ? new Response(null, { status: 204 }) : json({ ssMin: -1, ssMax: -0.1, sMin: -0.1, sMax: 0.75 }));
      if (url.includes("/setlist/recommendations")) return Promise.resolve(json(recommended));
      if (url.includes("/setlist/done")) return Promise.resolve(json({ removed: listed.filter((i) => i.done).length }));
      if (url.includes("/setlist") && method === "POST") return Promise.resolve(json(item(9), 201));
      if (url.includes("/setlist") && method === "DELETE") return Promise.resolve(new Response(null, { status: 204 }));
      if (url.includes("/setlist")) return Promise.resolve(json(pageOf(listed)));
      if (url.includes("/songs/charts")) return Promise.resolve(json({ content: found, page: 0, size: 10, totalElements: found.length, totalPages: 1 }));
      if (url.includes("/records")) return Promise.resolve(json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }));
      return Promise.resolve(json({}));
    });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  function renderWith(ui: React.ReactNode) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <AuthProvider>{ui}</AuthProvider>
      </QueryClientProvider>,
    );
  }

  describe("SetlistTab", () => {
    it("완료 개수와 줄마다 완료·미완료 글자, 내 최고 기록을 보여 준다", async () => {
      listed = [
        item(1, { done: true, mine: { rate: 96.5, fullCombo: false, stage: "SS" } }),
        item(2),
      ];
      renderWith(<Tab />);

      const list = await screen.findByRole("list", { name: "세트리스트" });
      expect(screen.getByText(/^완료/, { selector: "p" })).toHaveTextContent("완료 1 / 2");
      const rows = within(list).getAllByRole("listitem");
      expect(rows[0]).toHaveTextContent("곡01");
      expect(rows[0]).toHaveTextContent("완료");
      expect(rows[0]).toHaveTextContent("96.50");
      // 미완료 줄에는 `입력` 버튼이 있고, 완료 줄의 `수정`은 ⋮ 안에 있다 (2026-12-25)
      expect(rows[0]).not.toHaveTextContent("미완료");
      expect(within(rows[0]).queryByRole("button", { name: "곡01 기록 수정" })).toBeNull();
      expect(within(rows[1]).getByRole("button", { name: "곡02 기록 입력" })).toHaveTextContent("입력");
    });

    it("줄 구성: 속성과 서열 난이도, 난이도 미정, 속성 없음, 미완료 줄의 내 최고 기록, 긴 곡명 말줄임", async () => {
      listed = [
        item(1, { pattern: "복합", tier: 5.6, mine: { rate: 88.5, fullCombo: false, stage: "S+" } }),
        item(2, { pattern: "단일", tier: null, done: true, mine: { rate: 100, fullCombo: true, stage: "EXC" } }),
        item(3, { pattern: null, tier: null, title: "아주 아주 긴 곡 이름 아주 아주 긴 곡 이름 아주 아주 긴 곡 이름" }),
      ];
      renderWith(<Tab />);
      const rows = within(await screen.findByRole("list", { name: "세트리스트" })).getAllByRole("listitem");

      expect(rows[0]).toHaveTextContent("속성 복합 기준 5.6");
      expect(rows[0]).toHaveTextContent("내 최고 기록 S+ 88.50"); // 담기 전에 있던 기록
      expect(within(rows[0]).queryByText("완료")).not.toBeInTheDocument();
      expect(rows[1]).toHaveTextContent("속성 단일 기준 미정");
      expect(within(rows[1]).getByText("완료")).toBeInTheDocument();
      expect(rows[1]).toHaveTextContent("MAX");
      expect(rows[1]).not.toHaveTextContent("내 최고 기록"); // 완료 줄은 오른쪽 알약에 있다
      expect(rows[2]).toHaveTextContent("속성 – 기준 미정");
      expect(within(rows[2]).getByRole("link").querySelector("span")).toHaveClass("truncate");
    });

    it("완료 줄의 달성률 숫자는 단계 색을 이어받고, 줄 자체에는 배경 틴트·막대가 생기지 않는다", async () => {
      listed = [
        item(1, { done: true, mine: { rate: 93.12, fullCombo: false, stage: "S+" } }),
        item(2, { done: true, mine: { rate: 97.4, fullCombo: true, stage: "FC" } }),
      ];
      renderWith(<Tab />);
      const rows = within(await screen.findByRole("list", { name: "세트리스트" })).getAllByRole("listitem");

      // .stage-text의 색은 가장 가까운 data-stage 조상이 정한다. jsdom은 색을 계산하지 못해 그 조상을 확인한다
      expect(within(rows[0]).getByText("93.12").closest("[data-stage]")).toHaveAttribute("data-stage", "S+");
      expect(within(rows[1]).getByText("97.40").closest("[data-stage]")).toHaveAttribute("data-stage", "FC");
      for (const row of rows) {
        expect(row).not.toHaveAttribute("data-stage");
        expect(row.querySelector(".stage-tint, .stage-bar")).toBeNull();
      }
    });

    it("⋮: 미완료 줄은 `빼기`, 완료 줄은 `수정`·`빼기`가 있고 Esc로 닫으면 초점이 ⋮로 돌아간다", async () => {
      listed = [item(1, { done: true, mine: { rate: 96.5, fullCombo: false, stage: "SS" } }), item(2)];
      renderWith(<Tab />);
      const done = await screen.findByRole("button", { name: "곡01 다른 동작" });
      fireEvent.click(done);
      expect(done).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("button", { name: "곡01 기록 수정" })).toHaveTextContent("수정");
      expect(screen.getByRole("button", { name: "곡01 세트리스트에서 빼기" })).toHaveTextContent("빼기");
      fireEvent.keyDown(document, { key: "Escape" });
      expect(done).toHaveAttribute("aria-expanded", "false");
      expect(done).toHaveFocus();

      fireEvent.click(screen.getByRole("button", { name: "곡02 다른 동작" }));
      expect(screen.queryByRole("button", { name: "곡02 기록 수정" })).toBeNull();
      fireEvent.pointerDown(document.body); // 바깥을 누르면 닫힌다
      expect(screen.queryByRole("button", { name: "곡02 세트리스트에서 빼기" })).toBeNull();
    });

    it("완료한 줄의 ⋮ `수정`은 기록 창을 연다", async () => {
      listed = [item(1, { done: true, mine: { rate: 96.5, fullCombo: false, stage: "SS" } })];
      renderWith(<Tab />);
      fireEvent.click(await screen.findByRole("button", { name: "곡01 다른 동작" }));
      fireEvent.click(screen.getByRole("button", { name: "곡01 기록 수정" }));
      expect(await screen.findByLabelText("달성률")).toBeInTheDocument();
    });

    it("줄마다 서열표의 속성 글자를 보여 주고, 서열표에 없는 채보는 속성을 비운다", async () => {
      listed = [item(1, { pattern: "복합" }), item(2, { pattern: null, tier: null })];
      renderWith(<Tab />);

      const list = await screen.findByRole("list", { name: "세트리스트" });
      const rows = within(list).getAllByRole("listitem");
      expect(rows[0]).toHaveTextContent("복합");
      expect(rows[1]).not.toHaveTextContent("복합");
      expect(rows[1]).not.toHaveTextContent("단일");
    });

    it("`담은 곡 n | 추천` 전환: 좁은 화면에서는 고른 칸만 보이고, lg 이상은 두 칸을 나란히 두고 전환을 숨긴다", async () => {
      listed = [item(1)];
      renderWith(<Tab />);
      const mine = await screen.findByRole("region", { name: "오늘 칠 곡" });
      const recommend = screen.getByRole("region", { name: "내 실력대 추천" });
      const tabs = screen.getByRole("group", { name: "세트리스트 보기 전환" });
      expect(tabs).toHaveClass("lg:hidden");
      expect(mine.parentElement).toBe(recommend.parentElement);
      expect(mine.parentElement).toHaveClass("lg:grid-cols-2");
      expect(within(tabs).getByRole("button", { name: "담은 곡 1" })).toHaveAttribute("aria-pressed", "true");
      expect(mine).not.toHaveClass("max-lg:hidden");
      expect(recommend).toHaveClass("max-lg:hidden");

      fireEvent.click(within(tabs).getByRole("button", { name: "추천" }));
      expect(mine).toHaveClass("max-lg:hidden");
      expect(recommend).not.toHaveClass("max-lg:hidden");
    });

    it("비어 있으면 안내와 `추천 보기`·`+ 곡 담기`가 있고 비우기 버튼은 없다", async () => {
      renderWith(<Tab />);
      const mine = await screen.findByRole("region", { name: "오늘 칠 곡" });
      expect(within(mine).getByText("담은 곡이 없습니다.")).toBeInTheDocument();
      expect(within(mine).getByText("오늘 칠 곡을 담아 두면 기록을 저장할 때 완료로 표시됩니다.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "완료한 곡 비우기" })).toBeNull();
      fireEvent.click(within(mine).getByRole("button", { name: "추천 보기" }));
      expect(screen.getByRole("region", { name: "내 실력대 추천" })).not.toHaveClass("max-lg:hidden");
    });

    it("완료한 곡이 없으면 비우기 버튼은 막혀 있다", async () => {
      listed = [item(1)];
      renderWith(<Tab />);
      expect(await screen.findByRole("button", { name: "완료한 곡 비우기" })).toBeDisabled();
    });

    it("완료한 곡이 있으면 비우기를 눌러 DELETE /setlist/done을 보낸다", async () => {
      listed = [item(1, { done: true }), item(2)];
      renderWith(<Tab />);
      const button = await screen.findByRole("button", { name: "완료한 곡 비우기" });
      expect(button).toBeEnabled();

      fireEvent.click(button);

      await waitFor(() => expect(calls("DELETE").some(([input]) => String(input).endsWith("/setlist/done"))).toBe(true));
    });

    it("⋮ 안의 빼기는 그 줄만 DELETE한다", async () => {
      listed = [item(1), item(2)];
      renderWith(<Tab />);
      fireEvent.click(await screen.findByRole("button", { name: "곡02 다른 동작" }));
      fireEvent.click(screen.getByRole("button", { name: "곡02 세트리스트에서 빼기" }));

      await waitFor(() => expect(calls("DELETE")).toHaveLength(1));
      expect(String(calls("DELETE")[0][0])).toMatch(/\/setlist\/2$/);
    });

    it("곡이 많으면 10개씩 나눠 보인다", async () => {
      listed = Array.from({ length: 23 }, (_, i) => item(i + 1));
      renderWith(<Tab />);

      const list = await screen.findByRole("list", { name: "세트리스트" });
      expect(within(list).getAllByRole("listitem")).toHaveLength(10);
      expect(screen.getByText("1 / 3")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "다음" }));
      expect(within(screen.getByRole("list", { name: "세트리스트" })).getByText("곡11")).toBeInTheDocument();
    });

    it("기록 입력을 누르면 그 채보의 기록 등록 창이 열린다", async () => {
      listed = [item(1)];
      renderWith(<Tab />);
      fireEvent.click(await screen.findByRole("button", { name: "곡01 기록 입력" }));

      expect(await screen.findByRole("heading", { name: "기록 등록" })).toBeInTheDocument();
      await waitFor(() => expect(screen.getByLabelText("달성률")).toBeInTheDocument());
    });

    it("저장하면 결과 카드에 `다음 곡 ›`이 나오고, 누르면 창을 닫지 않고 다음 미완료 곡의 입력으로 넘어간다 (모드 설정 없이)", async () => {
      listed = [item(1), item(2)];
      const base = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation((input, init) => {
        if (String(input).endsWith("/records") && init?.method === "POST") return Promise.resolve(json({ id: 1, stage: "SS" }, 201));
        // 예상 레이팅 줄은 이 테스트의 관심사가 아니라서 스킬 조회는 실패시켜 숨긴다
        if (String(input).includes("/skill")) return Promise.resolve(json({ code: "ERROR", message: "x" }, 500));
        return base(input, init);
      });
      renderWith(<Tab />);
      fireEvent.click(await screen.findByRole("button", { name: "곡01 기록 입력" }));
      fireEvent.change(await screen.findByLabelText("달성률"), { target: { value: "9650" } });
      fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));

      fireEvent.click(await screen.findByRole("button", { name: "다음 곡 ›" }));
      expect(await screen.findByText("곡02", { selector: "dialog p" })).toBeInTheDocument();
      expect(await screen.findByLabelText("달성률")).toHaveValue("");
    });
  });
  describe("곡 담기 창", () => {
    const search = (text: string) => fireEvent.change(screen.getByRole("searchbox", { name: "곡 검색" }), { target: { value: text } });
    const searchCalls = () => fetchMock.mock.calls.filter(([input]) => String(input).includes("/songs/charts"));
    const openSheet = async () => {
      const button = (await screen.findAllByRole("button", { name: "+ 곡 담기" }))[0];
      fireEvent.click(button);
      return button;
    };

    it("열면 검색창에 초점이 가고 `n / 30곡`이 보이며, 검색어가 없으면 요청하지 않는다. 닫으면 연 버튼으로 초점이 돌아온다", async () => {
      listed = [item(1), item(2)];
      renderWith(<Tab />);
      const opener = await openSheet();
      expect(screen.getByRole("heading", { name: "곡 담기" })).toBeInTheDocument();
      expect(screen.getByText("2 / 30").parentElement).toHaveTextContent("2 / 30곡");
      expect(screen.getByRole("searchbox", { name: "곡 검색" })).toHaveFocus();
      expect(searchCalls()).toHaveLength(0);

      fireEvent.click(screen.getByRole("button", { name: "닫기" }));
      expect(screen.queryByRole("searchbox")).toBeNull();
      expect(opener).toHaveFocus();
    });

    it("Esc 한 번에 닫힌다(검색어가 있어도)", async () => {
      renderWith(<Tab />);
      await openSheet();
      search("테스트");
      fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Escape" });
      expect(screen.queryByRole("searchbox")).toBeNull();
    });

    it("같은 곡의 채보를 한 묶음으로 보여 주고, 누르면 그 채보를 담고 창은 열려 있다", async () => {
      found = [
        { ...chartRow(55, "테스트곡"), songId: 9 },
        { ...chartRow(56, "테스트곡"), songId: 9, part: "BASS", difficulty: "EXTREME", level: 8.35 },
        chartRow(57, "다른곡"),
      ];
      renderWith(<Tab />);
      await openSheet();
      search("테스트");
      const results = await screen.findByRole("list", { name: "검색 결과" });
      expect(within(results).getAllByRole("listitem")).toHaveLength(2);
      expect(String(searchCalls()[0][0])).toContain("q=%ED%85%8C%EC%8A%A4%ED%8A%B8"); // 검색어 "테스트"

      fireEvent.click(within(results).getByRole("button", { name: "테스트곡 Bass EXT 8.35 세트리스트에 담기, 기록 없음" }));
      await waitFor(() => expect(calls("POST")).toHaveLength(1));
      expect(JSON.parse(String(calls("POST")[0][1]?.body))).toEqual({ songDifficultyId: 56 });
      expect(await screen.findByText("세트리스트에 담았습니다.")).toHaveAttribute("role", "status");
      expect(screen.getByRole("searchbox")).toBeInTheDocument();
    });

    it("이미 담은 채보는 다시 눌러도 담지 않는다", async () => {
      listed = [item(5, { songDifficultyId: 55, title: "테스트곡" })];
      found = [chartRow(55, "테스트곡")];
      renderWith(<Tab />);
      await openSheet();
      search("테스트");
      const button = await screen.findByRole("button", { name: "테스트곡 Guitar MAS 9.50 세트리스트에 담김, 기록 없음" });
      expect(button).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(button);
      expect(calls("POST")).toHaveLength(0);
    });

    it("채보마다 기준 난이도·속성·내 기록을 보여 주고, 버튼 이름에도 같은 값을 넣는다", async () => {
      listed = [item(5, { songDifficultyId: 55, title: "테스트곡" })];
      found = [
        { ...chartRow(55, "테스트곡"), songId: 9, tier: 6.8, patternType: "이중", mine: { rate: 88.5, fullCombo: false, stage: "S+" } },
        { ...chartRow(56, "테스트곡"), songId: 9, part: "BASS", tier: 5, patternType: "복합(단일)", mine: { rate: 100, fullCombo: true, stage: "EXC" } },
        { ...chartRow(57, "테스트곡"), songId: 9, difficulty: "EXTREME", level: 8.6, tier: 5.2, patternType: "단일" },
      ];
      renderWith(<Tab />);
      await openSheet();
      search("테스트");
      const buttons = within(await screen.findByRole("list", { name: "검색 결과" })).getAllByRole("button");
      expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
        "테스트곡 Guitar MAS 9.50 세트리스트에 담김, 레이팅 상수 난이도 6.8, 속성 이중, 내 최고 기록 S+ 88.50",
        "테스트곡 Bass MAS 9.50 세트리스트에 담기, 레이팅 상수 난이도 5.0, 속성 복합(단일), 내 최고 기록 EXC MAX",
        "테스트곡 Guitar EXT 8.60 세트리스트에 담기, 레이팅 상수 난이도 5.2, 속성 단일, 기록 없음",
      ]);
      expect(buttons.map((b) => b.textContent)).toEqual(["GuitarMAS 9.506.8이중S+88.50", "BassMAS 9.505.0복합(단일)EXCMAX", "GuitarEXT 8.605.2단일기록 없음"]);
      // 담긴 채보도 값은 그대로 보이고, 초록 테두리와 ✓만 달라진다
      expect(buttons[0]).toHaveAttribute("aria-disabled", "true");
      expect(buttons[0]).toHaveClass("border-done");
      expect(buttons[1]).not.toHaveClass("border-done");
    });

    it("기준 난이도가 없으면 `미정`, 속성이 없으면 `–`로 보여 준다. 값이 아예 없는 옛 응답은 그 칸을 그리지 않는다", async () => {
      found = [{ ...chartRow(55, "테스트곡"), tier: null, patternType: null }, chartRow(56, "옛응답곡")];
      renderWith(<Tab />);
      await openSheet();
      search("곡");
      const [none, old] = within(await screen.findByRole("list", { name: "검색 결과" })).getAllByRole("button");
      expect(none).toHaveTextContent("GuitarMAS 9.50미정–기록 없음");
      expect(none).toHaveAccessibleName("테스트곡 Guitar MAS 9.50 세트리스트에 담기, 레이팅 상수 난이도 미정, 속성 없음, 기록 없음");
      expect(old).toHaveTextContent("GuitarMAS 9.50기록 없음");
      expect(old).toHaveAccessibleName("옛응답곡 Guitar MAS 9.50 세트리스트에 담기, 기록 없음");
    });

    it("30곡이 차 있으면 담기를 모두 막고 안내한다", async () => {
      listed = Array.from({ length: 30 }, (_, i) => item(i + 1));
      found = [chartRow(999, "새곡")];
      renderWith(<Tab />);
      await openSheet();
      search("새");
      expect(await screen.findByRole("button", { name: /새곡 .*담기/ })).toBeDisabled();
      expect(screen.getByText(/30곡이 모두 담겨 있습니다/)).toBeInTheDocument();
    });

    it("서버가 거절하면 그 문구를 창 안에 보여 준다", async () => {
      found = [chartRow(55, "테스트곡")];
      const base = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation((input, init) =>
        String(input).endsWith("/setlist") && init?.method === "POST"
          ? Promise.resolve(json({ code: "CONFLICT", message: "이미 담은 채보입니다." }, 409))
          : base(input, init),
      );
      renderWith(<Tab />);
      await openSheet();
      search("테스트");
      fireEvent.click(await screen.findByRole("button", { name: /테스트곡 .*담기/ }));
      expect(await screen.findByRole("alert")).toHaveTextContent("이미 담은 채보입니다.");
    });

    it("검색 결과가 없으면 안내한다", async () => {
      renderWith(<Tab />);
      await openSheet();
      search("없는곡");
      expect(await screen.findByText("검색 결과가 없습니다.")).toBeInTheDocument();
    });
  });
  describe("내 실력대 추천", () => {
    const rangeCalls = (method: string) =>
      fetchMock.mock.calls.filter(([input, init]) => String(input).includes("/setlist/recommend-range") && (init?.method ?? "GET") === method);
    const recommendCalls = () => fetchMock.mock.calls.filter(([input]) => String(input).includes("/setlist/recommendations"));
    const based = (over: Partial<SetlistRecommendationResponse> = {}): SetlistRecommendationResponse => ({
      ...NO_BASE, status: "READY", baseTier: 6.2, ssTotalPages: 1, sTotalPages: 1, ...over,
    });

    it("평균 난이도와 `SS 목표 | S 목표` 전환을 보여 준다. 숫자는 실제로 추천하는 기준 난이도 범위다", async () => {
      recommended = based({
        ssChallenge: [rec(1), rec(2, { mine: { rate: 90.5, fullCombo: false, stage: "S" } })],
        sFill: [rec(3, { tier: 6.6 })],
      });
      renderWith(<Tab />);

      const section = await screen.findByRole("region", { name: "내 실력대 추천" });
      expect(await within(section).findByText(/^평균/)).toHaveTextContent("평균 6.2");
      // `?` 설명 버튼(서열표 첫 화면·홈 진행도 카드와 같은 컴포넌트·같은 문구)
      expect(within(section).getByRole("button", { name: "내 평균 난이도 설명 보기" })).toBeInTheDocument();
      const goals = within(section).getByRole("group", { name: "추천 목표" });
      const ssButton = within(goals).getByRole("button", { name: "SS 목표 5.6~6.1" });
      const sButton = within(goals).getByRole("button", { name: "S 목표 6.1~6.6" });
      expect(ssButton).toHaveAttribute("aria-pressed", "true");
      const ss = within(within(section).getByRole("list", { name: "SS 목표 추천" })).getAllByRole("listitem");
      expect(ss[0]).toHaveTextContent("추천곡1");
      expect(ss[0]).not.toHaveTextContent("내 최고 기록");
      expect(ss[1]).toHaveTextContent("내 최고 기록 S 90.50");

      fireEvent.click(sButton);
      expect(within(section).queryByRole("list", { name: "SS 목표 추천" })).toBeNull();
      expect(within(within(section).getByRole("list", { name: "S 목표 추천" })).getAllByRole("listitem")[0]).toHaveTextContent("추천곡3");
    });

    it("같은 티어대 근거(D89): 근거 줄은 소제목·인원 한 줄과 함께 앞에, 근거 없는 줄은 `내 평균 난이도 근처` 아래에 온다", async () => {
      recommended = based({
        ssChallenge: [
          rec(1, { reason: "PEER_TIER", peerUsers: 12 }),
          rec(2, { reason: "PEER_TIER", peerUsers: 7 }),
          rec(3, { reason: "NEAR_AVERAGE", peerUsers: null }),
        ],
        sFill: [],
      });
      renderWith(<Tab />);

      const ss = await screen.findByRole("list", { name: /SS 목표/ });
      const rows = within(ss).getAllByRole("listitem"); // 소제목(presentation)은 세지 않는다
      expect(rows).toHaveLength(3);
      expect(rows[0]).toHaveTextContent("비슷한 실력대 12명이 레이팅에 반영");
      expect(rows[1]).toHaveTextContent("비슷한 실력대 7명이 레이팅에 반영");
      expect(rows[2]).toHaveTextContent("내 평균 난이도 근처");
      expect(rows[2]).not.toHaveTextContent("명이 레이팅에 반영");
      expect(within(ss).getByText(/같은 실력대가 많이 반영한 곡/)).toBeInTheDocument();
      expect(within(ss).getByText(/근거 인원 부족/)).toBeInTheDocument();
    });

    it("근거 있는 줄이 없으면 소제목 없이 이유만 붙는다", async () => {
      recommended = based({ ssChallenge: [rec(1, { reason: "NEAR_AVERAGE" })], sFill: [] });
      renderWith(<Tab />);

      const ss = await screen.findByRole("list", { name: /SS 목표/ });
      expect(within(ss).getAllByRole("listitem")[0]).toHaveTextContent("내 평균 난이도 근처");
      expect(within(ss).queryByText(/근거 인원 부족/)).not.toBeInTheDocument();
      expect(within(ss).queryByText(/같은 실력대가 많이 반영한 곡/)).not.toBeInTheDocument();
    });

    it("사유가 없는 줄(옛 응답·신규)에는 이유를 적지 않는다", async () => {
      recommended = based({ ssChallenge: [rec(1)], sFill: [] });
      renderWith(<Tab />);

      const ss = await screen.findByRole("list", { name: /SS 목표/ });
      expect(within(ss).getAllByRole("listitem")[0]).not.toHaveTextContent("내 평균 난이도 근처");
    });

    it("추천 줄에도 속성 글자를 보여 준다", async () => {
      recommended = based({ ssChallenge: [rec(1, { pattern: "이중" })], sFill: [] });
      renderWith(<Tab />);

      const ss = await screen.findByRole("list", { name: /SS 목표/ });
      expect(within(ss).getAllByRole("listitem")[0]).toHaveTextContent("이중");
    });

    it("추천 줄: 속성과 서열 난이도, `담기`/`담김`(담김은 눌리지 않는다)", async () => {
      listed = [item(1, { songDifficultyId: 1 })]; // 추천 1번 채보는 세트리스트에 담겨 있다
      recommended = based({ ssChallenge: [rec(1, { pattern: "복합", tier: 5.4 }), rec(2)], sFill: [] });
      renderWith(<Tab />);

      const ss = await screen.findByRole("list", { name: /SS 목표/ });
      const rows = within(ss).getAllByRole("listitem");
      expect(rows[0]).toHaveTextContent("속성 복합 기준 5.4");
      const added = within(rows[0]).getByRole("button");
      expect(added).toHaveTextContent("담김");
      expect(added).toBeDisabled();
      const add = within(rows[1]).getByRole("button");
      expect(add).toHaveTextContent("담기");
      expect(add).toHaveClass("min-h-11");
    });

    it("추천 곡명을 누르면 그 채보의 곡 상세로 간다", async () => {
      recommended = based({ ssChallenge: [rec(1, { songId: 9, songDifficultyId: 91, title: "링크곡" })], sFill: [] });
      renderWith(<Tab />);

      const ss = await screen.findByRole("list", { name: /SS 목표/ });
      expect(within(ss).getByRole("link", { name: /링크곡/ })).toHaveAttribute("href", "/songs/9?from=table&chart=91");
    });

    it("추천할 채보가 없는 묶음은 안내한다", async () => {
      recommended = based({ ssChallenge: [rec(1)] });
      renderWith(<Tab />);

      const section = await screen.findByRole("region", { name: "내 실력대 추천" });
      expect(await within(section).findByRole("list", { name: "SS 목표 추천" })).toBeInTheDocument();
      fireEvent.click(within(section).getByRole("button", { name: /^S 목표/ }));
      expect(within(section).getByText("추천할 채보가 없습니다.")).toBeInTheDocument();
    });

    it("서열표가 없으면 추천할 수 없다는 안내만 보인다", async () => {
      renderWith(<Tab />);

      const section = await screen.findByRole("region", { name: "내 실력대 추천" });
      expect(await within(section).findByText(/아직 추천할 수 없습니다/)).toBeInTheDocument();
      expect(within(section).queryByRole("button")).toBeNull();
    });

    it("단일/그 외 데이터가 모자라면 개수와 함께 더 채워 달라고 안내하고 목록은 없다", async () => {
      recommended = { ...NO_BASE, status: "INSUFFICIENT", ratedSingle: 3, ratedOther: 8 };
      renderWith(<Tab />);

      const section = await screen.findByRole("region", { name: "내 실력대 추천" });
      const text = await within(section).findByText(/데이터가 적어 추천하기 어렵습니다/);
      expect(text).toHaveTextContent("단일 3/5곡");
      expect(text).toHaveTextContent("그 외 8/9곡");
      expect(text).toHaveTextContent("기록을 더 채워 주세요");
      expect(within(section).queryByRole("list")).toBeNull();
    });

    it("기록이 없는 신규는 입문 난이도 이하의 S 목표만 보여 주고 SS 목표은 없다", async () => {
      recommended = based({ status: "STARTER", baseTier: 5.2, sFill: [rec(4, { tier: 5.1 })] });
      renderWith(<Tab />);

      const section = await screen.findByRole("region", { name: "내 실력대 추천" });
      expect(await within(section).findByText(/아직 레이팅에 든 기록이 없어/)).toHaveTextContent("5.2");
      expect(within(section).queryByRole("group", { name: "추천 목표" })).toBeNull(); // S 목표뿐이라 전환이 없다
      expect(within(within(section).getByRole("list", { name: "S 목표 추천" })).getAllByRole("listitem")[0]).toHaveTextContent("추천곡4");
    });

    it("범위 조정을 열어 값을 바꿔 저장하면 PUT으로 보내고 추천을 다시 불러온다", async () => {
      recommended = based({ ssChallenge: [rec(1)] });
      renderWith(<Tab />);

      fireEvent.click(await screen.findByRole("button", { name: /범위 조정/ }));
      const form = screen.getByRole("form", { name: "추천 범위 조정" });
      expect(within(form).getByLabelText("SS 목표 하위 값")).toHaveValue("-0.6");
      expect(within(form).getByLabelText("S 목표 상위 값")).toHaveValue("0.4");
      fireEvent.change(within(form).getByLabelText("SS 목표 하위 값"), { target: { value: "-1" } });
      fireEvent.change(within(form).getByLabelText("S 목표 상위 값"), { target: { value: "0.75" } });
      fireEvent.click(within(form).getByRole("button", { name: "저장" }));

      await waitFor(() => expect(rangeCalls("PUT")).toHaveLength(1));
      expect(JSON.parse(String(rangeCalls("PUT")[0][1]?.body))).toEqual({ ssMin: -1, ssMax: -0.1, sMin: -0.1, sMax: 0.75 });
      await waitFor(() => expect(recommendCalls().length).toBeGreaterThanOrEqual(2));
      await waitFor(() => expect(screen.queryByRole("form", { name: "추천 범위 조정" })).toBeNull());
    });

    it("하위 값이 상위 값보다 크거나 형식·범위가 틀리면 저장하지 않고 안내한다", async () => {
      recommended = based();
      renderWith(<Tab />);

      fireEvent.click(await screen.findByRole("button", { name: /범위 조정/ }));
      const form = screen.getByRole("form", { name: "추천 범위 조정" });
      fireEvent.change(within(form).getByLabelText("SS 목표 하위 값"), { target: { value: "0" } });
      fireEvent.change(within(form).getByLabelText("S 목표 하위 값"), { target: { value: "abc" } });
      fireEvent.change(within(form).getByLabelText("S 목표 상위 값"), { target: { value: "3.5" } });
      fireEvent.click(within(form).getByRole("button", { name: "저장" }));

      expect(await within(form).findByText("하위 값은 상위 값보다 클 수 없습니다.")).toBeInTheDocument();
      expect(within(form).getByText(/숫자로 입력해 주세요/)).toBeInTheDocument();
      expect(within(form).getByText(/사이로 입력해 주세요/)).toBeInTheDocument();
      expect(rangeCalls("PUT")).toHaveLength(0);
    });

    it("직접 정한 범위면 안내가 보이고 기본값으로 누르면 DELETE로 되돌린다. 기본 범위일 땐 막혀 있다", async () => {
      recommended = based({ customRange: true, ssMin: -1 });
      renderWith(<Tab />);

      expect(await screen.findByText("직접 정한 범위를 쓰고 있습니다.")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /범위 조정/ }));
      const form = screen.getByRole("form", { name: "추천 범위 조정" });
      expect(within(form).getByLabelText("SS 목표 하위 값")).toHaveValue("-1");
      fireEvent.click(within(form).getByRole("button", { name: "기본값으로" }));

      await waitFor(() => expect(rangeCalls("DELETE")).toHaveLength(1));
    });

    it("기본 범위일 때는 기본값으로 버튼이 막혀 있고, 신규(STARTER)·데이터 부족 화면에는 범위 조정이 없다", async () => {
      recommended = based();
      const first = renderWith(<Tab />);
      fireEvent.click(await screen.findByRole("button", { name: /범위 조정/ }));
      expect(screen.getByRole("button", { name: "기본값으로" })).toBeDisabled();
      first.unmount();

      recommended = based({ status: "STARTER", baseTier: 5.2 });
      renderWith(<Tab />);
      await screen.findByText(/아직 레이팅에 든 기록이 없어/);
      expect(screen.queryByRole("button", { name: /범위 조정/ })).toBeNull();
    });

    it("담기를 누르면 그 채보를 POST로 담고 추천을 다시 불러온다", async () => {
      recommended = based({ ssChallenge: [rec(7)] });
      renderWith(<Tab />);

      fireEvent.click(await screen.findByRole("button", { name: "추천곡7 세트리스트에 담기" }));

      await waitFor(() => expect(calls("POST")).toHaveLength(1));
      expect(JSON.parse(String(calls("POST")[0][1]?.body))).toEqual({ songDifficultyId: 7 });
      await waitFor(() => expect(recommendCalls().length).toBeGreaterThanOrEqual(2)); // 담은 뒤 다시 불러온다
    });

    it("이미 담긴 채보는 담김으로 막고, 30곡이 차 있으면 담기를 모두 막는다", async () => {
      listed = Array.from({ length: 30 }, (_, i) => item(i + 1, { songDifficultyId: i === 0 ? 7 : 500 + i }));
      recommended = based({ ssChallenge: [rec(7), rec(8)] });
      renderWith(<Tab />);

      const added = await screen.findByRole("button", { name: "추천곡7 세트리스트에 담김" });
      expect(added).toBeDisabled();
      expect(screen.getByRole("button", { name: "추천곡8 세트리스트에 담기" })).toBeDisabled(); // 30곡이 찼다
    });

    it("SS 목표과 S 목표은 각자 쪽을 넘긴다: 한쪽의 다음을 눌러도 다른 쪽 번호는 그대로다", async () => {
      recommended = based({ ssChallenge: [rec(1)], sFill: [rec(2)], ssTotalPages: 2, sTotalPages: 3 });
      renderWith(<Tab />);

      const section = await screen.findByRole("region", { name: "내 실력대 추천" });
      const ssButton = await within(section).findByRole("button", { name: /^SS 목표/ });
      const sButton = within(section).getByRole("button", { name: /^S 목표/ });
      expect(within(section).getByText("1 / 2")).toBeInTheDocument();

      fireEvent.click(sButton);
      expect(within(section).getByText("1 / 3")).toBeInTheDocument();
      fireEvent.click(within(section).getByRole("button", { name: "다음" }));
      await waitFor(() => expect(recommendCalls().some(([input]) => String(input).includes("ssPage=0") && String(input).includes("sPage=1"))).toBe(true));

      fireEvent.click(ssButton);
      fireEvent.click(within(section).getByRole("button", { name: "다음" }));
      await waitFor(() => expect(recommendCalls().some(([input]) => String(input).includes("ssPage=1") && String(input).includes("sPage=1"))).toBe(true));
    });
  });
  describe("홈 추천 곡 (D89)", () => {
    it("근거 있는 곡을 인원 순으로 3곡까지 보여 주고, 세트리스트 개수와 더 보기 링크가 있다", async () => {
      listed = [item(1)];
      recommended = {
        ...NO_BASE, status: "READY", baseTier: 6.2, ssTotalPages: 1, sTotalPages: 1,
        ssChallenge: [rec(1, { reason: "NEAR_AVERAGE" }), rec(2, { reason: "PEER_TIER", peerUsers: 7 })],
        sFill: [rec(3, { reason: "PEER_TIER", peerUsers: 12 }), rec(4, { reason: "NEAR_AVERAGE" })],
      };
      renderWith(<HomePeerPicks userId={1} />);

      const list = await screen.findByRole("list", { name: "추천 곡" });
      const rows = within(list).getAllByRole("listitem");
      expect(rows).toHaveLength(3);
      expect(rows[0]).toHaveTextContent("추천곡3");
      expect(rows[0]).toHaveTextContent("비슷한 실력대 12명이 레이팅에 반영");
      expect(rows[1]).toHaveTextContent("추천곡2");
      expect(rows[2]).toHaveTextContent("내 평균 난이도 근처");
      expect(screen.getByText("비슷한 실력대가 많이 반영한 곡 · 추천 3곡")).toBeInTheDocument();
      expect(screen.getByText("세트리스트 1/30")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "추천 더 보기" })).toHaveAttribute("href", "/me?tab=list&sub=recommend");
    });

    it("READY가 아니면 아무것도 그리지 않는다", async () => {
      recommended = { ...NO_BASE, status: "INSUFFICIENT" };
      const { container } = renderWith(<HomePeerPicks userId={1} />);
      await waitFor(() => expect(fetchMock.mock.calls.some(([input]) => String(input).includes("/setlist/recommendations"))).toBe(true));
      expect(container).toBeEmptyDOMElement();
    });
  });
});
