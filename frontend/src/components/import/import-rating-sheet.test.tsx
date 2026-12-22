import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImportRatingSheet } from "@/components/import/ImportRatingSheet";
import { buildImportRatingSheet } from "@/lib/rating-sheet";
import type { SkillResponse } from "@/lib/api-types";
import { AuthProvider } from "@/components/AuthProvider";
import { ImportHandoff } from "@/components/import/ImportHandoff";
import { clearAccessToken } from "@/lib/auth-token";
import type { ReadPlay } from "@/lib/import-bookmarklet";
import { addPlays, clearHandoff, getHandoff, resetHandoffCache } from "@/lib/import-handoff";

// 가져오기 저장 직후 레이팅 변화 결과 시트(D120). 값(곡 이름·점수)은 모두 임시 샘플이다.
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }), usePathname: () => "/me" }));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
const login = () =>
  json({ accessToken: "t", tokenType: "Bearer", expiresIn: 900, user: { id: 1, email: "a@example.com", nickname: null, role: "ROOT", createdAt: "2026-10-01T00:00:00Z" } });
const play = (title: string, rate: number): ReadPlay => ({
  playedAtMs: 1791796344469 + title.charCodeAt(0),
  gameType: "gf",
  title,
  difficultyClass: "gf_mst",
  rate,
  ok: 0,
  miss: 2,
  translated: false,
  options: [],
});

const tierOf = (key: string, displayName: string, minScore: number, next: [string, number] | null) => ({
  key,
  displayName,
  minScore,
  nextDisplayName: next ? next[0] : null,
  nextMinScore: next ? next[1] : null,
});
const PURPLE = tierOf("PURPLE", "Purple", 5000, ["Purple Gradient", 5500]);
const PURPLE_G = tierOf("PURPLE_GRADIENT", "Purple Gradient", 5500, ["Red", 6000]);

const entry = (id: number, score: number, over: Record<string, unknown> = {}) => ({
  rank: 0,
  songDifficultyId: id,
  songId: id,
  title: `Sample Song ${id}`,
  part: "GUITAR",
  difficulty: "MASTER",
  level: 8,
  tier: 7,
  pattern: "단일",
  achievementRate: 90,
  fullCombo: false,
  stage: "S+",
  ratingConstant: 20,
  value: score / 20,
  score,
  ...over,
});
const sum = (es: { score: number }[]) => Math.round(es.reduce((s, e) => s + e.score, 0) * 100) / 100;
function skill(single: ReturnType<typeof entry>[], other: ReturnType<typeof entry>[], tier: typeof PURPLE) {
  const s = sum(single);
  const o = sum(other);
  return { noteOption: "SUPER_RANDOM_PLUS", totalScore: Math.round((s + o) * 100) / 100, singleScore: s, otherScore: o, tier, singleLimit: 3, otherLimit: 3, single, other };
}

// 저장 전: 단일 3곡(합계 2700) + 그 외 3곡(합계 1800) = 4500(Purple)
const SINGLE_BEFORE = [entry(1, 1000), entry(2, 900), entry(3, 800)];
const OTHER_BEFORE = [entry(11, 700, { pattern: "복합", part: "BASS" }), entry(12, 600, { pattern: "복합" }), entry(13, 500, { pattern: "복합" })];
const BEFORE = skill(SINGLE_BEFORE, OTHER_BEFORE, PURPLE);
// 저장 후(티어 상승): 단일에 4(1600)가 새로 들어와 3이 밀려나고, 그 외 12가 600 → 650으로 오른다 = 5350(Purple Gradient)
const AFTER_TIER_UP = skill([entry(4, 1600), entry(1, 1000), entry(2, 900)], [OTHER_BEFORE[0], entry(12, 650, { pattern: "복합" }), OTHER_BEFORE[2]], PURPLE_G);
// 저장 후(티어 그대로, 목록만 변화): 그 외 12만 650 = 4550(Purple)
const AFTER_LIST_ONLY = skill(SINGLE_BEFORE, [OTHER_BEFORE[0], entry(12, 650, { pattern: "복합" }), OTHER_BEFORE[2]], PURPLE);

