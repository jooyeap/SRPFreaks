import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "use-intl/core";
import ja from "../../../messages/ja.json";
import ko from "../../../messages/ko.json";
import { resetShowJacketsForTest, setJacketData } from "@/lib/jackets";

// 공용 setup은 한국어 번역만 끼우므로, 이 파일에서는 locale을 바꿔 가며 ko/ja를 모두 확인한다.
const state = vi.hoisted(() => ({ locale: "ko" as "ko" | "ja" }));
vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) =>
    createTranslator({ locale: state.locale, messages: state.locale === "ja" ? ja : ko, namespace } as never),
  useLocale: () => state.locale,
  NextIntlClientProvider: ({ children }: { children: unknown }) => children,
}));

vi.mock("@/components/record/RecordDialog", () => ({
  RecordDialog: ({ chart }: { chart: { title: string; songDifficultyId: number; part: string; difficulty: string; level: number; tier?: number | null; pattern?: string | null } | null }) =>
    chart ? (
      <div role="dialog">
        기록 입력: {chart.title} #{chart.songDifficultyId} {chart.part} {chart.difficulty} {chart.level} tier={chart.tier} pattern={chart.pattern}
      </div>
    ) : null,
}));
import { RivalCompareView } from "@/components/rivals/RivalCompareView";
import type { RivalCompareRatingResponse, RivalRatingRow } from "@/lib/api-types";

const gold = { key: "GOLD", displayName: "Gold", minScore: 5500, nextMinScore: 6000, nextDisplayName: "Platinum" };

/** 곡 한 줄: gap = 내 달성률 − 상대 달성률(%p, 상대 95.20 기준). 점수 차(diff)는 일부러 0으로 둔다(95% 이상은 점수가 같다). gap이 null이면 내 기록 없음. */
function row(id: number, gap: number | null, over: Partial<RivalRatingRow> = {}): RivalRatingRow {
  return {
    rank: id, songDifficultyId: 10 + id, songId: 100 + id, title: `Song ${id}`, part: "GUITAR", difficulty: "MASTER", level: 9.5, tier: 5.4,
    pattern: "복합(단일)", rate: 95.2, stage: "SS", score: 238.1,
    myRate: gap === null ? null : Math.round((95.2 + gap) * 100) / 100, myScore: gap === null ? null : 238.1, diff: gap === null ? null : 0, ...over,
  };
}
function response(single: RivalRatingRow[], other: RivalRatingRow[] = []): RivalCompareRatingResponse {
  return {
    userId: 7, nickname: "Rumi", tier: gold, totalScore: 9516.42, myTier: gold, myTotalScore: 9204.32,
    counts: { win: 1, lose: 1, tie: 1, theirsOnly: 1 }, single, other,
  };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fetchMock = vi.fn<typeof fetch>();

function show(single: RivalRatingRow[], other: RivalRatingRow[] = []) {
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/compare/rating")) return json(response(single, other));
    return json({}, 404);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <RivalCompareView viewerId={1} targetId={7} />
    </QueryClientProvider>,
  );
}
const section = () => screen.findByRole("region", { name: state.locale === "ja" ? "達成率の差" : "달성률 격차" });

beforeEach(() => {
  state.locale = "ko";
  localStorage.clear();
  resetShowJacketsForTest();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  act(() => setJacketData(null));
});

