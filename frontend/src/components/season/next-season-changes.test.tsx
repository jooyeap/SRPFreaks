import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextSeasonChangeCard } from "@/components/season/NextSeasonChangeCard";
import { NextSeasonChanges } from "@/components/season/NextSeasonChanges";
import type { NextSeasonChange, NextSeasonChart } from "@/lib/next-season-changes";

const row = (over: Partial<NextSeasonChange> = {}): NextSeasonChange => ({
  changedAt: "2026-12-31T03:00:00Z", created: false, songId: 1, title: "Sample Horizon", songDifficultyId: 1, part: "GUITAR", difficulty: "MASTER", level: 8.75,
  beforeTier: 5.8, afterTier: 5.7, beforePattern: "단일", afterPattern: "복합(단일)", beforeRecommend: "상", afterRecommend: "상", beforeRatingEnabled: true, afterRatingEnabled: true, ...over,
});
const rows = [
  row(),
  row({ songDifficultyId: 2, songId: 2, title: "샘플 멜로디", part: "BASS", beforeTier: 6.2, afterTier: 6.4, beforePattern: "이중", afterPattern: "이중" }),
  row({ songDifficultyId: 3, songId: 3, title: "Test Pattern", changedAt: "2026-12-30T03:00:00Z", afterTier: 5.8 }),
];
const chart = (over: Partial<NextSeasonChart> = {}): NextSeasonChart => ({
  songDifficultyId: 1, part: "GUITAR", difficulty: "MASTER", level: 8.75, inTable: true, tier: 5.8, pattern: "단일", changed: false, nextTier: 5.8, nextPattern: "단일",
  recommend: "상", nextRecommend: "상", ratingEnabled: true, nextRatingEnabled: true, ...over,
});
const page = (content: unknown[], over = {}) => ({ content, page: 0, size: 30, totalElements: content.length, totalPages: 1, ...over });
const json = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const COUNTS = { all: 3, tier: 2, pattern: 2, mine: 1 };

const fetchMock = vi.fn<typeof fetch>();
const onFilterChange = vi.fn();
let list: NextSeasonChange[] = rows;
let charts: NextSeasonChart[] = [];

