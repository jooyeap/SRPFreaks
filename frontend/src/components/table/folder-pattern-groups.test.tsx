import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TierFolderView } from "@/components/table/TierFolderView";
import { regroupEntries } from "@/lib/difficulty-table";
import { orderedEntries, splitByPattern, visiblePatternParts } from "@/lib/folder-pattern-stats";
import { tableNavView } from "@/lib/detail-nav";
import { buildPatternGrid } from "@/lib/pattern-grid";
import { EMPTY_FILTERS } from "@/lib/difficulty-table";
import type { DifficultyTableResponse, PageResponse, TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import type { AchievementStage } from "@/lib/types";

const { replaceMock } = vi.hoisted(() => ({ replaceMock: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: replaceMock, push: vi.fn(), back: vi.fn() }) }));

const table: DifficultyTableResponse = { id: 3, name: "SRN+ 서열표", instrumentPart: "GUITAR", noteOption: "SUPER_RANDOM_PLUS", status: "ACTIVE", revision: 1 };

function entry(id: number, title: string, pattern: string | null, mine: { rate: number; stage: AchievementStage } | null, recommend = "상"): TableEntryResponse {
  return {
    entryId: id,
    songDifficultyId: id,
    songId: id,
    title,
    addedVersion: "V5",
    part: "GUITAR",
    difficulty: "MASTER",
    level: 9.5,
    tierUncertain: false,
    recommend,
    recommendUncertain: false,
    pattern,
    patternUncertain: false,
    ratingEnabled: true,
    mine: mine && { rate: mine.rate, fullCombo: false, stage: mine.stage },
  };
}

/** 서버가 주는 묶음 머리 숫자는 채보 목록에서 센 값과 같으므로 같은 계산(regroupEntries)으로 채운다. 기대값은 아래 손계산이다 */
function groupOf(tier: number, entries: TableEntryResponse[]): TierGroupResponse {
  const base = { tier, total: 0, recorded: 0, exc: 0, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 0, averageRecorded: null, averageWithZero: 0, entries: [] };
  return regroupEntries(base, entries);
}

/*
 * 손으로 계산한 값 (6.0 폴더, 곡 7개 · 기록 4개)
 *   단일 3곡: 단일A 96.00(SS) · 단일B 80.00(S) · 단일C 기록 없음 → 기록 2/3, 기록 있는 곡 평균 (96+80)/2 = 88.00, 0% 포함 176/3 = 58.67
 *   복합 2곡: 복합D 90.00(S+) · 복합E 기록 없음 → 기록 1/2, 평균 90.00, 0% 포함 90/2 = 45.00
 *   이중 0곡
 *   삼중 1곡: 삼중F 100.00(EXC) → 기록 1/1, 평균 100.00
 *   기타 1곡: 속성 없음 G, 기록 없음 → 기록 0/1
 *   폴더 전체: 기록 4/7, 기록 있는 곡 평균 (96+80+90+100)/4 = 91.50, 0% 포함 366/7 = 52.29
 */
const sample = [
  entry(1, "단일A", "단일", { rate: 96, stage: "SS" }),
  entry(2, "단일B", "단일", { rate: 80, stage: "S" }, "중"),
  entry(3, "단일C", "단일", null),
  entry(4, "복합D", "복합", { rate: 90, stage: "S+" }),
  entry(5, "복합E", "복합", null),
  entry(6, "삼중F", "삼중", { rate: 100, stage: "EXC" }),
  entry(7, "기타G", null, null),
];

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