describe("달성률 격차 (D66 개편, 2026-12-22)", () => {
  it("내가 뒤진 곡만 차이가 작은 순으로 최대 3곡을 보이고, 순서 안내·요약을 쓴다", async () => {
    show([row(1, -4.37), row(2, -1.85), row(3, 2.28)], [row(4, -0.5), row(5, -9), row(6, -3)]);
    const box = await section();
    // 전환 칸 이름이 곧 제목이라 구역 안에 제목을 다시 쓰지 않는다(2026-12-24)
    expect(within(box).queryByRole("heading")).toBeNull();
    expect(within(box).getByText("차이가 작은 순")).toBeInTheDocument();
    // 요약: 뒤진 곡은 격차 4.37·1.85·0.5·9·3.00 다섯 곡이고 3% 이내는 1.85·0.5·3.00(경계 포함) 세 곡.
    // 평균 격차 = (1.85 + 0.50 + 3.00) / 3 = 1.7833… → 소수 첫째 자리 1.8%
    expect(within(box).getByText("Rumi보다 달성률이 낮은 곡 중 격차 3% 이내 3곡 · 평균 1.8% 부족")).toBeInTheDocument();
    const items = within(box).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Song 4");
    expect(items[1]).toHaveTextContent("Song 2");
    expect(items[2]).toHaveTextContent("Song 6");
    // 선택·정렬은 예전 그대로 달성률 차 기준이다(D67 개정). 오른쪽 위 큰 숫자는 `N.NN%` + `부족`(부호 글자 없음, 단위는 %)
    expect(within(items[0]).getByTestId("rate-shortfall")).toHaveTextContent("0.50% 부족");
    expect(within(items[1]).getByTestId("rate-shortfall")).toHaveTextContent("1.85% 부족");
    expect(within(items[2]).getByTestId("rate-shortfall")).toHaveTextContent("3.00% 부족");
    expect(within(box).queryByText(/%p/)).toBeNull();
  });

  it("점수 차가 0이어도(달성률 95 이상) 달성률로 뒤졌으면 뽑히고, 앞선 곡·동점의 격차 숫자는 없다", async () => {
    show([row(1, -2.1), row(2, 0.5), row(3, 0)]);
    const box = await section();
    const items = within(box).getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("Song 1");
    expect(within(items[0]).getByTestId("rate-shortfall")).toHaveTextContent("2.10% 부족");
    expect(within(box).queryByText(/^\+\d/)).toBeNull();
    expect(within(box).queryByText("±0.00%")).toBeNull();
  });

  it("앞선 곡·동점·내 기록 없음은 넣지 않는다", async () => {
    show([row(1, 2.28), row(2, 0), row(3, null), row(4, -0.01)]);
    const box = await section();
    const items = within(box).getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("Song 4");
  });

  it("3곡 미만이면 있는 만큼 보이고, 요약의 곡 수·평균도 그 곡들로 센다", async () => {
    show([row(1, -1), row(2, -2)]);
    const box = await section();
    expect(within(box).getAllByRole("listitem")).toHaveLength(2);
    // 평균 (1.00 + 2.00) / 2 = 1.5
    expect(within(box).getByText("Rumi보다 달성률이 낮은 곡 중 격차 3% 이내 2곡 · 평균 1.5% 부족")).toBeInTheDocument();
  });

  it("뒤진 곡이 있어도 모두 격차 3%를 넘으면 곡 수 0 대신 `이내인 곡이 없습니다` 문구를 쓰고 줄은 그대로 보인다", async () => {
    show([row(1, -3.01), row(2, -7)]);
    const box = await section();
    expect(within(box).getByText("Rumi보다 달성률이 낮은 곡 중 격차 3% 이내인 곡이 없습니다.")).toBeInTheDocument();
    expect(within(box).getAllByRole("listitem")).toHaveLength(2);
  });

  it("막대: 상대는 (상대−5)~(상대+1) 트랙의 5/6 자리, 나는 격차만큼 왼쪽에 놓이고 점 모양이 다르다", async () => {
    // 상대 95.20, 나 94.00 → 격차 1.20: 나 = (94.00 − 90.20) / 6 = 63.33%, 상대 = 5 / 6 = 83.33%
    show([row(1, -1.2)]);
    const box = await section();
    const mine = within(box).getByTestId("dot-mine");
    const theirs = within(box).getByTestId("dot-theirs");
    expect(parseFloat(mine.style.left)).toBeCloseTo(63.33, 1);
    expect(parseFloat(theirs.style.left)).toBeCloseTo(83.33, 1);
    // 색만으로 구분하지 않는다: 나는 채운 점, 상대는 테두리만 있는 빈 점
    expect(mine).toHaveClass("bg-fg");
    expect(theirs).toHaveClass("border-2", "bg-card");
    expect(within(box).getByText("나 94.00")).toBeInTheDocument();
    expect(within(box).getByText("상대 95.20")).toBeInTheDocument();
  });

  it("격차가 5%를 넘으면 나의 점은 트랙 왼쪽 끝(0%)에 붙는다", async () => {
    show([row(1, -7)]);
    const box = await section();
    expect(parseFloat(within(box).getByTestId("dot-mine").style.left)).toBe(0);
  });

  it("다음 단계까지 남은 값: 94.00 → `S+ → SS까지 1.20%`처럼 줄 왼쪽 아래에 보인다", async () => {
    // 상대 95.20 − 1.20 = 94.00 → S+(87.50 이상) → SS(95)까지 1.00. 격차(1.20)와는 다른 값이다
    show([row(1, -1.2)]);
    const box = await section();
    expect(within(box).getByText("S+ → SS까지 1.00%")).toBeInTheDocument();
  });

  it("뒤진 곡이 하나도 없으면 빈 화면 대신 안내 한 줄을 보인다", async () => {
    show([row(1, 3), row(2, 0)]);
    const box = await section();
    expect(box).toHaveTextContent(/^Rumi보다 달성률이 낮은 곡이 없습니다\.$/);
    expect(within(box).queryByRole("listitem")).toBeNull();
  });

  it("격차가 0.01%여도 두 점이 다 보인다: 상대는 더 큰 빈 원, 나는 그 위에 그리는 작은 점이고 위치는 옮기지 않는다", async () => {
    show([row(1, -0.01)]);
    const box = await section();
    const mine = within(box).getByTestId("dot-mine");
    const theirs = within(box).getByTestId("dot-theirs");
    // 20px 원(테두리 2px, 안쪽 16px) 안에 10px 점이 들어간다
    expect(theirs).toHaveClass("size-5", "border-2");
    expect(mine).toHaveClass("size-2.5", "bg-fg");
    // 나중에 그린 쪽이 위에 온다
    expect(theirs.compareDocumentPosition(mine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 실제 격차 그대로의 자리: (5 − 0.01) / 6
    expect(parseFloat(mine.style.left)).toBeCloseTo(83.17, 1);
    expect(parseFloat(theirs.style.left)).toBeCloseTo(83.33, 1);
    expect(within(box).getByTestId("rate-shortfall")).toHaveTextContent("0.01% 부족");
  });

  it("줄마다 `+ 기록` 버튼이 있고 이 구역에는 `담기`·`담김`이 없다(세트리스트 담기 버튼 없음)", async () => {
    show([row(1, -1), row(2, -2)]);
    const box = await section();
    const buttons = within(box).getAllByRole("button", { name: /기록 입력$/ });
    expect(buttons).toHaveLength(2);
    buttons.forEach((b) => expect(b).toHaveTextContent("+ 기록"));
    expect(within(box).queryByText("담기")).toBeNull();
    expect(within(box).queryByText("담김")).toBeNull();
    expect(within(box).queryByRole("button", { name: /세트리스트/ })).toBeNull();
    // 세트리스트는 이 화면에서 읽지도 않는다
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes("/setlist"))).toBe(false);
  });

  it("`+ 기록`을 누르면 RecordDialog가 그 곡·채보로 열린다(오늘의 노래 카드와 같은 값)", async () => {
    show([row(1, -1), row(2, -2)]);
    const box = await section();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(within(box).getByRole("button", { name: "Song 2 기록 입력" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("기록 입력: Song 2 #12 GUITAR MASTER 9.5 tier=5.4 pattern=복합(단일)");
  });

  it("`+ 기록` 버튼은 눌리는 높이가 44px 이상이다(min-h-11)", async () => {
    show([row(1, -1)]);
    const box = await section();
    expect(within(box).getByRole("button", { name: "Song 1 기록 입력" })).toHaveClass("min-h-11");
  });

  it("재킷이 꺼져 있으면 재킷 칸이 없다", async () => {
    show([row(1, -1)]);
    const box = await section();
    expect(box.querySelector("li .bg-jacket")).toBeNull();
  });

  it("재킷이 켜져 있으면 줄에 재킷 칸이 생긴다(이미지가 없으면 단색 칸)", async () => {
    act(() => setJacketData({ enabled: true, jackets: {} }));
    show([row(1, -1)]);
    const box = await section();
    expect(box.querySelector("li .bg-jacket")).not.toBeNull();
  });

  it("일본어: 순서 안내·요약·버튼이 번역된다", async () => {
    state.locale = "ja";
    show([row(1, -2.1)]);
    const box = await section();
    expect(within(box).getByText("差が小さい順")).toBeInTheDocument();
    expect(within(box).getByText("Rumiより達成率が低い曲のうち、差3%以内 1曲 · 平均 2.1% 不足")).toBeInTheDocument();
    expect(within(box).getByTestId("rate-shortfall")).toHaveTextContent("2.10% 不足");
    expect(within(box).getByRole("button", { name: "Song 1の記録を入力" })).toHaveTextContent("+ 記録");
    expect(within(box).queryByText(/[가-힣]/)).toBeNull();
  });
});
