import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImportProcessor, type DoneInfo } from "@/components/import/ImportProcessor";
import { RecordForm } from "@/components/record/RecordForm";
import { SaveResultCard, type SaveOutcome } from "@/components/record/SaveResultCard";
import { SeasonCandidates } from "@/components/season/SeasonCandidates";
import { SeasonImportResult } from "@/components/season/SeasonChangeRows";
import { SeasonScoreCard } from "@/components/season/SeasonScoreCard";
import { seasonItem, seasonRating } from "@/components/season/season-test-data";
import { RatedScore } from "@/components/table/RatedScore";
import type { TableEntryResponse } from "@/lib/api-types";
import { addPlays, clearHandoff, resetHandoffCache } from "@/lib/import-handoff";
import type { NextSeasonChartScore, NextSeasonPreviewResponse } from "@/lib/next-season";
import type { RecordResponse } from "@/lib/records";
import { seasonDiff, seasonListChange } from "@/lib/season-change";

vi.mock("@/lib/season-mode", async (original) => ({ ...(await original<object>()), useSeasonMode: () => true }));
vi.mock("@/components/AuthProvider", () => ({ useOptionalUser: () => ({ id: 7 }), useAuth: () => ({ status: "authenticated", user: { id: 7 } }) }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fetchMock = vi.fn<typeof fetch>();
const urls = () => fetchMock.mock.calls.map(([input]) => String(input));
const show = (node: ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>{node}</QueryClientProvider>);

const score = (over: Partial<NextSeasonChartScore> = {}): NextSeasonChartScore => ({
  songDifficultyId: 42, score: 228, group: "SINGLE", limit: 15, rank: 16, inList: false, entryLine: 230.5, gapToEntry: 2.5, ...over,
});
const preview: NextSeasonPreviewResponse = {
  notRatedReason: null, chartCount: 50, score: 199.99, group: "SINGLE", limit: 15, rank: 3, inList: true, entered: true, totalBefore: 10181.56, totalAfter: 10190.06, change: 8.5, currentRate: null,
};

/** 저장(POST)하기 전과 뒤의 서버 값을 나눠 준다 */
let saved = false;
let failAfter = false;
function serve() {
  fetchMock.mockImplementation((input, init) => {
    const url = String(input);
    if (init?.method === "POST") {
      saved = true;
      return Promise.resolve(
        json(url.includes("/record-imports/preview") || url.includes("/commit")
          ? { saved: 1, skipped: 0, skippedByReason: {}, excludedSongs: [], results: [{ index: 0, title: "A", saved: true, reason: null, previousBestRate: null }] }
          : { id: 1, songDifficultyId: 42, achievementRate: 95, fullCombo: false }),
      );
    }
    if (saved && failAfter) return Promise.resolve(json({ code: "INTERNAL_ERROR", message: "x" }, 500));
    if (url.includes("/next-season-rating/preview")) return Promise.resolve(json(preview));
    if (url.includes("/next-season-rating/charts")) return Promise.resolve(json({ chartCount: 50, charts: [saved ? score({ score: 245, rank: 2, inList: true, gapToEntry: null }) : score()] }));
    if (url.includes("/next-season-rating")) {
      const rating = seasonRating();
      return Promise.resolve(json(saved ? { ...rating, next: { ...rating.next, totalScore: 10196.06 } } : rating));
    }
    return Promise.resolve(json({ code: "NOT_FOUND", message: "없음" }, 404));
  });
}

beforeEach(() => {
  saved = false;
  failAfter = false;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  serve();
});
afterEach(() => vi.unstubAllGlobals());

const chart = { songDifficultyId: 42, title: "곡", part: "GUITAR", difficulty: "MASTER", level: 9.5, tier: 6.0, pattern: "단일" } as const;
const card = (season: SaveOutcome["season"], tier: number | null = 6) => (
  <SaveResultCard outcome={{ before: null, after: { rate: 95, fullCombo: false }, tier, ratingChange: null, season }} onClose={vi.fn()} />
);

describe("모드의 기록 입력과 저장 결과 (D133)", () => {
  it("입력 중 예상은 서버 값이고 색은 ÷ 50 기준이다. 지금 시즌 레이팅은 요청하지 않는다", async () => {
    show(<RecordForm chart={chart} userId={7} onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("달성률"), { target: { value: "8143" } });
    expect(await screen.findByText("199.99")).toHaveAttribute("data-tier", "IRIDESCENT");
    expect(screen.getByText("예상 레이팅 +8.50 · NEW")).toBeInTheDocument();
    expect(urls().some((url) => url.includes("songDifficultyId=42") && url.includes("achievement=81.43") && url.includes("fullCombo=false"))).toBe(true);
    expect(urls().some((url) => url.includes("/skills/me"))).toBe(false);
  });

  it("최고 기록을 낮게 고치는 중이면 합계 예상은 보이지 않는다", async () => {
    const record = { id: 5, songDifficultyId: 42, achievementRate: 90, fullCombo: false, playedAt: "2026-12-01T00:00:00Z", memo: null } as unknown as RecordResponse;
    fetchMock.mockImplementation((input) => Promise.resolve(json(String(input).includes("/preview") ? { ...preview, change: 0, entered: false, currentRate: 90 } : seasonRating())));
    show(<RecordForm chart={chart} record={record} userId={7} onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("달성률"), { target: { value: "8000" } });
    expect(await screen.findByText("199.99")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/레이팅 변화 없음/)).toBeNull());
  });

  it("저장하면 앞뒤 값이 서버 응답 그대로 넘어간다", async () => {
    const onSaved = vi.fn();
    show(<RecordForm chart={chart} userId={7} onSaved={onSaved} />);
    await waitFor(() => expect(urls().filter((url) => url.includes("/next-season-rating")).length).toBeGreaterThanOrEqual(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    fireEvent.change(screen.getByLabelText("달성률"), { target: { value: "9500" } });
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const { season, ratingSheet } = onSaved.mock.calls[0][1] as SaveOutcome;
    expect(season?.before).toMatchObject({ total: 10181.56, chart: { score: 228, inList: false } });
    expect(season?.after).toMatchObject({ total: 10196.06, chart: { score: 245, inList: true } });
    expect(ratingSheet).toBeNull();
  });

  it("저장 뒤 값을 못 받아도 저장은 끝나고 안내만 보인다", async () => {
    failAfter = true;
    const onSaved = vi.fn();
    show(<RecordForm chart={chart} userId={7} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText("달성률"), { target: { value: "9500" } });
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const outcome = onSaved.mock.calls[0][1] as SaveOutcome;
    expect(outcome.season).toBeNull();
    show(card(null));
    expect(screen.getByText(/다음 시즌 변화를 불러오지 못했습니다/)).toBeInTheDocument();
  });

  it("결과 카드: 곡 점수·총점·자리의 앞뒤와 NEW", () => {
    const tier = seasonRating().next.tier;
    show(
      card({
        before: { total: 10181.56, tier, chartCount: 50, chart: score() },
        after: { total: 10196.06, tier, chartCount: 50, chart: score({ score: 245, rank: 2, inList: true, gapToEntry: null }) },
      }),
    );
    const result = screen.getByRole("group", { name: "저장 결과" });
    expect(result).toHaveTextContent("다음 시즌 기준입니다.");
    expect(result).toHaveTextContent("228.00 →245.00+17.00");
    expect(within(result).getByText("245.00")).toHaveAttribute("data-tier", "HSB");
    expect(result).toHaveTextContent("▲ +14.5010181.56 → 10196.06");
    expect(within(result).getByText("10196.06")).toHaveAttribute("data-tier", "SIX_FINGERS");
    expect(result).toHaveTextContent("NEW단일 2위");
  });

  it("결과 카드: 저장 전 값을 모르면 차이와 NEW를 말하지 않고, 목록 밖이면 보더까지 점수를 알린다", () => {
    show(card({ before: null, after: { total: 10181.56, tier: null, chartCount: 50, chart: score() } }));
    const result = screen.getByRole("group", { name: "저장 결과" });
    expect(result).not.toHaveTextContent("→");
    expect(result).not.toHaveTextContent("NEW");
    expect(result).toHaveTextContent("단일 16위 · 목록 밖");
    expect(result).toHaveTextContent("레이팅 보더까지 2.50점 남았습니다");
  });

  it("결과 카드: 레이팅 대상이 아니면 이유를 알린다", () => {
    const state = { total: 10181.56, tier: null, chartCount: 50, chart: null };
    show(card({ before: state, after: state }, null));
    expect(screen.getByText(/레이팅 상수 난이도가 정해지지 않아/)).toBeInTheDocument();
  });
});

describe("모드의 가져오기 결과", () => {
  const before = seasonRating();
  const after = seasonRating();
  after.next.totalScore = 10200;
  after.groups[0].items = [seasonItem({ songDifficultyId: 77, title: "새 곡", score: 240 }), seasonItem({ score: 210, rank: 2 })];

  it("새로 들어왔거나 점수가 달라진 곡만 점수순으로 남긴다", () => {
    const change = seasonListChange(before, after);
    expect(change.rows.map((r) => [r.item.title, r.before, r.item.score])).toEqual([["새 곡", null, 240], ["단일곡", 200, 210]]);
    expect(seasonDiff(0.1, 0.3)).toBe(0.2);
  });

  it("총점의 앞뒤와 바뀐 곡을 보인다", () => {
    show(<SeasonImportResult change={seasonListChange(before, after)} />);
    const box = screen.getByRole("region", { name: "레이팅 변화" });
    expect(box).toHaveTextContent("▲ +18.4410181.56 → 10200.00");
    const rows = within(box).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("새 곡단일 1위NEW240.00");
    expect(rows[1]).toHaveTextContent("단일곡단일 2위200.00 →210.00+10.00");
  });

  it("저장 요청은 그대로 한 번이고 지금 시즌 레이팅은 요청하지 않는다", async () => {
    window.localStorage.clear();
    resetHandoffCache();
    clearHandoff();
    addPlays([{ playedAtMs: 1791796344469, gameType: "gf", title: "A", difficultyClass: "gf_mst", rate: 9500, ok: 0, miss: 2, translated: false, options: [] }], 0);
    const onDone = vi.fn<(info: DoneInfo) => void>();
    show(<ImportProcessor userId={7} done={null} onDone={onDone} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("button", { name: /저장/ })).toBeEnabled()); // 미리보기가 와야 저장할 수 있다
    fireEvent.click(screen.getByRole("button", { name: /저장/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(onDone.mock.calls[0][0]).toMatchObject({ saved: 1, before: null, after: null, sheet: null });
    expect(urls().filter((url) => url.includes("/commit"))).toHaveLength(1);
    expect(urls().some((url) => url.includes("/skills/me"))).toBe(false);
  });
});

describe("모드의 후보곡·서열표·곡 상세", () => {
  it("후보곡은 세 구역이고 순위 범위와 보더까지 점수는 서버 값이다", async () => {
    const candidate = (rank: number, s: number, id: number) => ({ entry: seasonItem({ rank, score: s, songDifficultyId: id, title: `후보${id}` }), gapToEntry: 1.25 });
    fetchMock.mockResolvedValue(
      json({
        chartCount: 50,
        groups: [
          { key: "SINGLE", limit: 15, entryLine: 201, items: [candidate(16, 200, 1), candidate(25, 199.99, 2)] },
          { key: "COMPOSITE_SINGLE", limit: 10, entryLine: 150, items: [candidate(11, 148.75, 3)] },
          { key: "OTHER", limit: 25, entryLine: null, items: [] },
        ],
      }),
    );
    show(<SeasonCandidates userId={7} />);
    expect(await screen.findByRole("heading", { name: "단일 16–25위" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "복합(단일) 11–11위" })).toBeInTheDocument();
    expect(screen.getByText("200.00")).toHaveAttribute("data-tier", "SIX_FINGERS");
    expect(screen.getByText("199.99")).toHaveAttribute("data-tier", "IRIDESCENT");
    expect(screen.getAllByText("보더까지 1.25점")).toHaveLength(3);
    expect(within(screen.getByRole("region", { name: "복합·이중·삼중" })).getByText(/목록이 다 차지 않아/)).toBeInTheDocument();
  });

  it("서열표의 점수는 서버 값이고, 같은 난이도의 줄이 여럿이어도 요청은 하나다", async () => {
    const entry = (id: number) => ({ songDifficultyId: id, title: `곡${id}`, pattern: "단일", ratingEnabled: true, mine: { rate: 90, fullCombo: false, stage: "S+" } }) as unknown as TableEntryResponse;
    show(
      <>
        <RatedScore entry={entry(42)} tier={6.0} />
        <RatedScore entry={entry(43)} tier={6.0} />
      </>,
    );
    expect(await screen.findByLabelText(/228\.00/)).toHaveAttribute("data-tier", "ALIEN");
    expect(screen.getAllByText("–")).toHaveLength(1); // 응답에 없는 채보는 레이팅 대상이 아니다
    expect(urls()).toEqual([expect.stringContaining("/next-season-rating/charts?tier=6")]);
  });

  it("곡 상세는 내 점수·자리·보더를 보이고 목표 계산은 준비 중이다", async () => {
    show(<SeasonScoreCard chartId={42} userId={7} tier={6} recorded />);
    const box = screen.getByRole("region", { name: "다음 시즌 레이팅" });
    expect(await within(box).findByText("228.00")).toHaveAttribute("data-tier", "ALIEN");
    expect(box).toHaveTextContent("단일 16위 · 목록 밖");
    expect(box).toHaveTextContent("보더 점수230.50");
    expect(box).toHaveTextContent("보더까지 남은 점수2.50");
    expect(box).toHaveTextContent("준비 중입니다.");
  });

  it("곡 상세: 난이도가 미정이면 요청하지 않고 이유를 알린다", () => {
    show(<SeasonScoreCard chartId={42} userId={7} tier={null} recorded={false} />);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "다음 시즌 레이팅" })).toHaveTextContent(/난이도가/);
  });
});