describe("서열표 폴더 `목록` 탭의 속성 그룹 (D114)", () => {
  const fetchMock = vi.fn<typeof fetch>();
  // 서버가 속성이 섞인 순서로 줘도 화면은 그룹 순서를 지킨다
  const shuffled = [sample[3], sample[6], sample[0], sample[5], sample[1], sample[4], sample[2]];
  const groups = [groupOf(6.1, [entry(20, "다음곡", "단일", null)]), groupOf(6.0, shuffled)];

  function renderView() {
    replaceMock.mockReset();
    return render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <TierFolderView userId={1} param="6.0" />
      </QueryClientProvider>,
    );
  }
  const pg = (key: string) => document.querySelector(`[data-pattern-group="${key}"]`) as HTMLElement;
  const keys = () => Array.from(document.querySelectorAll("[data-pattern-group]")).map((el) => el.getAttribute("data-pattern-group"));
  /** 그룹 안 곡 줄(모바일 줄이 먼저 오고 데스크톱 표 줄이 뒤따르므로 앞의 n개)의 곡명 순서 */
  const titles = (key: string, n: number) =>
    Array.from(pg(key).querySelectorAll("li"))
      .slice(0, n)
      .map((li) => li.querySelector("a")?.textContent ?? "");

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      const page: PageResponse<TierGroupResponse> = { content: groups, page: 0, size: 20, totalElements: 2, totalPages: 1 };
      if (url.includes("/skills/me/play-level")) return Promise.resolve(json({ status: "NEW_PLAYER", tier: null }));
      if (url.includes("/skills/me")) return Promise.resolve(json({ single: [], other: [], singleLimit: 15, otherLimit: 25 }));
      if (url.includes("/songs")) return Promise.resolve(json({ content: [], page: 0, size: 50, totalElements: 0, totalPages: 0 }));
      return Promise.resolve(url.includes("/entries") ? json(page) : json([table]));
    });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("그룹 순서는 단일 → 복합(단일) → 복합 → 이중 → 삼중 → 기타로 고정이고, 머리글에 곡 수와 평균이 있다 (손계산: 단일 3곡 88.00 · 복합 2곡 90.00)", async () => {
    renderView();
    await screen.findByRole("tablist");
    expect(keys()).toEqual(["단일", "복합(단일)", "복합", "이중", "삼중", "other"]);
    expect(within(pg("단일")).getByRole("heading", { level: 3 })).toHaveTextContent("단일 3곡 평균 88.00%");
    expect(within(pg("복합")).getByRole("heading", { level: 3 })).toHaveTextContent("복합 2곡 평균 90.00%");
    expect(within(pg("삼중")).getByRole("heading", { level: 3 })).toHaveTextContent("삼중 1곡 평균 100.00%");
    expect(within(pg("other")).getByRole("heading", { level: 3 })).toHaveTextContent("기타 1곡 평균 –");
    // 머리글은 기존 색 토큰만 쓴다
    expect(within(pg("단일")).getByRole("heading", { level: 3 }).className).toContain("bg-table-head");
    expect(within(pg("단일")).getByRole("heading", { level: 3 }).className).toContain("text-fg-dim");
  });

  it("0곡 그룹(이중)은 흐리게 하고 곡 줄 없이 머리글만 두며 `0곡` 글자가 그대로 있다", async () => {
    renderView();
    await screen.findByRole("tablist");
    const empty = pg("이중");
    expect(empty).toHaveClass("opacity-45");
    expect(empty).toHaveAttribute("data-empty", "true");
    expect(empty.querySelectorAll("li")).toHaveLength(0);
    expect(within(empty).getByRole("heading", { level: 3 })).toHaveTextContent("이중 0곡 평균 –");
    expect(pg("단일")).not.toHaveClass("opacity-45");
  });

  it("정렬은 그룹 안에서만 적용된다 (내 달성률 낮은 순: 단일은 B 80 → A 96 → 기록 없음 C, 그 뒤에 복합)", async () => {
    renderView();
    await screen.findByRole("tablist");
    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "rateAsc" } });
    expect(keys()).toEqual(["단일", "복합(단일)", "복합", "이중", "삼중", "other"]); // 그룹 순서는 그대로
    expect(titles("단일", 3)).toEqual(["단일B", "단일A", "단일C"]);
    expect(titles("복합", 2)).toEqual(["복합D", "복합E"]);
  });

  it("0% 포함 토글을 켜면 그룹 평균이 바뀐다 (단일 176/3 = 58.67 · 복합 90/2 = 45.00, 0곡 그룹은 `–`)", async () => {
    renderView();
    await screen.findByRole("tablist");
    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));
    fireEvent.click(screen.getByRole("button", { name: "0% 포함" }));
    expect(within(pg("단일")).getByRole("heading", { level: 3 })).toHaveTextContent("평균 58.67%");
    expect(within(pg("복합")).getByRole("heading", { level: 3 })).toHaveTextContent("평균 45.00%");
    expect(within(pg("이중")).getByRole("heading", { level: 3 })).toHaveTextContent("평균 –");
  });

  it("속성 필터 `단일`을 걸면 단일 그룹만 남는다", async () => {
    renderView();
    await screen.findByRole("tablist");
    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));
    const panel = document.getElementById("folder-filters") as HTMLElement;
    fireEvent.click(within(panel).getByRole("button", { name: "단일" }));
    expect(keys()).toEqual(["단일"]);
    expect(within(pg("단일")).getByRole("heading", { level: 3 })).toHaveTextContent("단일 3곡");
  });

  it("속성 필터 `단일 외`는 복합(단일)·복합·이중·삼중만 남기고 곡이 없는 이중은 흐린 머리글로 남는다 (기타는 없음)", async () => {
    renderView();
    await screen.findByRole("tablist");
    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));
    const panel = document.getElementById("folder-filters") as HTMLElement;
    fireEvent.click(within(panel).getByRole("button", { name: "단일 외" }));
    expect(keys()).toEqual(["복합(단일)", "복합", "이중", "삼중"]);
    expect(pg("이중")).toHaveClass("opacity-45");
  });

  it("추천 필터와 조합: 추천 `중`이면 단일B만 남고 나머지 그룹은 0곡 머리글(기타 제외)이다", async () => {
    renderView();
    await screen.findByRole("tablist");
    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));
    fireEvent.click(screen.getByRole("button", { name: "중" }));
    expect(keys()).toEqual(["단일", "복합(단일)", "복합", "이중", "삼중"]);
    expect(within(pg("단일")).getByRole("heading", { level: 3 })).toHaveTextContent("단일 1곡 평균 80.00%");
    expect(pg("복합")).toHaveClass("opacity-45");
  });

  it("이웃 난이도로 쓸면 이동하는 규칙은 그대로다 (그룹 목록 안에서도 좌우 스와이프)", async () => {
    renderView();
    await screen.findByRole("tablist");
    const area = screen.getByTestId("folder-swipe-area");
    fireEvent.touchStart(area, { touches: [{ clientX: 200, clientY: 300 }] });
    fireEvent.touchEnd(area, { changedTouches: [{ clientX: 100, clientY: 300 }] });
    expect(replaceMock).toHaveBeenLastCalledWith("/table/folder/6.1", { scroll: false });
  });
});

