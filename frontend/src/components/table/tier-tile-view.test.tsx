import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DifficultyTableView } from "@/components/table/DifficultyTableView";
import type { DifficultyTableResponse, TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import { resetTableTilesForTest } from "@/lib/table-tiles";
import { DEFAULT_VIEW_STATE, readTableReturn, resetTableReturnForTest } from "@/lib/table-view-state";

const table: DifficultyTableResponse = { id: 3, name: "SRN+ 서열표", instrumentPart: "GUITAR", noteOption: "SUPER_RANDOM_PLUS", status: "ACTIVE", revision: 1 };

function entry(id: number, over: Partial<TableEntryResponse> = {}): TableEntryResponse {
  return {
    entryId: id,
    songDifficultyId: id,
    songId: id,
    title: `곡${id}`,
    addedVersion: "V1",
    part: "GUITAR",
    difficulty: "MASTER",
    level: 9.5,
    tierUncertain: false,
    recommend: "상",
    recommendUncertain: false,
    pattern: "단일",
    patternUncertain: false,
    ratingEnabled: true,
    mine: null,
    ...over,
  };
}

/** 한 난이도 묶음: total개 중 recorded개에 기록이 있다. recommend 값을 바꾸면 기본 필터(상·중)에서 빠진다 */
function tier(value: number | null, recorded: number, total: number, recommend = "상"): TierGroupResponse {
  const entries = Array.from({ length: total }, (_, i) =>
    entry(Math.round((value ?? 0) * 100) + i, { recommend, mine: i < recorded ? { rate: 90, fullCombo: false, stage: "S" } : null }),
  );
  return { tier: value, total, recorded, exc: 0, fc: 0, ss: 0, sPlus: 0, s: recorded, belowS: 0, averageRecorded: null, averageWithZero: 0, entries };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("서열표 첫 화면 (타일 격자)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  /** 서열표 목록 · 전체 묶음 · 내 평균 난이도를 가짜로 돌려준다 */
  function serve(groups: TierGroupResponse[], playLevel: unknown = { status: "NEW_PLAYER", tier: null }) {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/skills/me/play-level")) return Promise.resolve(json(playLevel));
      if (url.includes("/entries")) return Promise.resolve(json({ content: groups, page: 0, size: 20, totalElements: groups.length, totalPages: 1 }));
      return Promise.resolve(json([table]));
    });
  }
  function renderView(userId = 1, props: Partial<Parameters<typeof DifficultyTableView>[0]> = {}) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <DifficultyTableView userId={userId} {...props} />
      </QueryClientProvider>,
    );
  }
  const tiles = () => within(screen.getByRole("list", { name: "난이도 목록" })).getAllByRole("link");
  const tileTiers = () => tiles().map((a) => a.textContent?.slice(0, 3));
  const calls = (part: string) => fetchMock.mock.calls.map((c) => String(c[0])).filter((u) => u.includes(part));

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    resetTableTilesForTest();
    resetTableReturnForTest();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("평균이 있으면 요약 카드에 `5.8 내 평균 난이도`와 `기록 n / 전체`, 어려운 순으로 평균 타일 위 3칸까지 보이고 그 위는 접힌다", async () => {
    // 4.9 ~ 7.0 22개 난이도, 곡 10개씩. 기록 수는 난이도 순서대로 0,1,2,...,10,10,10... (합계는 아래에서 센다)
    const groups = Array.from({ length: 22 }, (_, i) => tier((49 + i) / 10, Math.min(i, 10), 10));
    const sum = groups.reduce((acc, g) => acc + g.recorded, 0);
    serve(groups, { status: "READY", tier: 5.84 });
    renderView();

    expect(await screen.findAllByText("내 평균 난이도")).toHaveLength(2); // 요약 카드 + 평균 타일의 숨은 글자
    // 요약 카드의 라벨 옆에 `?` 설명 버튼이 하나 있다(타일 줄·곡 줄에는 없다)
    expect(screen.getAllByRole("button", { name: "내 평균 난이도와 막대 설명 보기" })).toHaveLength(1);
    expect(document.querySelector(".text-3xl")).toHaveTextContent("5.8"); // 서버 평균 5.84를 0.1 단위로
    expect(screen.getByText(`기록 ${sum} / 220곡`)).toBeInTheDocument();
    expect(screen.queryByText(/처음이라면/)).toBeNull();
    expect(tileTiers()).toEqual(["6.1", "6.0", "5.9", "5.8", "5.7", "5.6", "5.5", "5.4", "5.3", "5.2", "5.1", "5.0", "4.9"]);
    expect(document.querySelector("[data-average='true']")).toHaveTextContent("5.8");
    expect(screen.getByRole("button", { name: /더 높은 난이도 9개 6\.2~7\.0/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^정렬: 어려운 순/ })).toBeInTheDocument();
    expect(screen.queryByText("정렬: 어려운 순")).toBeNull(); // 직접 바꾸기 전에는 글자로 적지 않는다
    fireEvent.click(screen.getByRole("button", { name: /더 높은 난이도/ }));
    expect(tiles()).toHaveLength(22);
  });

  it("문단(p) 안에 문단이나 상자가 들어가지 않는다 (HTML 오류 방지, 출처 줄)", async () => {
    serve([tier(5.8, 1, 2)], { status: "READY", tier: 5.8 });
    renderView();
    await screen.findAllByText("내 평균 난이도");
    // `?` 설명을 연 상태까지 본다(설명 상자가 문단 안에 들어가는 자리라서)
    fireEvent.click(screen.getByRole("button", { name: "내 평균 난이도와 막대 설명 보기" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(document.querySelectorAll("p p, p div")).toHaveLength(0);
  });

  it("평균은 새로 계산하지 않고 세트리스트 추천과 같은 서버 값(/skills/me/play-level)을 쓴다", async () => {
    serve([tier(5.8, 1, 2)], { status: "READY", tier: 5.8 });
    renderView();
    await screen.findAllByText("내 평균 난이도");
    expect(calls("/skills/me/play-level")).toHaveLength(1);
    expect(calls("/skills/me").filter((u) => !u.includes("/play-level"))).toHaveLength(0); // 레이팅 목록(/skills/me)을 따로 받아 계산하지 않는다
  });

  it("타일에는 기록/전체가 보이고 누르면 폴더로 간다. 완료는 `완료` 숨은 글자가 있고, 미정 묶음은 타일이 없다", async () => {
    serve([tier(5.9, 0, 3), tier(5.8, 3, 3), tier(null, 2, 2)]);
    renderView();
    await screen.findByRole("list", { name: "난이도 목록" });
    const links = tiles();
    expect(links).toHaveLength(2); // 미정 타일 없음
    const done = screen.getByRole("link", { name: /^5\.8/ });
    expect(done).toHaveAttribute("href", "/table/folder/5.8");
    expect(done).toHaveTextContent("3/3");
    expect(done).toHaveTextContent("완료");
    expect(screen.getByRole("link", { name: /^5\.9/ })).toHaveTextContent("기록 없음");
    expect(screen.getByRole("link", { name: /^5\.9/ })).not.toHaveTextContent("완료");
  });

  it("기록이 없으면(NEW_PLAYER) 맨 위가 `처음이라면 5.0부터 시작하는 것을 추천합니다`, 쉬운 순 기본이고 평균 타일·깜빡임·접힘이 없다", async () => {
    const groups = Array.from({ length: 22 }, (_, i) => tier((49 + i) / 10, 0, 2));
    serve(groups, { status: "NEW_PLAYER", tier: null });
    renderView();
    expect(await screen.findByText("처음이라면 5.0부터 시작하는 것을 추천합니다")).toBeInTheDocument();
    expect(screen.queryByText("내 평균 난이도")).toBeNull();
    expect(screen.getByRole("button", { name: /^정렬: 쉬운 순/ })).toBeInTheDocument();
    expect(tileTiers()[0]).toBe("4.9");
    expect(tiles()).toHaveLength(22);
    expect(document.querySelector("[data-average]")).toBeNull();
    expect(document.querySelector(".tile-glow")).toBeNull();
    expect(screen.queryByRole("button", { name: /더 (높은|낮은) 난이도/ })).toBeNull();
  });

  it("비로그인이면 평균을 묻지 않고 시작 안내 + 쉬운 순으로 보인다", async () => {
    serve([tier(5.0, 0, 2), tier(5.1, 0, 2)]);
    renderView(0);
    expect(await screen.findByText("처음이라면 5.0부터 시작하는 것을 추천합니다")).toBeInTheDocument();
    expect(calls("/skills/me")).toHaveLength(0); // 평균(play-level)도 묻지 않는다
    expect(tileTiers()).toEqual(["5.0", "5.1"]);
  });

  it("평균 근거가 모자란 기록 있는 사용자(INSUFFICIENT)는 기록 수만 보이고 시작 안내는 없다", async () => {
    serve([tier(5.0, 2, 4), tier(5.1, 1, 4)], { status: "INSUFFICIENT", tier: null });
    renderView();
    expect(await screen.findByText("기록 3 / 8곡")).toBeInTheDocument();
    expect(screen.queryByText(/처음이라면/)).toBeNull();
    expect(document.querySelector("[data-average]")).toBeNull();
  });

  it("평균을 못 받아도(서버 오류) 타일은 평균 없이 그려진다", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/skills/me/play-level")) return Promise.resolve(json({ code: "INTERNAL", message: "오류", timestamp: "t" }, 500));
      if (url.includes("/entries")) return Promise.resolve(json({ content: [tier(5.8, 1, 2)], page: 0, size: 20, totalElements: 1, totalPages: 1 }));
      return Promise.resolve(json([table]));
    });
    renderView();
    await screen.findByRole("list", { name: "난이도 목록" });
    expect(document.querySelector("[data-average]")).toBeNull();
  });

  it("정렬 아이콘을 누르면 보기 상태(order)로 알리고, 받은 순서로 타일이 다시 놓이며 순서가 글자로 보인다", async () => {
    serve([tier(5.0, 0, 2), tier(5.1, 0, 2), tier(5.2, 0, 2)]);
    const onStateChange = vi.fn();
    const { rerender } = renderView(1, { state: DEFAULT_VIEW_STATE, onStateChange });
    await screen.findByRole("list", { name: "난이도 목록" });
    expect(tileTiers()).toEqual(["5.0", "5.1", "5.2"]);
    fireEvent.click(screen.getByRole("button", { name: "정렬: 쉬운 순. 누르면 어려운 순으로 바꿉니다." }));
    expect(onStateChange).toHaveBeenLastCalledWith({ ...DEFAULT_VIEW_STATE, order: "hard" });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rerender(
      <QueryClientProvider client={client}>
        <DifficultyTableView userId={1} state={{ ...DEFAULT_VIEW_STATE, order: "hard" }} onStateChange={onStateChange} />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(tileTiers()).toEqual(["5.2", "5.1", "5.0"]));
    expect(screen.getByRole("status")).toHaveTextContent("정렬: 어려운 순");
  });

  it("필터 아이콘으로 필터를 열고, 바꾸면 서버에 다시 묻지 않고 타일의 기록/전체가 바뀐다", async () => {
    // 5.8: 상 2곡(기록 1) + 하 2곡(기록 0). 기본 필터(상·중)에서는 1/2, 추천 `전체`로 풀면 1/4
    const mixed = tier(5.8, 1, 2);
    const low = tier(5.8, 0, 2, "하");
    serve([{ ...mixed, total: 4, entries: [...mixed.entries, ...low.entries] }]);
    renderView();
    await screen.findByRole("list", { name: "난이도 목록" });
    expect(screen.queryByRole("group", { name: "추천" })).toBeNull(); // 처음에는 접혀 있다
    expect(screen.queryByRole("group", { name: "평균 계산" })).toBeNull(); // 이 화면에는 평균 계산 토글이 없다
    expect(screen.getByRole("link", { name: /^5\.8/ })).toHaveTextContent("1/2");
    const before = fetchMock.mock.calls.length;

    const button = screen.getByRole("button", { name: /^필터/ });
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveAccessibleName("필터"); // 처음 값(추천 상·중)은 세지 않는다
    expect(button).toHaveTextContent("");
    expect(screen.getByText("속성은 SRN+ 옵션 사용 기준")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("group", { name: "추천" })).getByRole("button", { name: "전체" }));
    expect(screen.getByRole("link", { name: /^5\.8/ })).toHaveTextContent("1/4");
    expect(button).toHaveAccessibleName("필터"); // 푼 것도 건 조건이 아니다
    fireEvent.click(within(screen.getByRole("group", { name: "추천" })).getByRole("button", { name: "상" }));
    expect(button).toHaveAccessibleName("필터 1개 적용");
    expect(button).toHaveTextContent("1");
    fireEvent.click(within(screen.getByRole("group", { name: "속성" })).getByRole("button", { name: "단일" }));
    expect(button).toHaveAccessibleName("필터 2개 적용");
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it("필터를 적용한 뒤 곡이 0개인 난이도는 타일을 만들지 않는다", async () => {
    serve([tier(5.8, 0, 2, "하"), tier(5.9, 1, 2)]);
    renderView();
    await screen.findByRole("list", { name: "난이도 목록" });
    expect(tileTiers()).toEqual(["5.9"]);
  });

  // 5.8: 상 2곡(기록 1) + 하 2곡, 5.9: 하 1곡, 미정: 하 1곡(화면에 없으므로 세지 않는다)
  const withLow = () => {
    const mixed = tier(5.8, 1, 2);
    const low = [entry(901, { recommend: "하" }), entry(902, { recommend: "하", pattern: "복합" })];
    return [{ ...mixed, total: 4, entries: [...mixed.entries, ...low] }, tier(5.9, 0, 1, "하"), tier(null, 0, 1, "하")];
  };

  it.each([["로그인", 1], ["비로그인", 0]])("기본 필터가 숨긴 `추천 하`를 한 줄로 알리고, `모두 보기`를 누르면 모두 보인다 (%s)", async (_name, userId) => {
    serve(withLow());
    renderView(userId);
    expect(await screen.findByText("추천 하 3곡을 숨겼습니다.")).toBeInTheDocument();
    expect(tileTiers()).toEqual(["5.8"]);
    const button = screen.getByRole("button", { name: "모두 보기" });
    expect(button).toHaveClass("min-h-11");
    fireEvent.click(button);
    expect(screen.queryByText(/숨겼습니다/)).toBeNull();
    expect(screen.queryByRole("button", { name: "모두 보기" })).toBeNull();
    expect(tileTiers()).toEqual(["5.8", "5.9"]);
    expect(screen.getByRole("link", { name: /^5\.8/ })).toHaveTextContent("1/4");
    expect(screen.getByRole("button", { name: /^필터/ })).toHaveFocus();
  });

  it("`모두 보기`는 추천 필터의 `전체`와 같은 보기 상태를 만들고, 순서 등 다른 상태는 그대로 둔다", async () => {
    serve(withLow());
    const onStateChange = vi.fn();
    renderView(1, { state: { ...DEFAULT_VIEW_STATE, order: "easy" }, onStateChange });
    fireEvent.click(await screen.findByRole("button", { name: "모두 보기" }));
    expect(onStateChange).toHaveBeenCalledTimes(1);
    expect(onStateChange).toHaveBeenCalledWith({ ...DEFAULT_VIEW_STATE, order: "easy", filters: { part: null, recommend: [], pattern: [] } });
  });

  it("숨긴 채보가 없으면 안내 줄이 없다", async () => {
    serve([tier(5.8, 1, 2)]);
    renderView();
    await screen.findByRole("list", { name: "난이도 목록" });
    expect(screen.queryByText(/숨겼습니다/)).toBeNull();
    expect(screen.queryByRole("button", { name: "모두 보기" })).toBeNull();
  });

  it("속성 필터도 걸렸으면 `필터로 N곡`이라고 적고, `모두 보기`가 두 필터를 함께 푼다", async () => {
    serve(withLow());
    const onStateChange = vi.fn();
    renderView(1, { state: { ...DEFAULT_VIEW_STATE, filters: { ...DEFAULT_VIEW_STATE.filters, pattern: ["복합"] } }, onStateChange });
    // 화면에 나올 수 있는 5곡 중 `상·중`이면서 `복합`인 곡은 없다
    expect(await screen.findByText("필터로 5곡을 숨겼습니다.")).toBeInTheDocument();
    expect(screen.getByText("조건에 맞는 채보가 없습니다.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "모두 보기" }));
    expect(onStateChange).toHaveBeenCalledWith({ ...DEFAULT_VIEW_STATE, filters: { part: null, recommend: [], pattern: [] } });
  });

  it("서열표 화면에는 `모두 펼치기` 버튼이 없고 출처 링크는 그대로 있다", async () => {
    serve([tier(5.8, 1, 2)]);
    renderView();
    await screen.findByRole("list", { name: "난이도 목록" });
    expect(screen.queryByRole("button", { name: "모두 펼치기" })).toBeNull();
    expect(screen.getByRole("link", { name: /イズニャン/ })).toHaveAttribute("href", "https://x.com/trist_is");
  });

  it("SRN+ 서열표가 없으면 안내 문구를 보여 준다", async () => {
    fetchMock.mockResolvedValue(json([{ ...table, noteOption: "NORMAL" }]));
    renderView();
    expect(await screen.findByText("SRN+ 서열표가 아직 없습니다.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "서열표" })).toBeInTheDocument();
  });

  it("서버 오류는 서버가 준 문구로 알려 준다", async () => {
    fetchMock.mockResolvedValue(json({ code: "INTERNAL", message: "서버에 문제가 생겼습니다.", timestamp: "t" }, 500));
    renderView();
    expect(await screen.findByRole("alert")).toHaveTextContent("서버에 문제가 생겼습니다.");
    expect(screen.getByRole("heading", { level: 1, name: "서열표" })).toBeInTheDocument();
  });

  it("서열표를 받기 전에도 제목과 제공 표기가 보인다 (2026-12-25)", () => {
    fetchMock.mockReturnValue(new Promise<Response>(() => {}));
    renderView();
    expect(screen.getByRole("heading", { level: 1, name: "서열표" })).toBeInTheDocument();
    expect(screen.getByText(/^서열표 제공/)).toBeInTheDocument();
    expect(screen.getByText("불러오는 중입니다.")).toBeInTheDocument();
  });

  it("첫 방문 안내 상자는 없고, 보이는 제목 `서열표` 하나와 그 아래 제공 표기가 있다 (2026-12-25)", async () => {
    serve([tier(5.8, 1, 2)]);
    renderView();
    await screen.findByRole("list", { name: "난이도 목록" });
    expect(screen.queryByRole("note")).toBeNull();
    const h1 = screen.getByRole("heading", { level: 1 }); // 하나만 있다
    expect(h1).toHaveTextContent(/^서열표$/);
    expect(h1).toHaveClass("text-xl", "font-semibold", "text-fg"); // 곡 목록 제목과 같은 모양
    expect(h1).not.toHaveClass("sr-only");
    const credit = screen.getByText(/^서열표 제공/);
    expect(h1.compareDocumentPosition(credit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("SRN+ 서열표")).toHaveClass("sr-only"); // 표 이름은 화면 읽기용
    expect(screen.queryByText("속성은 SRN+ 옵션 사용 기준")).toBeNull(); // 필터 안에만 있다
  });

  it("요약 카드의 숫자는 필터와 무관하고, `폴더 열기`는 평균 난이도 폴더로 간다", async () => {
    // 5.8: 상 2곡(기록 1) + 하 2곡(기록 1). 기본 필터에서는 타일이 1/2지만 요약은 2/4다
    const high = tier(5.8, 1, 2);
    const low = tier(5.8, 1, 2, "하");
    serve([{ ...high, total: 4, recorded: 2, s: 2, entries: [...high.entries, ...low.entries] }], { status: "READY", tier: 5.8 });
    renderView();
    const card = await screen.findByRole("region", { name: "내 서열표 요약" });
    expect(card).toHaveTextContent("기록 2 / 4곡");
    expect(card).toHaveTextContent("EXC 0, FC 0, SS 0, S+ 0, S 2, S 미만 0"); // 막대의 읽는 글자
    expect(screen.getByRole("link", { name: /^5\.8 1\/2/ })).toBeInTheDocument();
    const open = within(card).getByRole("link", { name: /5\.8 폴더 열기/ });
    expect(open).toHaveAttribute("href", "/table/folder/5.8");
    fireEvent.click(open);
    expect(readTableReturn()).toMatchObject({ query: "", unfolded: false }); // `←`로 돌아올 자리를 기억한다
  });

  it("평균 옆 `?` 하나에 평균 설명과 막대 설명이 함께 있다", async () => {
    serve([tier(5.8, 1, 2)], { status: "READY", tier: 5.8 });
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "내 평균 난이도와 막대 설명 보기" }));
    const box = screen.getByRole("dialog");
    expect(box).toHaveTextContent("내 레이팅 목록에 들어 있는 곡들의 서열표 레이팅 상수 난이도를 평균낸 값입니다.");
    expect(box).toHaveTextContent("막대는 단계별 기록 비율입니다. 타일을 누르면 해당 난이도 폴더로 이동합니다.");
  });

  it("기록이 없으면 요약 카드가 시작 안내와 5.0 폴더 링크가 되고 막대는 없다", async () => {
    serve([tier(5.0, 0, 2), tier(5.1, 0, 2)]);
    renderView(0);
    const card = await screen.findByRole("region", { name: "내 서열표 요약" });
    expect(card).toHaveTextContent("처음이라면 5.0부터 시작하는 것을 추천합니다");
    expect(within(card).getByRole("link", { name: /5\.0 폴더 열기/ })).toHaveAttribute("href", "/table/folder/5.0");
    expect(card.querySelector("[data-stage-bar]")).toBeNull();
    expect(within(card).getByRole("button", { name: "막대 설명 보기" })).toBeInTheDocument();
  });

  describe("검색 아이콘", () => {
    const icon = () => screen.getByRole("button", { name: "서열표 곡 검색" });

    it("누르면 검색칸이 펼쳐지고 초점이 들어간다. 빈칸이면 다시 눌러 접고, 글자가 있으면 접지 않는다", async () => {
      serve([tier(5.8, 1, 2)]);
      renderView();
      await screen.findByRole("list", { name: "난이도 목록" });
      expect(screen.queryByLabelText("곡 검색어")).toBeNull();
      expect(icon()).toHaveAttribute("aria-expanded", "false");
      fireEvent.click(icon());
      expect(icon()).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByLabelText("곡 검색어")).toHaveFocus();
      fireEvent.click(icon());
      expect(screen.queryByLabelText("곡 검색어")).toBeNull();

      fireEvent.click(icon());
      fireEvent.change(screen.getByLabelText("곡 검색어"), { target: { value: "네온" } });
      icon().focus();
      fireEvent.click(icon());
      expect(screen.getByLabelText("곡 검색어")).toHaveValue("네온");
      expect(screen.getByLabelText("곡 검색어")).toHaveFocus();
    });

    it("넓은 화면의 고정 버튼도 접힌 검색칸을 펼치고 초점을 옮긴다", async () => {
      serve([tier(5.8, 1, 2)]);
      renderView();
      await screen.findByRole("list", { name: "난이도 목록" });
      fireEvent.click(screen.getByRole("button", { name: "곡 검색" }));
      expect(screen.getByLabelText("곡 검색어")).toHaveFocus();
      expect(screen.getAllByRole("button", { name: "곡 검색" })).toHaveLength(1);
    });
  });
});