const PREVIEW = {
  saved: 1,
  skipped: 0,
  skippedByReason: {},
  excludedSongs: [],
  results: [{ index: 0, title: "A", saved: true, reason: null, previousBestRate: 91.2 }],
};

describe("가져오기 저장 직후 레이팅 변화 시트", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let skillCalls = 0;
  let responses: unknown[] = [];

  beforeEach(() => {
    clearAccessToken();
    window.localStorage.clear();
    resetHandoffCache();
    clearHandoff();
    skillCalls = 0;
    responses = [BEFORE, AFTER_TIER_UP];
    fetchMock.mockReset();
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) return Promise.resolve(login());
      if (url.endsWith("/record-imports/preview")) return Promise.resolve(json(PREVIEW));
      if (url.endsWith("/record-imports/commit")) return Promise.resolve(json({ ...PREVIEW, results: [] }));
      if (url.endsWith("/skills/me/snapshots/status")) return Promise.resolve(json({ available: false, reason: "NO_CHANGE", replacesToday: true }));
      if (url.endsWith("/skills/me")) {
        const body = responses[Math.min(skillCalls, responses.length - 1)];
        skillCalls += 1;
        return Promise.resolve(json(body));
      }
      return Promise.resolve(json({}));
    });
    vi.stubGlobal("fetch", fetchMock);
    addPlays([play("A", 9650)], 0);
  });
  afterEach(() => vi.unstubAllGlobals());

  const tree = () => (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <ImportHandoff />
      </AuthProvider>
    </QueryClientProvider>
  );
  let client: QueryClient;
  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  async function saveAll() {
    const view = render(tree());
    fireEvent.click(await screen.findByRole("button", { name: "1곡 저장" }));
    await screen.findByText("✓ 1곡을 저장했습니다");
    return view;
  }
  const panel = () => screen.queryByTestId("rating-sheet-panel");

  it("티어가 오르면 완료 화면 위에 시트가 뜨고 문구·바뀐 곡 줄이 시안대로 나온다", async () => {
    await saveAll();
    const sheet = await screen.findByTestId("rating-sheet-panel");
    // 머리글(티어 상승 문구가 같이 들어 있다), 저장 요약 줄, 합계 증가분
    expect(within(sheet).getByText("가져오기 완료 · 레이팅 변화")).toBeInTheDocument();
    expect(within(sheet).getByText("티어가 올랐습니다")).toBeInTheDocument();
    expect(within(sheet).getByText("최근 플레이 1곡을 저장했습니다")).toBeInTheDocument();
    expect(within(sheet).getByText("상위 목록이 바뀐 곡 2곡 · SRN+")).toBeInTheDocument();
    expect(within(sheet).getAllByText("▲ +850.00").length).toBeGreaterThan(0);
    expect(within(sheet).getByText("TIER UP")).toBeInTheDocument();
    // 목록: 증가분이 큰 순서(새로 들어온 곡 +800, 점수가 오른 곡 +50) 다음에 밀려난 곡
    const rows = within(sheet).getAllByTestId("rs-import-row");
    expect(rows.map((r) => r.getAttribute("data-motion"))).toEqual(["new", "up", "gone"]);
    expect(within(rows[0]).getByText("Sample Song 4")).toBeInTheDocument();
    expect(within(rows[0]).getByText("NEW")).toBeInTheDocument();
    expect(within(rows[0]).getByText("+800.00")).toBeInTheDocument();
    expect(within(rows[0]).getByText("단일")).toBeInTheDocument();
    expect(within(rows[1]).getByText("+50.00")).toBeInTheDocument();
    expect(within(rows[1]).getByText("그 외")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Guitar")).toBeInTheDocument();
    expect(within(rows[2]).getByText("밀려남")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Sample Song 3")).toBeInTheDocument();
    // 움직임 줄이기(테스트 환경)에서는 처음부터 최종 상태: 밀려난 줄은 접혀 있다
    expect(rows[2]).toHaveAttribute("data-collapsed", "true");
    expect(within(sheet).queryByText(/^외 \d+곡$/)).toBeNull();
    // 완료 화면은 시트 뒤에 그대로 있다
    expect(screen.getByText("✓ 1곡을 저장했습니다")).toBeInTheDocument();
  });

  it("목록만 바뀌면(티어 그대로) 티어 상승 문구 없이 시트가 뜬다", async () => {
    responses = [BEFORE, AFTER_LIST_ONLY];
    await saveAll();
    const sheet = await screen.findByTestId("rating-sheet-panel");
    expect(within(sheet).getByText("가져오기 완료 · 레이팅 변화")).toBeInTheDocument();
    expect(within(sheet).queryByText("티어가 올랐습니다")).toBeNull();
    expect(within(sheet).queryByText("TIER UP")).toBeNull();
    expect(within(sheet).getByText("상위 목록이 바뀐 곡 1곡 · SRN+")).toBeInTheDocument();
  });

  it("합계가 그대로이면 시트 없이 지금의 완료 문구만 보인다", async () => {
    responses = [BEFORE, BEFORE];
    await saveAll();
    expect(panel()).toBeNull();
    expect(screen.getByText("레이팅은 그대로입니다.")).toBeInTheDocument();
  });

  it("합계가 내려가도 시트는 없다(내려가는 연출은 만들지 않는다)", async () => {
    responses = [AFTER_TIER_UP, BEFORE];
    await saveAll();
    expect(panel()).toBeNull();
    expect(screen.getByText(/^레이팅 -850\.00/)).toBeInTheDocument();
  });

  it("저장 전후 값을 못 만들면(조회 실패·빈 응답) 시트 없이 완료 문구만 보인다", async () => {
    responses = [{ totalScore: 4500, single: [], other: [] }, { totalScore: 5350, single: [], other: [] }];
    await saveAll();
    expect(panel()).toBeNull();
    expect(screen.getByText("레이팅 +850.00 (4500.00 → 5350.00)")).toBeInTheDocument();
  });

  it("시트 계산에서 예외가 나도 저장 결과 화면은 그대로 보인다", async () => {
    // 목록 안에 null이 섞인 응답: 모양 검사는 통과하지만 비교하다 예외가 난다
    const broken = { ...AFTER_TIER_UP, single: [null, ...AFTER_TIER_UP.single] };
    responses = [BEFORE, broken];
    await saveAll();
    expect(panel()).toBeNull();
    expect(screen.getByText("✓ 1곡을 저장했습니다")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "내 레이팅 보기" })).toHaveAttribute("href", "/me?tab=rating");
  });

  it("확인을 누르면 시트만 닫히고 완료 화면이 그대로 남는다. 다시 그려져도 시트는 다시 뜨지 않는다", async () => {
    const view = await saveAll();
    const sheet = await screen.findByTestId("rating-sheet-panel");
    fireEvent.click(within(sheet).getByRole("button", { name: "확인" }));
    await waitFor(() => expect(panel()).toBeNull());
    // 지금의 완료 화면(문구, 레이팅 줄, 기록 보기/레이팅 보기, 닫기)
    expect(screen.getByText("✓ 1곡을 저장했습니다")).toBeInTheDocument();
    expect(screen.getByText("레이팅 +850.00 (4500.00 → 5350.00)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "내 기록 보기" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "내 레이팅 보기" })).toBeInTheDocument();
    expect(getHandoff().pending).toHaveLength(0);
    // 부모가 다시 그려도(같은 done) 다시 재생되지 않는다
    view.rerender(tree());
    await waitFor(() => expect(screen.getByText("✓ 1곡을 저장했습니다")).toBeInTheDocument());
    expect(panel()).toBeNull();
    expect(screen.getAllByRole("link", { name: "내 레이팅 보기" })).toHaveLength(1);
  });

  it("✕로도 닫힌다", async () => {
    await saveAll();
    const sheet = await screen.findByTestId("rating-sheet-panel");
    fireEvent.click(within(sheet).getByRole("button", { name: "닫기" }));
    await waitFor(() => expect(panel()).toBeNull());
    expect(screen.getByText("✓ 1곡을 저장했습니다")).toBeInTheDocument();
  });

  it("시트의 `레이팅 보기`는 /me?tab=rating으로 가고 가져오기 창을 닫는다", async () => {
    await saveAll();
    const sheet = await screen.findByTestId("rating-sheet-panel");
    const link = within(sheet).getByRole("link", { name: "레이팅 보기" });
    expect(link).toHaveAttribute("href", "/me?tab=rating");
    fireEvent.click(link);
    await waitFor(() => expect(screen.queryByText("✓ 1곡을 저장했습니다")).toBeNull());
    expect(panel()).toBeNull();
  });
});