describe("곡 상세의 이전/다음 곡 순서가 폴더의 그룹 순서와 같다 (D114)", () => {
  const group = groupOf(6.0, [sample[3], sample[6], sample[0], sample[5], sample[1], sample[4], sample[2]]);

  it("orderedEntries: 그룹 순서 안에서 각각 정렬한다 (낮은 순이면 단일 B·A·C → 복합 D·E → 삼중 F → 기타 G)", () => {
    expect(orderedEntries(group, "rateAsc").map((e) => e.title)).toEqual(["단일B", "단일A", "단일C", "복합D", "복합E", "삼중F", "기타G"]);
    expect(orderedEntries(group, "level").map((e) => e.title)).toEqual(["단일A", "단일B", "단일C", "복합D", "복합E", "삼중F", "기타G"]);
  });

  it("visiblePatternParts: 속성 필터가 있으면 그 속성의 그룹만 돌려준다", () => {
    expect(visiblePatternParts(group, ["복합", "삼중"]).map((p) => p.key)).toEqual(["복합", "삼중"]);
    expect(visiblePatternParts(group).map((p) => p.key)).toEqual(["단일", "복합(단일)", "복합", "이중", "삼중", "other"]);
  });

  it("그룹 경계에서 이동한다: 단일 C(단일의 마지막)의 다음은 복합 D, 복합 D의 이전은 단일 C (내 달성률 낮은 순)", () => {
    const ctx = { source: "table" as const, sort: "rateAsc" as const, filters: EMPTY_FILTERS, current: 3 };
    const atC = tableNavView([group], ctx, 3);
    // 속성 그룹 없이 한 줄로 정렬했다면 C의 다음은 기록 없는 E(5)였다
    expect(atC?.next).toEqual({ kind: "go", songId: 4, chartId: 4 });
    expect(atC?.position).toBe(3);
    const atD = tableNavView([group], { ...ctx, current: 4 }, 4);
    expect(atD?.prev).toEqual({ kind: "go", songId: 3, chartId: 3 });
    expect(atD?.position).toBe(4);
    expect(atD?.total).toBe(7);
  });

  it("속성 필터가 걸려 있으면 필터에 맞는 그룹 순서로 센다 (복합 필터: D·E 둘뿐)", () => {
    const ctx = { source: "table" as const, sort: "level" as const, filters: { ...EMPTY_FILTERS, pattern: ["복합"] }, current: 4 };
    const view = tableNavView([group], ctx, 4);
    expect(view?.total).toBe(2);
    expect(view?.position).toBe(1);
    expect(view?.next).toEqual({ kind: "go", songId: 5, chartId: 5 });
  });
});

