import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/AuthProvider";
import { SetlistTab } from "@/components/setlist/SetlistTab";
import { HomePeerPicks } from "@/components/home/HomePeerPicks";
import type { ChartRowResponse, RecommendationItem, SetlistItemResponse, SetlistRecommendationResponse } from "@/lib/api-types";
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
      renderWith(<SetlistTab userId={1} />);

      const list = await screen.findByRole("list", { name: "세트리스트" });
      expect(screen.getByText(/완료/, { selector: "p" })).toHaveTextContent("완료 1 / 전체 2");
      const rows = within(list).getAllByRole("listitem");
      expect(rows[0]).toHaveTextContent("곡01");
      expect(rows[0]).toHaveTextContent("완료");
      expect(rows[0]).toHaveTextContent("96.50");
      // 미완료 줄에는 `미완료` 글자 대신 `입력` 버튼이, 완료 줄에는 `수정` 버튼이 있다 (A안, 2026-11-05)
      expect(rows[0]).not.toHaveTextContent("미완료");
      expect(within(rows[0]).getByRole("button", { name: "곡01 기록 수정" })).toHaveTextContent("수정");
      expect(within(rows[1]).getByRole("button", { name: "곡02 기록 입력" })).toHaveTextContent("입력");
    });

    it("공통 줄(D64): `속성 | 서열 난이도` 작은 줄, 난이도 미정, 속성 없음, 완료 표시와 버튼 구성, 높이 고정", async () => {
      listed = [
        item(1, { pattern: "복합", tier: 5.6 }),
        item(2, { pattern: "단일", tier: null, done: true, mine: { rate: 100, fullCombo: true, stage: "EXC" } }),
        item(3, { pattern: null, tier: null, title: "아주 아주 긴 곡 이름 아주 아주 긴 곡 이름 아주 아주 긴 곡 이름" }),
      ];
      renderWith(<SetlistTab userId={1} />);
      const rows = within(await screen.findByRole("list", { name: "세트리스트" })).getAllByRole("listitem");

      expect(rows[0]).toHaveTextContent("속성 복합|기준 5.6");
      expect(rows[0]).not.toHaveTextContent("상수");
      expect(rows[1]).toHaveTextContent("속성 단일|기준 미정");
      expect(rows[2]).toHaveTextContent("속성 –|기준 미정");

      // 미완료: [입력][빼기], 완료 글자 없음. 완료: [수정][빼기], `완료` 글자와 초록 테두리
      expect(within(rows[0]).getAllByRole("button").map((b) => b.textContent)).toEqual(["입력", "빼기"]);
      expect(within(rows[0]).queryByText("완료")).not.toBeInTheDocument();
      expect(rows[0]).toHaveClass("border-line");
      expect(within(rows[1]).getAllByRole("button").map((b) => b.textContent)).toEqual(["수정", "빼기"]);
      expect(within(rows[1]).getByText("완료")).toBeInTheDocument();
      expect(rows[1]).toHaveClass("border-done");

      // 기록 없음 `– | –`, 있으면 랭크·달성률
      expect(rows[0]).toHaveTextContent("––");
      expect(rows[1]).toHaveTextContent("EXC");
      expect(rows[1]).toHaveTextContent("MAX");

      // 높이는 곡명 길이·기록 유무와 상관없이 같고, 곡명은 한 줄 말줄임, 눌리는 영역을 넓힌 버튼
      for (const row of rows) expect(row).toHaveClass("h-[68px]");
      expect(within(rows[2]).getByRole("link").querySelector("span")).toHaveClass("truncate");
      for (const b of within(rows[0]).getAllByRole("button")) {
        expect(b).toHaveClass("h-[26px]", "after:-inset-1.5");
      }
    });

    it("줄마다 서열표의 속성 글자를 보여 주고, 서열표에 없는 채보는 속성을 비운다", async () => {
      listed = [item(1, { pattern: "복합" }), item(2, { pattern: null, tier: null })];
      renderWith(<SetlistTab userId={1} />);

      const list = await screen.findByRole("list", { name: "세트리스트" });
      const rows = within(list).getAllByRole("listitem");
      expect(rows[0]).toHaveTextContent("복합");
      expect(rows[1]).not.toHaveTextContent("복합");
      expect(rows[1]).not.toHaveTextContent("단일");
    });

    it("데스크톱(lg 이상)은 두 열: 왼쪽 검색·추천, 오른쪽 내 세트리스트. 모바일은 한 줄로 쌓는다", async () => {
      listed = [item(1)];
      renderWith(<SetlistTab userId={1} />);
      const list = await screen.findByRole("list", { name: "세트리스트" });
      const search = screen.getByRole("region", { name: "곡 검색해서 담기" });
      const recommend = screen.getByRole("region", { name: "내 실력대 추천" });
      const root = search.parentElement!.parentElement!;
      expect(root).toHaveClass("flex-col", "lg:grid", "lg:grid-cols-2");
      // 검색과 추천은 같은 왼쪽 묶음, 세트리스트는 다른(오른쪽) 묶음이다
      expect(recommend.parentElement).toBe(search.parentElement);
      expect(root).toContainElement(list);
      expect(search.parentElement).not.toContainElement(list);
      // 모바일 순서(검색 → 추천 → 세트리스트)는 DOM 순서 그대로다
      expect(search.compareDocumentPosition(recommend) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(recommend.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("비어 있으면 담는 방법을 안내하고 비우기 버튼은 막혀 있다", async () => {
      renderWith(<SetlistTab userId={1} />);
      expect(await screen.findByText(/담은 곡이 없습니다/)).toBeInTheDocument();
      expect(screen.getByText(/위 검색창에서/)).toBeInTheDocument();
      expect(screen.getByText("담은 곡이 없습니다. 위 검색창에서 오늘 플레이할 곡을 찾아 담아 주세요.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "완료한 곡 비우기" })).toBeDisabled();
    });

    it("완료한 곡이 있으면 비우기를 눌러 DELETE /setlist/done을 보낸다", async () => {
      listed = [item(1, { done: true }), item(2)];
      renderWith(<SetlistTab userId={1} />);
      const button = await screen.findByRole("button", { name: "완료한 곡 비우기" });
      expect(button).toBeEnabled();

      fireEvent.click(button);

      await waitFor(() => expect(calls("DELETE").some(([input]) => String(input).endsWith("/setlist/done"))).toBe(true));
    });

    it("줄의 빼기 버튼은 그 줄만 DELETE한다", async () => {
      listed = [item(1), item(2)];
      renderWith(<SetlistTab userId={1} />);
      fireEvent.click(await screen.findByRole("button", { name: "곡02 세트리스트에서 빼기" }));

      await waitFor(() => expect(calls("DELETE")).toHaveLength(1));
      expect(String(calls("DELETE")[0][0])).toMatch(/\/setlist\/2$/);
    });

    it("곡이 많으면 10개씩 나눠 보인다", async () => {
      listed = Array.from({ length: 23 }, (_, i) => item(i + 1));
      renderWith(<SetlistTab userId={1} />);

      const list = await screen.findByRole("list", { name: "세트리스트" });
      expect(within(list).getAllByRole("listitem")).toHaveLength(10);
      expect(screen.getByText("1 / 3")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "다음" }));
      expect(within(screen.getByRole("list", { name: "세트리스트" })).getByText("곡11")).toBeInTheDocument();
    });

    it("기록 입력을 누르면 그 채보의 기록 등록 창이 열린다", async () => {
      listed = [item(1)];
      renderWith(<SetlistTab userId={1} />);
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
      renderWith(<SetlistTab userId={1} />);
      fireEvent.click(await screen.findByRole("button", { name: "곡01 기록 입력" }));
      fireEvent.change(await screen.findByLabelText("달성률"), { target: { value: "9650" } });
      fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));

      fireEvent.click(await screen.findByRole("button", { name: "다음 곡 ›" }));
      expect(await screen.findByText("곡02", { selector: "dialog p" })).toBeInTheDocument();
      expect(await screen.findByLabelText("달성률")).toHaveValue("");
    });
  });
  describe("곡 검색해서 담기", () => {
    const search = (text: string) => fireEvent.change(screen.getByRole("searchbox", { name: "곡 검색" }), { target: { value: text } });
    const searchCalls = () => fetchMock.mock.calls.filter(([input]) => String(input).includes("/songs/charts"));

    it("검색어가 없으면 검색을 요청하지 않는다", async () => {
      renderWith(<SetlistTab userId={1} />);
      await screen.findByText(/담은 곡이 없습니다/);
      expect(searchCalls()).toHaveLength(0);
    });

    it("검색하면 채보 목록이 나오고 담기를 누르면 POST로 그 채보를 담는다", async () => {
      found = [chartRow(55, "테스트곡")];
      renderWith(<SetlistTab userId={1} />);
      await screen.findByText(/담은 곡이 없습니다/);

      search("테스트");
      const button = await screen.findByRole("button", { name: "테스트곡 세트리스트에 담기" });
      expect(String(searchCalls()[0][0])).toContain("q=%ED%85%8C%EC%8A%A4%ED%8A%B8"); // 검색어 "테스트"
      fireEvent.click(button);

      await waitFor(() => expect(calls("POST")).toHaveLength(1));
      expect(JSON.parse(String(calls("POST")[0][1]?.body))).toEqual({ songDifficultyId: 55 });
    });

    it("이미 담은 채보는 담김 글자로 보이고 누를 수 없다", async () => {
      listed = [item(5, { songDifficultyId: 55, title: "테스트곡" })];
      found = [chartRow(55, "테스트곡")];
      renderWith(<SetlistTab userId={1} />);
      await screen.findByRole("list", { name: "세트리스트" });

      search("테스트");
      const button = await screen.findByRole("button", { name: "테스트곡 세트리스트에 담김" });
      expect(button).toBeDisabled();
      expect(button).toHaveTextContent("담김");
    });

    it("30곡이 차 있으면 담기를 모두 막고 안내한다", async () => {
      listed = Array.from({ length: 30 }, (_, i) => item(i + 1));
      found = [chartRow(999, "새곡")];
      renderWith(<SetlistTab userId={1} />);
      await screen.findByRole("list", { name: "세트리스트" });

      search("새");
      expect(await screen.findByRole("button", { name: "새곡 세트리스트에 담기" })).toBeDisabled();
      expect(screen.getByText(/30곡이 모두 담겨 있습니다/)).toBeInTheDocument();
    });

    it("검색 결과가 없으면 안내한다", async () => {
      renderWith(<SetlistTab userId={1} />);
      await screen.findByText(/담은 곡이 없습니다/);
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

    it("평균 난이도와 SS 기준·S 기준 두 묶음을 보여 주고, 기록이 없으면 글자로 알린다", async () => {
      recommended = based({
        ssChallenge: [rec(1), rec(2, { mine: { rate: 90.5, fullCombo: false, stage: "S" } })],
        sFill: [rec(3, { tier: 6.6 })],
      });
      renderWith(<SetlistTab userId={1} />);

      const section = await screen.findByRole("region", { name: "내 실력대 추천" });
      expect(await within(section).findByText(/내 평균 난이도 .*기준입니다/)).toHaveTextContent("6.2");
      // 문장 끝에 `?` 설명 버튼(서열표 첫 화면·홈 진행도 카드와 같은 컴포넌트·같은 문구)
      expect(within(section).getByRole("button", { name: "내 평균 난이도 설명 보기" })).toBeInTheDocument();
      expect(within(section).getByRole("heading", { name: /SS 기준/ })).toHaveTextContent("평균 \u22120.6 ~ \u22120.1");
      expect(within(section).getByRole("heading", { name: /^S 기준/ })).toHaveTextContent("평균 \u22120.1 ~ +0.4");
      const ss = within(within(section).getByRole("list", { name: "SS 기준 추천" })).getAllByRole("listitem");
      expect(ss[0]).toHaveTextContent("추천곡1");
      expect(ss[0]).toHaveTextContent("––"); // 기록이 없으면 `[– | –]` 알약(`기록 없음` 글자는 쓰지 않는다)
      expect(ss[0]).not.toHaveTextContent("기록 없음");
      expect(ss[1]).toHaveTextContent("90.50");
      expect(ss[1]).toHaveTextContent("S");
      const s = within(within(section).getByRole("list", { name: "S 기준 추천" })).getAllByRole("listitem");
      expect(s[0]).toHaveTextContent("추천곡3");
    });

    it("같은 티어대 근거(D89): 근거 줄은 소제목·사유 칩·인원 한 줄과 함께 앞에, 근거 없는 줄은 `내 평균 난이도 근처` 아래에 온다", async () => {
      recommended = based({
        ssChallenge: [
          rec(1, { reason: "PEER_TIER", peerUsers: 12 }),
          rec(2, { reason: "PEER_TIER", peerUsers: 7 }),
          rec(3, { reason: "NEAR_AVERAGE", peerUsers: null }),
        ],
        sFill: [],
      });
      renderWith(<SetlistTab userId={1} />);

      const ss = await screen.findByRole("list", { name: /SS 기준/ });
      const rows = within(ss).getAllByRole("listitem"); // 소제목(presentation)은 세지 않는다
      expect(rows).toHaveLength(3);
      expect(rows[0]).toHaveTextContent("같은 티어대 다수 반영");
      expect(rows[0]).toHaveTextContent("비슷한 실력대 12명이 레이팅에 반영");
      expect(rows[1]).toHaveTextContent("비슷한 실력대 7명이 레이팅에 반영");
      expect(rows[2]).toHaveTextContent("내 평균 난이도 근처");
      expect(rows[2]).not.toHaveTextContent("명이 레이팅에 반영");
      expect(within(ss).getByText(/같은 실력대가 많이 반영한 곡/)).toBeInTheDocument();
      expect(within(ss).getByText(/근거 인원 부족/)).toBeInTheDocument();
    });

    it("근거 있는 줄이 없으면 소제목 없이 예전 모양에 사유 칩만 붙는다", async () => {
      recommended = based({ ssChallenge: [rec(1, { reason: "NEAR_AVERAGE" })], sFill: [] });
      renderWith(<SetlistTab userId={1} />);

      const ss = await screen.findByRole("list", { name: /SS 기준/ });
      expect(within(ss).getAllByRole("listitem")[0]).toHaveTextContent("내 평균 난이도 근처");
      expect(within(ss).queryByText(/근거 인원 부족/)).not.toBeInTheDocument();
      expect(within(ss).queryByText(/같은 실력대가 많이 반영한 곡/)).not.toBeInTheDocument();
    });

    it("사유가 없는 줄(옛 응답·신규)에는 칩을 달지 않는다", async () => {
      recommended = based({ ssChallenge: [rec(1)], sFill: [] });
      renderWith(<SetlistTab userId={1} />);

      const ss = await screen.findByRole("list", { name: /SS 기준/ });
      expect(within(ss).getAllByRole("listitem")[0]).not.toHaveTextContent("내 평균 난이도 근처");
    });

    it("추천 줄에도 속성 글자를 보여 준다", async () => {
      recommended = based({ ssChallenge: [rec(1, { pattern: "이중" })], sFill: [rec(2, { pattern: null })] });
      renderWith(<SetlistTab userId={1} />);

      const ss = await screen.findByRole("list", { name: /SS 기준/ });
      expect(within(ss).getAllByRole("listitem")[0]).toHaveTextContent("이중");
    });

    it("추천 줄도 공통 줄(D64): 68px, `속성 | 서열 난이도`, 기록 없음은 `[– | –]`, `담기`/`담김`(담김은 초록 테두리·글자)", async () => {
      listed = [item(1, { songDifficultyId: 1 })]; // 추천 1번 채보는 세트리스트에 담겨 있다
      recommended = based({ ssChallenge: [rec(1, { pattern: "복합", tier: 5.4 }), rec(2)], sFill: [] });
      renderWith(<SetlistTab userId={1} />);

      const ss = await screen.findByRole("list", { name: /SS 기준/ });
      const rows = within(ss).getAllByRole("listitem");
      for (const row of rows) expect(row).toHaveClass("h-[68px]");
      expect(rows[0]).toHaveTextContent("속성 복합|기준 5.4");
      expect(rows[0]).not.toHaveTextContent("기록 없음");
      expect(rows[0]).toHaveTextContent("––");
      const added = within(rows[0]).getByRole("button");
      expect(added).toHaveTextContent("담김");
      expect(added).toBeDisabled();
      expect(added).toHaveClass("border-done", "text-done-text");
      const add = within(rows[1]).getByRole("button");
      expect(add).toHaveTextContent("담기");
      expect(add).toHaveClass("border-ctl");
      expect(add).toHaveClass("h-[26px]", "after:-inset-1.5");
    });

    it("추천 곡명을 누르면 그 채보의 곡 상세로 간다", async () => {
      recommended = based({ ssChallenge: [rec(1, { songId: 9, songDifficultyId: 91, title: "링크곡" })], sFill: [] });
      renderWith(<SetlistTab userId={1} />);

      const ss = await screen.findByRole("list", { name: /SS 기준/ });
      expect(within(ss).getByRole("link", { name: /링크곡/ })).toHaveAttribute("href", "/songs/9?from=table&chart=91");
    });

    it("추천할 채보가 없는 묶음은 안내한다", async () => {
      recommended = based({ ssChallenge: [rec(1)] });
      renderWith(<SetlistTab userId={1} />);

      const section = await screen.findByRole("region", { name: "내 실력대 추천" });
      expect(await within(section).findByRole("list", { name: "SS 기준 추천" })).toBeInTheDocument();
      expect(within(section).getByText("추천할 채보가 없습니다.")).toBeInTheDocument();
    });

    it("서열표가 없으면 추천할 수 없다는 안내만 보인다", async () => {
      renderWith(<SetlistTab userId={1} />);

      const section = await screen.findByRole("region", { name: "내 실력대 추천" });
      expect(await within(section).findByText(/아직 추천할 수 없습니다/)).toBeInTheDocument();
      expect(within(section).queryByRole("button")).toBeNull();
    });

    it("단일/그 외 데이터가 모자라면 개수와 함께 더 채워 달라고 안내하고 목록은 없다", async () => {
      recommended = { ...NO_BASE, status: "INSUFFICIENT", ratedSingle: 3, ratedOther: 8 };
      renderWith(<SetlistTab userId={1} />);

      const section = await screen.findByRole("region", { name: "내 실력대 추천" });
      const text = await within(section).findByText(/데이터가 적어 추천하기 어렵습니다/);
      expect(text).toHaveTextContent("단일 3/5곡");
      expect(text).toHaveTextContent("그 외 8/9곡");
      expect(text).toHaveTextContent("기록을 더 채워 주세요");
      expect(within(section).queryByRole("list")).toBeNull();
    });

    it("기록이 없는 신규는 입문 난이도 이하의 S 기준만 보여 주고 SS 기준은 없다", async () => {
      recommended = based({ status: "STARTER", baseTier: 5.2, sFill: [rec(4, { tier: 5.1 })] });
      renderWith(<SetlistTab userId={1} />);

      const section = await screen.findByRole("region", { name: "내 실력대 추천" });
      expect(await within(section).findByText(/아직 레이팅에 든 기록이 없어/)).toHaveTextContent("5.2");
      expect(within(section).getByRole("heading", { name: /^S 기준/ })).toHaveTextContent("기준 난이도 5.2 이하");
      expect(within(section).queryByRole("heading", { name: /SS 기준/ })).toBeNull();
      expect(within(within(section).getByRole("list", { name: "S 기준 추천" })).getAllByRole("listitem")[0]).toHaveTextContent("추천곡4");
    });

    it("범위 조정을 열어 값을 바꿔 저장하면 PUT으로 보내고 추천을 다시 불러온다", async () => {
      recommended = based({ ssChallenge: [rec(1)] });
      renderWith(<SetlistTab userId={1} />);

      fireEvent.click(await screen.findByRole("button", { name: /범위 조정/ }));
      const form = screen.getByRole("form", { name: "추천 범위 조정" });
      expect(within(form).getByLabelText("SS 기준 하위 값")).toHaveValue("-0.6");
      expect(within(form).getByLabelText("S 기준 상위 값")).toHaveValue("0.4");
      fireEvent.change(within(form).getByLabelText("SS 기준 하위 값"), { target: { value: "-1" } });
      fireEvent.change(within(form).getByLabelText("S 기준 상위 값"), { target: { value: "0.75" } });
      fireEvent.click(within(form).getByRole("button", { name: "저장" }));

      await waitFor(() => expect(rangeCalls("PUT")).toHaveLength(1));
      expect(JSON.parse(String(rangeCalls("PUT")[0][1]?.body))).toEqual({ ssMin: -1, ssMax: -0.1, sMin: -0.1, sMax: 0.75 });
      await waitFor(() => expect(recommendCalls().length).toBeGreaterThanOrEqual(2));
      await waitFor(() => expect(screen.queryByRole("form", { name: "추천 범위 조정" })).toBeNull());
    });

    it("하위 값이 상위 값보다 크거나 형식·범위가 틀리면 저장하지 않고 안내한다", async () => {
      recommended = based();
      renderWith(<SetlistTab userId={1} />);

      fireEvent.click(await screen.findByRole("button", { name: /범위 조정/ }));
      const form = screen.getByRole("form", { name: "추천 범위 조정" });
      fireEvent.change(within(form).getByLabelText("SS 기준 하위 값"), { target: { value: "0" } });
      fireEvent.change(within(form).getByLabelText("S 기준 하위 값"), { target: { value: "abc" } });
      fireEvent.change(within(form).getByLabelText("S 기준 상위 값"), { target: { value: "3.5" } });
      fireEvent.click(within(form).getByRole("button", { name: "저장" }));

      expect(await within(form).findByText("하위 값은 상위 값보다 클 수 없습니다.")).toBeInTheDocument();
      expect(within(form).getByText(/숫자로 입력해 주세요/)).toBeInTheDocument();
      expect(within(form).getByText(/사이로 입력해 주세요/)).toBeInTheDocument();
      expect(rangeCalls("PUT")).toHaveLength(0);
    });

    it("직접 정한 범위면 안내가 보이고 기본값으로 누르면 DELETE로 되돌린다. 기본 범위일 땐 막혀 있다", async () => {
      recommended = based({ customRange: true, ssMin: -1 });
      renderWith(<SetlistTab userId={1} />);

      expect(await screen.findByText("직접 정한 범위를 쓰고 있습니다.")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /범위 조정/ }));
      const form = screen.getByRole("form", { name: "추천 범위 조정" });
      expect(within(form).getByLabelText("SS 기준 하위 값")).toHaveValue("-1");
      fireEvent.click(within(form).getByRole("button", { name: "기본값으로" }));

      await waitFor(() => expect(rangeCalls("DELETE")).toHaveLength(1));
    });

    it("기본 범위일 때는 기본값으로 버튼이 막혀 있고, 신규(STARTER)·데이터 부족 화면에는 범위 조정이 없다", async () => {
      recommended = based();
      const first = renderWith(<SetlistTab userId={1} />);
      fireEvent.click(await screen.findByRole("button", { name: /범위 조정/ }));
      expect(screen.getByRole("button", { name: "기본값으로" })).toBeDisabled();
      first.unmount();

      recommended = based({ status: "STARTER", baseTier: 5.2 });
      renderWith(<SetlistTab userId={1} />);
      await screen.findByText(/아직 레이팅에 든 기록이 없어/);
      expect(screen.queryByRole("button", { name: /범위 조정/ })).toBeNull();
    });

    it("담기를 누르면 그 채보를 POST로 담고 추천을 다시 불러온다", async () => {
      recommended = based({ ssChallenge: [rec(7)] });
      renderWith(<SetlistTab userId={1} />);

      fireEvent.click(await screen.findByRole("button", { name: "추천곡7 세트리스트에 담기" }));

      await waitFor(() => expect(calls("POST")).toHaveLength(1));
      expect(JSON.parse(String(calls("POST")[0][1]?.body))).toEqual({ songDifficultyId: 7 });
      await waitFor(() => expect(recommendCalls().length).toBeGreaterThanOrEqual(2)); // 담은 뒤 다시 불러온다
    });

    it("이미 담긴 채보는 담김으로 막고, 30곡이 차 있으면 담기를 모두 막는다", async () => {
      listed = Array.from({ length: 30 }, (_, i) => item(i + 1, { songDifficultyId: i === 0 ? 7 : 500 + i }));
      recommended = based({ ssChallenge: [rec(7), rec(8)] });
      renderWith(<SetlistTab userId={1} />);

      const added = await screen.findByRole("button", { name: "추천곡7 세트리스트에 담김" });
      expect(added).toBeDisabled();
      expect(screen.getByRole("button", { name: "추천곡8 세트리스트에 담기" })).toBeDisabled(); // 30곡이 찼다
    });

    it("SS 기준과 S 기준은 각자 쪽을 넘긴다: 한쪽의 다음을 눌러도 다른 쪽 번호는 그대로다", async () => {
      recommended = based({ ssChallenge: [rec(1)], sFill: [rec(2)], ssTotalPages: 2, sTotalPages: 3 });
      renderWith(<SetlistTab userId={1} />);

      const section = await screen.findByRole("region", { name: "내 실력대 추천" });
      const ss = (await within(section).findByRole("heading", { name: /SS 기준/ })).parentElement as HTMLElement;
      const s = within(section).getByRole("heading", { name: /^S 기준/ }).parentElement as HTMLElement;
      expect(within(ss).getByText("1 / 2")).toBeInTheDocument();
      expect(within(s).getByText("1 / 3")).toBeInTheDocument();

      fireEvent.click(within(s).getByRole("button", { name: "다음" }));
      await waitFor(() => expect(recommendCalls().some(([input]) => String(input).includes("ssPage=0") && String(input).includes("sPage=1"))).toBe(true));

      fireEvent.click(within(ss).getByRole("button", { name: "다음" }));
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
      expect(screen.getByRole("link", { name: "추천 더 보기" })).toHaveAttribute("href", "/me?tab=list");
    });

    it("READY가 아니면 아무것도 그리지 않는다", async () => {
      recommended = { ...NO_BASE, status: "INSUFFICIENT" };
      const { container } = renderWith(<HomePeerPicks userId={1} />);
      await waitFor(() => expect(fetchMock.mock.calls.some(([input]) => String(input).includes("/setlist/recommendations"))).toBe(true));
      expect(container).toBeEmptyDOMElement();
    });
  });
});
