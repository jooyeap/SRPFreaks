import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PatternRadarView } from "@/components/mypage/PatternRadarCard";
import { TableStatsCards } from "@/components/mypage/TableStatsCards";
import type { TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import { patternStats } from "@/lib/pattern-radar";

function entry(id: number, pattern: string, rate: number): TableEntryResponse {
  return {
    entryId: id, songDifficultyId: id, songId: id, title: `t${id}`, addedVersion: null, part: "GUITAR", difficulty: "MASTER",
    level: 8, tierUncertain: false, recommend: null, recommendUncertain: false, pattern, patternUncertain: false,
    ratingEnabled: true, mine: { rate, fullCombo: false, stage: "S" },
  };
}
function many(start: number, pattern: string, n: number, avg: number) {
  return Array.from({ length: n }, (_, i) => entry(start + i, pattern, n % 2 === 1 && i === n - 1 ? avg : i % 2 === 0 ? avg + 1 : avg - 1));
}
function group(entries: TableEntryResponse[]): TierGroupResponse {
  return { tier: 8, total: entries.length, recorded: entries.length, exc: 0, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 0, averageRecorded: null, averageWithZero: 0, entries };
}

afterEach(cleanup);

describe("PatternRadarView (D127)", () => {
  const stats = patternStats([group([...many(1, "단일", 34, 92.4), ...many(100, "복합", 22, 88.1), ...many(200, "이중", 14, 79.8), ...many(300, "삼중", 3, 70.2), ...many(400, "복합(단일)", 18, 90.6)])]);

  it("줄마다 속성·곡 수·평균, 5곡 미만은 빈 점과 '아직 적어요' (막대 목록은 없다)", () => {
    const { container } = render(<PatternRadarView stats={stats} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual(["단일34곡92.4%", "복합(단일)18곡90.6%", "복합22곡88.1%", "이중14곡79.8%", "삼중3곡아직 적어요70.2%"]);
    expect(rows[0]).toHaveAttribute("data-few", "false");
    expect(rows[4]).toHaveAttribute("data-few", "true");
    // 이름이 길어도 곡 수는 줄을 바꾸지 않는다
    expect(screen.getByText("18곡")).toHaveClass("whitespace-nowrap", "shrink-0");
    // 오각형의 긴 축 이름은 괄호 앞에서 두 줄
    expect(container.querySelector('text[data-axis="복합(단일)"] tspan')).toHaveTextContent("(단일)");
    expect(container.querySelector("[data-bar]")).toBeNull();
    expect(container.querySelector('circle[data-key="삼중"]')?.getAttribute("data-hollow")).toBe("true");
    expect(container.querySelector('circle[data-key="단일"]')?.getAttribute("data-hollow")).toBe("false");
    expect(screen.getByRole("img")).toHaveAccessibleName(/속성별 달성률 레이더: 단일 34곡 평균 92\.4/);
  });

  it("레이더는 작은 고정 폭이고 줄 목록과 나란하다. 안내 박스는 그 아래 전폭이다", () => {
    render(<PatternRadarView stats={stats} />);
    const radar = screen.getByRole("img");
    expect(radar).toHaveClass("w-[clamp(110px,38.9vw,140px)]", "shrink-0");
    const layout = radar.parentElement!;
    expect(screen.getByRole("list").parentElement).toBe(layout);
    expect(layout.nextElementSibling).toHaveAttribute("data-hint", "삼중");
  });

  it("안내 박스: 가장 적게 친 속성이 5곡 미만이면 보이고, 버튼은 없다", () => {
    render(<PatternRadarView stats={stats} />);
    expect(screen.getByText("삼중은 아직 3곡만 쳤어요. 다양한 속성에도 도전해 보세요.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("5곡 미만 속성이 없으면 안내 박스를 숨긴다", () => {
    const ok = patternStats([group([...many(1, "단일", 6, 90), ...many(10, "복합", 6, 90), ...many(20, "이중", 6, 90), ...many(30, "삼중", 6, 90), ...many(40, "복합(단일)", 6, 90)])]);
    const { container } = render(<PatternRadarView stats={ok} />);
    expect(container.querySelector("[data-hint]")).toBeNull();
    expect(screen.queryByText(/도전해 보세요/)).toBeNull();
  });

  it("기록이 없는 속성은 평균 –이고 레이더 점은 중심", () => {
    const { container } = render(<PatternRadarView stats={patternStats([group(many(1, "단일", 6, 90))])} />);
    expect(screen.getAllByRole("listitem")[4]).toHaveTextContent("삼중0곡아직 적어요–");
    const dot = container.querySelector('circle[data-key="삼중"]')!;
    expect(Number(dot.getAttribute("cx"))).toBeCloseTo(77, 1);
    expect(Number(dot.getAttribute("cy"))).toBeCloseTo(70, 1);
    expect(screen.getByText("복합(단일)은 아직 0곡만 쳤어요. 다양한 속성에도 도전해 보세요.")).toBeInTheDocument();
  });
});

describe("TableStatsCards (불러오기)", () => {
  it("서열표 전체 채보를 한 번 받아 난이도별 평균과 속성별 달성률을 같이 그린다", async () => {
    const tables = [{ id: 1, status: "ACTIVE", noteOption: "SUPER_RANDOM_PLUS" }];
    const page = { content: [group([...many(1, "단일", 6, 90)])], totalPages: 1 };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) =>
      new Response(JSON.stringify(String(input).includes("/entries") ? page : tables), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <TableStatsCards userId={1} />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByText("속성별 달성률")).toBeInTheDocument());
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("단일6곡");
    expect(screen.getByRole("region", { name: "난이도별 내 평균" })).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/entries"))).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it("못 받으면 오류와 `다시 시도`를 한 번만 보인다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: "INTERNAL", message: "x", timestamp: "t" }), { status: 500, headers: { "Content-Type": "application/json" } })));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <TableStatsCards userId={1} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("난이도별·속성별 평균을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "다시 시도" })).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});