/*
 * D134(D115 개정): 속성 `복합(단일)` 채보는 폴더 화면에서 `복합`과 따로 센다.
 * 손계산 (6.0 폴더): 단일 H 95.00(SS) · 복합 D 90.00(S+) · 복합 E 기록 없음 · 복합(단일) X 80.00(S) · 복합(단일) Y 기록 없음 · 기타 G 기록 없음
 *   복합(단일) 묶음 = X, Y → 2곡, 기록 1/2, 평균 80.00, 0% 포함 80/2 = 40.00
 *   복합 묶음 = D, E → 2곡, 기록 1/2, 평균 90.00
 *   기타 묶음 = G 1곡. 폴더 합계 6곡 · 기록 3 (95+90+80 = 265, 평균 88.33)
 */
describe("복합(단일)은 복합과 따로 묶인다 (D134)", () => {
  const charts = [
    entry(31, "단일H", "단일", { rate: 95, stage: "SS" }),
    entry(32, "복합D", "복합", { rate: 90, stage: "S+" }),
    entry(33, "복합E", "복합", null),
    entry(34, "복단X", "복합(단일)", { rate: 80, stage: "S" }),
    entry(35, "복단Y", "복합(단일)", null),
    entry(36, "기타G", null, null),
  ];
  const group = groupOf(6.0, charts);

  it("복합(단일) 2곡과 복합 2곡이 각각 자기 묶음에 들어가고 기타에는 없다", () => {
    const parts = splitByPattern(group);
    expect(parts.map((p) => p.key)).toEqual(["단일", "복합(단일)", "복합", "이중", "삼중", "other"]);
    expect(parts[1].group.entries.map((e) => e.title)).toEqual(["복단X", "복단Y"]);
    expect(parts[1].group).toMatchObject({ total: 2, recorded: 1 });
    expect(parts[1].group.averageRecorded).toBeCloseTo(80, 10);
    expect(parts[1].group.averageWithZero).toBeCloseTo(40, 10);
    expect(parts[2].group.entries.map((e) => e.title)).toEqual(["복합D", "복합E"]);
    expect(parts[5].group.entries.map((e) => e.title)).toEqual(["기타G"]);
  });

  it("묶음 합계(곡 수·기록 수)는 폴더 전체와 같다 (6곡 · 기록 3)", () => {
    const parts = splitByPattern(group);
    expect(parts.reduce((a, p) => a + p.group.total, 0)).toBe(group.total);
    expect(parts.reduce((a, p) => a + p.group.recorded, 0)).toBe(group.recorded);
    expect(group.total).toBe(6);
    expect(group.recorded).toBe(3);
  });

  it("정렬은 각 묶음 안에서 적용된다 (낮은 순: 복합(단일) X·Y → 복합 D·E)", () => {
    expect(orderedEntries(group, "rateAsc").map((e) => e.title)).toEqual(["단일H", "복단X", "복단Y", "복합D", "복합E", "기타G"]);
  });

  it("곡 상세 이전/다음도 같은 순서다 (단일H 다음은 복단X, 복단Y 다음은 복합D, 복합E 다음은 기타G)", () => {
    const next = (id: number) => tableNavView([group], { source: "table", sort: "level", filters: EMPTY_FILTERS, current: id }, id);
    expect(next(31)?.next).toEqual({ kind: "go", songId: 34, chartId: 34 });
    expect(next(35)?.next).toEqual({ kind: "go", songId: 32, chartId: 32 });
    expect(next(35)?.position).toBe(3);
    expect(next(33)?.next).toEqual({ kind: "go", songId: 36, chartId: 36 });
  });

  it("속성 필터 값마다 자기 묶음만 남는다", () => {
    expect(visiblePatternParts(group, ["복합(단일)"]).map((p) => p.key)).toEqual(["복합(단일)"]);
    expect(visiblePatternParts(group, ["복합"]).map((p) => p.key)).toEqual(["복합"]);
  });

  it("속성별 화면의 칸 숫자는 폴더에서 같은 속성 묶음의 기록/전체와 같다", () => {
    const row = buildPatternGrid([group], EMPTY_FILTERS).rows[0];
    for (const part of splitByPattern(group)) {
      if (part.key === "other") continue;
      expect(row.cells[part.key]).toMatchObject({ total: part.group.total, recorded: part.group.recorded });
    }
  });
});

