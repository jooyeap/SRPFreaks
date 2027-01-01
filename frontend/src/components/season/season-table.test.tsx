import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TodaySongCard } from "@/components/home/TodaySongCard";
import { SeasonChangeChip, SeasonMovesBar } from "@/components/season/SeasonTableChange";
import { TierFolderView } from "@/components/table/TierFolderView";
import type { TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import { allGroupsKey } from "@/lib/difficulty-table";
import { currentTableValues, seasonGroupsKey, tierGroupsOptions, toTierGroup } from "@/lib/season-table";

let on = false;
vi.mock("@/lib/season-mode", async (original) => ({ ...(await original<object>()), useSeasonMode: () => on }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }), usePathname: () => "/table/folder/5.7", useSearchParams: () => new URLSearchParams() }));

const entry = (id: number, title: string, pattern: string): TableEntryResponse => ({
  entryId: id, songDifficultyId: id, songId: id, title, addedVersion: null, part: "GUITAR", difficulty: "MASTER", level: 8.75, tierUncertain: false, recommend: "상", recommendUncertain: false,
  pattern, patternUncertain: false, ratingEnabled: true, mine: null,
});
const group = (tier: number | null, entries: TableEntryResponse[]): TierGroupResponse => ({
  tier, total: entries.length, recorded: 0, exc: 0, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 0, averageRecorded: null, averageWithZero: 0, entries,
});
const NOW = [group(5.8, [entry(1, "Sample Horizon", "단일")]), group(5.7, [entry(2, "Another Sample", "단일")])];
// 다음 시즌: 1번이 5.8 단일 → 5.7 복합(단일), 2번은 단일 → 이중
const NEXT = [
  {
    group: group(5.7, [entry(1, "Sample Horizon", "복합(단일)"), entry(2, "Another Sample", "이중")]), incoming: 1, outgoing: 0,
    changes: [{ songDifficultyId: 1, nowTier: 5.8, nowPattern: "단일", nowRecommend: "상", nowRatingEnabled: true }, { songDifficultyId: 2, nowTier: 5.7, nowPattern: "단일", nowRecommend: "상", nowRatingEnabled: true }],
  },
];
const page = (content: unknown[]) => ({ content, page: 0, size: 20, totalElements: content.length, totalPages: 1 });
const urls: string[] = [];

beforeEach(() => {
  on = false;
  urls.length = 0;
  vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => {
    const url = String(input).replace(/.*\/api\/v1/, "");
    urls.push(url);
    const body = url.startsWith("/next-season-table/entries") ? page(NEXT)
      : /^\/difficulty-tables\/3\/entries/.test(url) ? page(NOW)
      : url.startsWith("/difficulty-tables") ? [{ id: 3, name: "SRN+", instrumentPart: null, noteOption: "SUPER_RANDOM_PLUS", status: "ACTIVE", revision: 1 }]
      : url.startsWith("/next-season-rating/charts") ? { chartCount: 50, charts: [] }
      : { status: "NOT_ENOUGH", tier: null };
    return Promise.resolve(new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } }));
  }));
});
afterEach(() => vi.unstubAllGlobals());

const wrap = (node: React.ReactNode, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) => <QueryClientProvider client={client}>{node}</QueryClientProvider>;

