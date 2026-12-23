import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PatternRadarCard, PatternRadarView } from "@/components/mypage/PatternRadarCard";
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
  const stats = patternStats([group([...many(1, "단일", 34, 92.4), ...many(100, "복합", 22, 88.1), ...many(200, "이중", 14, 79.8), ...many(300, "삼중", 3, 70.2)])]);

  it("축마다 '속성 · N곡'과 평균, 5곡 미만은 흐린 글자와 빈 점", () => {
    const { container } = render(<PatternRadarView stats={stats} />);
    const single = container.querySelector('g[data-axis="단일"]')!;
    expect(single).toHaveTextContent("단일 · 34곡");
    expect(single).toHaveTextContent("92.4");
    expect(single.getAttribute("data-few")).toBe("false");
    const triple = container.querySelector('g[data-axis="삼중"]')!;
    expect(triple).toHaveTextContent("삼중 · 3곡");
    expect(triple.getAttribute("data-few")).toBe("true");
    expect(container.querySelector('circle[data-key="삼중"]')?.getAttribute("data-hollow")).toBe("true");
    expect(container.querySelector('circle[data-key="단일"]')?.getAttribute("data-hollow")).toBe("false");
    expect(screen.getByRole("img")).toHaveAccessibleName(/속성별 달성률 레이더/);
  });

  it("줄: 곡 수 글자·평균, 5곡 미만은 '아직 적어요'", () => {
    render(<PatternRadarView stats={stats} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    expect(within(rows[0]).getByText("34곡 플레이")).toBeInTheDocument();
    expect(rows[0]).not.toHaveTextContent("아직 적어요");
    expect(rows[3]).toHaveTextContent("3곡 플레이 · 아직 적어요");
    expect(rows[3]).toHaveTextContent("70.2");
  });

  it("PC 크기: 레이더는 최대 폭이 있고, 2단 묶음 안에 레이더와 목록이 같이 있다", () => {
    render(<PatternRadarView stats={stats} />);
    const radar = screen.getByRole("img");
    const list = screen.getByRole("list");
    expect(radar).toHaveClass("mx-auto", "w-full", "max-w-[26rem]");
    const layout = radar.parentElement!;
    expect(layout).toHaveClass("flex-col", "md:grid", "md:grid-cols-2", "md:items-center");
    expect(list.parentElement).toBe(layout);
    // 위쪽 구분선은 한 단일 때만 있다
    expect(list).toHaveClass("border-t", "md:border-t-0");
    // 안내 박스는 2단 아래 전폭이다
    expect(layout.querySelector("[data-hint]")).toBeNull();
    expect(layout.nextElementSibling).toHaveAttribute("data-hint", "삼중");
  });

  it("안내 박스: 가장 적게 친 속성이 5곡 미만이면 보이고, 버튼은 없다", () => {
    render(<PatternRadarView stats={stats} />);
    expect(screen.getByText("삼중은 아직 3곡만 쳤어요. 다양한 속성에도 도전해 보세요.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("5곡 미만 속성이 없으면 안내 박스를 숨긴다", () => {
    const ok = patternStats([group([...many(1, "단일", 6, 90), ...many(10, "복합", 6, 90), ...many(20, "이중", 6, 90), ...many(30, "삼중", 6, 90)])]);
    const { container } = render(<PatternRadarView stats={ok} />);
    expect(container.querySelector("[data-hint]")).toBeNull();
    expect(screen.queryByText(/도전해 보세요/)).toBeNull();
  });

  it("기록이 없는 속성은 평균 –이고 레이더 점은 중심", () => {
    const { container } = render(<PatternRadarView stats={patternStats([group(many(1, "단일", 6, 90))])} />);
    expect(container.querySelector('g[data-axis="삼중"]')).toHaveTextContent("–");
    expect(screen.getAllByRole("listitem")[3]).toHaveTextContent("–");
    const dot = container.querySelector('circle[data-key="삼중"]')!;
    expect(Number(dot.getAttribute("cx"))).toBeCloseTo(160, 1);
    expect(Number(dot.getAttribute("cy"))).toBeCloseTo(146, 1);
    expect(screen.getByText("복합은 아직 0곡만 쳤어요. 다양한 속성에도 도전해 보세요.")).toBeInTheDocument();
  });
});

describe("PatternRadarCard (불러오기)", () => {
  it("서열표 전체 채보를 받아 그린다", async () => {
    const tables = [{ id: 1, status: "ACTIVE", noteOption: "SUPER_RANDOM_PLUS" }];
    const page = { content: [group([...many(1, "단일", 6, 90)])], totalPages: 1 };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) =>
      new Response(JSON.stringify(String(input).includes("/entries") ? page : tables), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <PatternRadarCard userId={1} />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByText("속성별 달성률")).toBeInTheDocument());
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("6곡 플레이");
    vi.unstubAllGlobals();
  });
});