beforeEach(() => {
  list = rows;
  charts = [chart(), chart({ songDifficultyId: 9, part: "BASS", difficulty: "EXTREME", level: 6.9, inTable: false, tier: null, pattern: null, nextTier: null, nextPattern: null, recommend: null, nextRecommend: null, ratingEnabled: null, nextRatingEnabled: null })];
  onFilterChange.mockReset();
  fetchMock.mockReset();
  fetchMock.mockImplementation((input, init) => {
    const url = String(input);
    if (init?.method === "DELETE") return Promise.resolve(json(null, 204));
    if (init?.method === "PUT") {
      const body = JSON.parse(String(init.body)) as { tierLabel: number | null; pattern: string | null; recommend: string | null; ratingEnabled: boolean };
      const changed = body.tierLabel !== 5.8 || body.pattern !== "단일" || body.recommend !== "상" || !body.ratingEnabled;
      charts = [chart({ changed, nextTier: body.tierLabel, nextPattern: body.pattern, nextRecommend: body.recommend, nextRatingEnabled: body.ratingEnabled }), charts[1]];
      return Promise.resolve(json(charts[0]));
    }
    if (url.includes("/admin/next-season-changes/charts")) return Promise.resolve(json(page([{ songId: 1, title: "Sample Horizon", charts }])));
    return Promise.resolve(json(page(list)));
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const wrap = (node: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>{node}</QueryClientProvider>
);
const show = (isAdmin: boolean, counts = COUNTS) =>
  render(wrap(<NextSeasonChanges viewerId={7} isAdmin={isAdmin} filter="all" onFilterChange={onFilterChange} counts={counts} />));
const puts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT").map(([url, init]) => [String(url).replace(/.*\/api\/v1/, ""), JSON.parse(String(init?.body))]);

describe("변경 탭 (D135)", () => {
  it("날짜별로 묶어 바뀐 폭과 값을 보여 주고, 테스터에게는 입력 버튼이 없다", async () => {
    show(false);
    const day = within(await screen.findByRole("region", { name: "2026-12-31" }));
    expect(day.getAllByRole("link")).toHaveLength(2);
    expect(day.getByText("▼ 0.1")).toBeInTheDocument();
    expect(day.getByText("▲ 0.2")).toBeInTheDocument();
    expect(day.getByRole("link", { name: /^Sample Horizon, .*0\.1 내려감/ })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "2026-12-30" })).getByText("속성")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ 채보 추가" })).toBeNull();
    expect(screen.queryByRole("button", { name: /수정/ })).toBeNull();
    expect(screen.queryByText(/적용/)).toBeNull();
  });

  it("필터 칩에 개수가 붙고 고르면 알린다", async () => {
    show(false);
    const group = within(screen.getByRole("group", { name: "변경 종류" }));
    expect(group.getAllByRole("button").map((b) => b.textContent)).toEqual(["전체 3", "난이도 2", "속성 2", "내 기록 1"]);
    fireEvent.click(group.getByRole("button", { name: "내 기록 1" }));
    expect(onFilterChange).toHaveBeenCalledWith("mine");
    await screen.findByRole("region", { name: "2026-12-31" });
  });

  it("변경이 없으면 안내만 있고 칩은 없다", async () => {
    list = [];
    show(true, { all: 0, tier: 0, pattern: 0, mine: 0 });
    expect(await screen.findByText("다음 시즌에 바뀔 예정인 채보가 없습니다.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "변경 종류" })).toBeNull();
    expect(screen.getByRole("button", { name: "+ 채보 추가" })).toBeInTheDocument();
  });

  it("채보 추가: 저장하면 검색어와 목록이 남은 찾기로 돌아오고 바꾼 채보를 센다", async () => {
    show(true);
    fireEvent.click(screen.getByRole("button", { name: "+ 채보 추가" }));
    expect(screen.getByRole("heading", { name: "다음 시즌에 바꿀 채보" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "곡명 검색" }), { target: { value: "sample" } });

    const outside = await screen.findByRole("button", { name: /서열표에 없어 바꿀 수 없습니다/ });
    expect(outside).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /5\.8 · 단일/ }));

    expect(screen.getByRole("heading", { name: "다음 시즌 값" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "저장하고 이어서" })).toBeDisabled(); // 아직 바꾼 것이 없다
    expect(screen.queryByRole("button", { name: "지금 값으로" })).toBeNull();
    fireEvent.change(screen.getByLabelText("레이팅 상수 난이도"), { target: { value: "5.7" } });
    fireEvent.change(screen.getByLabelText("속성"), { target: { value: "복합(단일)" } });
    expect(screen.getByText(/기준 5\.8.→.5\.7 · 상수 13\.00.→.12\.00/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "저장하고 이어서" }));

    expect(await screen.findByRole("heading", { name: "다음 시즌에 바꿀 채보" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "곡명 검색" })).toHaveValue("sample");
    expect(await screen.findByText(/→ 5\.7 · 복합\(단일\)/)).toBeInTheDocument();
    expect(screen.getByText(/이번에 바꾼 채보/)).toHaveTextContent("이번에 바꾼 채보 1");
    expect(puts()).toEqual([["/admin/next-season-changes/1", { tierLabel: 5.7, recommend: "상", pattern: "복합(단일)", ratingEnabled: true }]]);
  });

  it("목록의 수정: `저장`으로 닫히고, `지금 값으로`는 변경을 지운다", async () => {
    show(true);
    const edit = await screen.findByRole("button", { name: "Sample Horizon Guitar MAS 8.75 다음 시즌 값 수정" });
    fireEvent.click(edit);
    expect(screen.getByLabelText("레이팅 상수 난이도")).toHaveValue("5.7");
    expect(screen.getByText("5.8")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("레이팅 상수 난이도"), { target: { value: "" } }); // 미정으로 바꾼다
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "다음 시즌 값" })).toBeNull());
    expect(puts()).toEqual([["/admin/next-season-changes/1", { tierLabel: null, recommend: "상", pattern: "복합(단일)", ratingEnabled: true }]]);

    fireEvent.click(edit);
    fireEvent.click(screen.getByRole("button", { name: "지금 값으로" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "다음 시즌 값" })).toBeNull());
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE").map(([url]) => String(url))).toEqual([expect.stringMatching(/\/admin\/next-season-changes\/1$/)]);
  });

  it("추천도와 레이팅 반영: 지금 값과 미리보기를 보여 주고 네 값을 모두 보낸다", async () => {
    show(true);
    fireEvent.click(screen.getByRole("button", { name: "+ 채보 추가" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "곡명 검색" }), { target: { value: "sample" } });
    fireEvent.click(await screen.findByRole("button", { name: /5\.8 · 단일/ }));

    const toggle = screen.getByRole("switch", { name: "레이팅 반영" });
    expect(toggle).toBeChecked();
    expect(toggle).toHaveAccessibleDescription("지금 켜짐");
    expect(screen.getByLabelText("추천도")).toHaveAccessibleDescription("지금 상");
    fireEvent.click(toggle);
    fireEvent.change(screen.getByLabelText("추천도"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("속성"), { target: { value: "이중" } });
    // 속성과 추천은 한 줄, 반영은 다음 줄
    expect(screen.getByText(/^속성 단일.→.이중 · 추천 상.→.–$/)).toBeInTheDocument();
    expect(screen.getByText(/^레이팅 반영 켜짐.→.꺼짐$/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("속성"), { target: { value: "단일" } });
    fireEvent.click(screen.getByRole("button", { name: "저장하고 이어서" }));

    // 난이도와 속성이 그대로면 찾기 목록에는 바뀐 것만 나온다
    expect(await screen.findByText("→ 추천 – · 레이팅 반영 꺼짐")).toBeInTheDocument();
    expect(puts()).toEqual([["/admin/next-season-changes/1", { tierLabel: 5.8, recommend: null, pattern: "단일", ratingEnabled: false }]]);
  });

  it("목록: 추천도만·반영만 바뀐 줄의 표시와 글", async () => {
    list = [row({ afterTier: 5.8, afterPattern: "단일", beforeRecommend: "중" }), row({ songDifficultyId: 2, songId: 2, title: "Placeholder Beats", afterTier: 5.8, afterPattern: "단일", beforeRatingEnabled: false })];
    show(false);
    const recommend = within(await screen.findByRole("link", { name: /^Sample Horizon/ }));
    expect(recommend.getByText("추천")).toBeInTheDocument();
    expect(recommend.getByText(/^추천 중.→.상$/)).toBeInTheDocument();
    const rating = within(screen.getByRole("link", { name: /^Placeholder Beats/ }));
    expect(rating.getByText("반영")).toBeInTheDocument();
    expect(rating.getByText(/^레이팅 반영 꺼짐.→.켜짐$/)).toBeInTheDocument();
  });

  it("소수 둘째 자리는 저장하지 않고 이유를 보여 준다", async () => {
    show(true);
    fireEvent.click(await screen.findByRole("button", { name: /^Sample Horizon .* 수정$/ }));
    fireEvent.change(screen.getByLabelText("레이팅 상수 난이도"), { target: { value: "5.75" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(puts()).toEqual([]);
  });
});

describe("곡 상세의 다음 시즌 변경 카드 (D135)", () => {
  it("바뀔 채보가 있으면 값과 표시를 보여 주고, 없으면 그리지 않는다", async () => {
    list = [row()];
    const { unmount } = render(wrap(<NextSeasonChangeCard viewerId={7} songId={1} />));
    const card = within(await screen.findByRole("region", { name: "다음 시즌 변경" }));
    expect(card.getByText("▼ 0.1")).toBeInTheDocument();
    expect(card.getByText("0.1 내려감")).toBeInTheDocument();
    expect(card.getByText(/속성 단일/)).toBeInTheDocument();
    unmount();

    list = [];
    const { container } = render(wrap(<NextSeasonChangeCard viewerId={7} songId={1} />));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(container).toBeEmptyDOMElement();
  });
});