describe("다음 시즌 서열표 (D135)", () => {
  it("모드의 폴더: 바뀐 난이도로 묶이고 들어온 수와 칩이 보인다", async () => {
    on = true;
    render(wrap(<TierFolderView userId={7} param="5.7" />));
    expect(await screen.findByText(/다음 시즌에/)).toHaveTextContent("다음 시즌에 1개 들어옵니다");
    expect(screen.getByRole("link", { name: /다음 시즌에/ })).toHaveAttribute("href", "/next-season?view=changes");
    // 모바일 줄과 데스크톱 표에 모두 있다
    expect(screen.getAllByText("5.8 → 5.7")).toHaveLength(2);
    expect(screen.getAllByText("속성 변경")).toHaveLength(2);
    expect(urls.some((url) => /^\/difficulty-tables\/3\/entries/.test(url))).toBe(false);
  });

  it("모드를 끄면 같은 캐시에서도 지금 서열표가 보이고 다음 시즌 주소를 부르지 않는다", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(seasonGroupsKey(7), NEXT.map(toTierGroup));
    render(wrap(<TierFolderView userId={7} param="5.7" />, client));
    expect((await screen.findAllByText("Another Sample")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Sample Horizon")).toBeNull();
    expect(screen.queryByText(/다음 시즌에/)).toBeNull();
    expect(screen.queryByText(/→/)).toBeNull();
    expect(urls.some((url) => url.startsWith("/next-season"))).toBe(false);
  });

  it("홈의 오늘의 곡도 같은 서열표를 읽는다", async () => {
    on = true;
    render(wrap(<TodaySongCard userId={7} />));
    await vi.waitFor(() => expect(urls.some((url) => url.startsWith("/next-season-table/entries"))).toBe(true));
  });

  it("쿼리 키: 다음 시즌은 유저 번호가 든 따로 된 키다", () => {
    expect(tierGroupsOptions(false, 7, 3).queryKey).toEqual(allGroupsKey(7, 3));
    expect(tierGroupsOptions(true, 7, 3).queryKey).toEqual(["skill", 7, "next-season", "table"]);
  });

  it("띠는 0인 쪽을 말하지 않고, 둘 다 0이면 없다", () => {
    const at = (incoming: number, outgoing: number) => ({ ...group(5.7, []), seasonMoves: { incoming, outgoing } });
    const { container, rerender } = render(<SeasonMovesBar group={at(1, 2)} />);
    expect(screen.getByRole("link")).toHaveTextContent("다음 시즌에 1개 들어오고 2개 나갑니다보기 ›");
    rerender(<SeasonMovesBar group={at(0, 2)} />);
    expect(screen.getByRole("link")).toHaveTextContent("다음 시즌에 2개 나갑니다");
    rerender(<SeasonMovesBar group={at(0, 0)} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<SeasonMovesBar group={group(5.7, [])} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("칩: 미정에서 온 채보는 `미정 → 5.2`이고, 바뀌지 않은 채보에는 없다", () => {
    const { container, rerender } = render(<SeasonChangeChip entry={{ ...entry(1, "a", "단일"), now: { tier: null, pattern: "단일", recommend: "상", ratingEnabled: true } }} tier={5.2} />);
    expect(within(container).getByText("미정 → 5.2")).toBeInTheDocument();
    rerender(<SeasonChangeChip entry={entry(1, "a", "단일")} tier={5.2} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("칩: 난이도 > 속성 > 추천 > 반영 가운데 하나만 보인다", () => {
    const now = { tier: 5.2, pattern: "단일", recommend: "상", ratingEnabled: true };
    const chip = (over: Partial<TableEntryResponse>, tier = 5.2) => {
      const { container, unmount } = render(<SeasonChangeChip entry={{ ...entry(1, "a", "단일"), now, ...over }} tier={tier} />);
      const text = container.textContent;
      unmount();
      return text;
    };
    expect(chip({ ratingEnabled: false })).toBe("반영 변경");
    expect(chip({ ratingEnabled: false, recommend: null })).toBe("추천 변경");
    expect(chip({ ratingEnabled: false, recommend: "하", pattern: "복합" })).toBe("속성 변경");
    expect(chip({ ratingEnabled: false, recommend: "하", pattern: "복합" }, 5.3)).toBe("5.2 → 5.3");
  });

  it("모드에서 연 `지금 시즌` 폼에는 다음 시즌 값이 아니라 지금 값이 들어간다", () => {
    const [next] = NEXT.map(toTierGroup);
    const now = currentTableValues(next.tier, next.entries[0]);
    expect([now.tier, now.entry.pattern]).toEqual([5.8, "단일"]);
    // 추천도와 반영도 지금 값으로 되돌린다. 아니면 다음 시즌 값이 지금 서열표에 저장된다
    const changed = { ...entry(3, "b", "단일"), recommend: "하", ratingEnabled: false, now: { tier: 5.7, pattern: "단일", recommend: null, ratingEnabled: true } };
    expect(currentTableValues(5.7, changed).entry).toMatchObject({ recommend: null, ratingEnabled: true });
    expect(currentTableValues(5.7, entry(2, "a", "단일"))).toEqual({ tier: 5.7, entry: entry(2, "a", "단일") });
  });
});