describe("폴더 화면: 복합(단일)이 목록 그룹과 현황 줄에 따로 나온다 (D134)", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const folder = groupOf(6.0, [
    entry(31, "단일H", "단일", { rate: 95, stage: "SS" }),
    entry(32, "복합D", "복합", { rate: 90, stage: "S+" }),
    entry(33, "복합E", "복합", null),
    entry(34, "복단X", "복합(단일)", { rate: 80, stage: "S" }),
    entry(35, "복단Y", "복합(단일)", null),
    entry(36, "기타G", null, null),
  ]);
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      const page: PageResponse<TierGroupResponse> = { content: [folder], page: 0, size: 20, totalElements: 1, totalPages: 1 };
      if (url.includes("/skills/me/play-level")) return Promise.resolve(json({ status: "NEW_PLAYER", tier: null }));
      if (url.includes("/skills/me")) return Promise.resolve(json({ single: [], other: [], singleLimit: 15, otherLimit: 25 }));
      if (url.includes("/songs")) return Promise.resolve(json({ content: [], page: 0, size: 50, totalElements: 0, totalPages: 0 }));
      return Promise.resolve(url.includes("/entries") ? json(page) : json([table]));
    });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  function renderView() {
    return render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <TierFolderView userId={1} param="6.0" />
      </QueryClientProvider>,
    );
  }

  it("목록: 그룹 머리글이 `복합(단일) 2곡 평균 80.00%`와 `복합 2곡 평균 90.00%`다", async () => {
    renderView();
    await screen.findByRole("tablist");
    const head = (key: string) => within(document.querySelector(`[data-pattern-group="${key}"]`) as HTMLElement).getByRole("heading", { level: 3 });
    expect(head("복합(단일)")).toHaveTextContent("복합(단일) 2곡 평균 80.00%");
    expect(head("복합")).toHaveTextContent("복합 2곡 평균 90.00%");
    expect(document.querySelector('[data-pattern-group="other"]')).toHaveTextContent("기타 1곡");
  });

  it("현황: 속성별 현황에 복합(단일) 줄이 따로 있고 기록 수 합이 폴더와 같다", async () => {
    renderView();
    await screen.findByRole("tablist");
    fireEvent.click(screen.getByRole("tab", { name: "현황" }));
    const section = await screen.findByRole("region", { name: "속성별 현황" });
    const row = (key: string) => section.querySelector(`[data-pattern="${key}"]`) as HTMLElement;
    expect(row("복합(단일)")).toHaveTextContent("복합(단일) 2곡");
    expect(row("복합(단일)")).toHaveTextContent("기록 1/2 · 평균 80.00%");
    expect(row("복합")).toHaveTextContent("기록 1/2 · 평균 90.00%");
    const sum = Array.from(section.querySelectorAll("[data-pattern]")).reduce((acc, el) => acc + Number(/기록 (\d+)\//.exec(el.textContent ?? "")?.[1]), 0);
    expect(sum).toBe(3);
  });
});