describe("ImportRatingSheet 목록 연출 단계", () => {
  afterEach(() => vi.useRealTimers());

  function setMotion(reduced: boolean) {
    window.matchMedia = ((query: string) => ({
      matches: reduced && query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }

  it("움직임이 있으면 처음엔 새 줄이 접히고 밀려난 줄이 열려 있다가, 1단계에서 새 줄이 열리고 점수가 바뀌며 밀려난 줄이 접힌다", () => {
    setMotion(false);
    vi.useFakeTimers();
    const data = buildImportRatingSheet({ before: BEFORE as unknown as SkillResponse, after: AFTER_TIER_UP as unknown as SkillResponse, savedCount: 3 });
    expect(data).not.toBeNull();
    render(<ImportRatingSheet data={data!} onClose={() => {}} onViewRating={() => {}} />);
    const rows = () => screen.getAllByTestId("rs-import-row");
    // 0단계: 새 줄(Sample Song 4)은 접혀 있고, 밀려날 줄(Sample Song 3)은 열려 있다. 점수가 오를 줄은 저장 전 점수가 보이고 +증가분은 숨어 있다
    expect(rows().map((r) => r.getAttribute("data-collapsed"))).toEqual(["true", "false", "false"]);
    expect(rows()[1].querySelector(".rs-sc-x")).toHaveAttribute("data-upd", "false");
    expect(rows()[1].querySelector(".rs-dl")).toHaveAttribute("data-on", "false");
    act(() => {
      vi.advanceTimersByTime(600); // 연출 시작(500ms) 이후 = 1단계
    });
    expect(rows().map((r) => r.getAttribute("data-collapsed"))).toEqual(["false", "false", "true"]);
    expect(rows()[1].querySelector(".rs-sc-x")).toHaveAttribute("data-upd", "true");
    expect(rows()[1].querySelector(".rs-dl")).toHaveAttribute("data-on", "true");
    // 합계 숫자는 아직 구르기 전(2단계 이전), 끝나면 최종 값
    expect(screen.getByTestId("rs-total")).toHaveAttribute("data-value", "4500.00");
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId("rs-total")).toHaveAttribute("data-value", "5350.00");
  });

  it("5줄을 넘으면 `외 n곡` 한 줄이 붙는다", () => {
    setMotion(true);
    const many = (n: number, base: number) => Array.from({ length: n }, (_, i) => entry(100 + i, base - i));
    const s0 = many(15, 300);
    const s1 = s0.map((e, i) => ({ ...e, score: e.score + 10 + i }));
    const before = { ...skill(s0, [], PURPLE), singleLimit: 15, otherLimit: 25 };
    const after = { ...skill(s1, [], PURPLE), singleLimit: 15, otherLimit: 25 };
    const data = buildImportRatingSheet({ before: before as unknown as SkillResponse, after: after as unknown as SkillResponse, savedCount: 20 });
    render(<ImportRatingSheet data={data!} onClose={() => {}} onViewRating={() => {}} />);
    expect(screen.getAllByTestId("rs-import-row")).toHaveLength(5);
    expect(screen.getByText("외 10곡")).toBeInTheDocument();
    expect(screen.getByText("상위 목록이 바뀐 곡 15곡 · SRN+")).toBeInTheDocument();
  });
});
