import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TierFolderView } from "@/components/table/TierFolderView";
import { clearCarriedFolderTab } from "@/lib/folder-tab";
import { regroupEntries } from "@/lib/difficulty-table";
import { splitByPattern } from "@/lib/folder-pattern-stats";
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

describe("서열표 폴더 화면: 목록 | 현황 탭 + 한 줄 검색·필터 (D113)", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const groups = [groupOf(6.1, [entry(20, "다음곡", "단일", null)]), groupOf(6.0, sample)];

  function renderView(param = "6.0", userId = 1) {
    replaceMock.mockReset();
    return render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <TierFolderView userId={userId} param={param} />
      </QueryClientProvider>,
    );
  }
  const list = () => screen.getByRole("tab", { name: "목록" });
  const detail = () => screen.getByRole("tab", { name: "현황" });

  beforeEach(() => {
    clearCarriedFolderTab();
    fetchMock.mockReset();
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      const page: PageResponse<TierGroupResponse> = { content: groups, page: 0, size: 20, totalElements: 2, totalPages: 1 };
      const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ rank: i + 1, score: i + 1 === n ? (n === 15 ? 258 : 300) : 400 }));
      if (url.includes("/skills/me/play-level")) return Promise.resolve(json({ status: "NEW_PLAYER", tier: null }));
      if (url.includes("/skills/me")) return Promise.resolve(json({ single: rows(15), other: rows(25), singleLimit: 15, otherLimit: 25 }));
      if (url.includes("/songs")) return Promise.resolve(json({ content: [], page: 0, size: 50, totalElements: 0, totalPages: 0 }));
      return Promise.resolve(url.includes("/entries") ? json(page) : json([table]));
    });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  describe("탭", () => {
    it("머리 줄에 `목록 | 현황` 전환이 있고 처음에는 목록이 선택돼 있다 (role tablist/tab/tabpanel)", async () => {
      renderView();
      await screen.findByRole("tablist", { name: "폴더 보기 전환" });
      expect(list()).toHaveAttribute("aria-selected", "true");
      expect(detail()).toHaveAttribute("aria-selected", "false");
      expect(within(list()).getByText("목록").className).toContain("bg-chip-on-bg"); // 선택은 배경 + 굵은 글자(색에만 기대지 않는다)
      expect(within(list()).getByText("목록").className).toContain("font-bold");
      expect(within(detail()).getByText("현황").className).toContain("text-fg-sub");
      expect(list().className).toContain("min-h-11"); // 보이는 칸은 작아도 누르는 칸은 44px
      // 탭이 가리키는 패널이 있다
      const panel = screen.getByRole("tabpanel", { name: "목록" });
      expect(panel).toHaveAttribute("id", list().getAttribute("aria-controls"));
    });

    it("목록 탭: 목록 카드 머리에 진행도 요약이 한 번만 있고 도넛·속성별 현황·임계 안내는 없다", async () => {
      renderView();
      await screen.findByRole("tablist");
      const bar = screen.getByRole("heading", { name: /6\.0 진행도/ }).closest("header") as HTMLElement;
      expect(bar).toHaveTextContent("6.0 진행도 57%"); // 4/7 = 57.14 -> 57
      expect(bar).toHaveTextContent("평균 91.50%");
      expect(within(bar).getByText("EXC").nextElementSibling).toHaveTextContent("1");
      expect(bar).toHaveTextContent("S 미만 0");
      expect(bar).toHaveTextContent("기록 4/7");
      expect(document.querySelector("[data-donut]")).toBeNull();
      expect(screen.queryByText("속성별 현황")).not.toBeInTheDocument();
      expect(screen.queryByText(/레이팅에 반영됩니다/)).not.toBeInTheDocument();
    });

    it("현황 탭을 누르면 도넛·속성별 현황·임계 안내가 보이고 목록 패널은 가려진다", async () => {
      renderView();
      await screen.findByRole("tablist");
      fireEvent.click(detail());
      expect(detail()).toHaveAttribute("aria-selected", "true");
      expect(await screen.findByText("속성별 현황")).toBeInTheDocument();
      expect(document.querySelector("[data-donut]")).not.toBeNull();
      expect(await screen.findByText(/이 구간은 단일/)).toHaveTextContent("이 구간은 단일 85% · 그 외 95% 이상이면 레이팅에 반영됩니다.");
      expect(screen.queryByRole("tabpanel", { name: "목록" })).not.toBeInTheDocument(); // hidden = 접근성 트리에서 빠진다
      expect(screen.getByRole("tabpanel", { name: "현황" })).toBeInTheDocument();
      expect(screen.getAllByRole("heading", { name: /6\.0 진행도/ })).toHaveLength(1); // 진행도 요약이 겹치지 않는다
    });

    it("좌우 화살표·Home·End로 탭을 옮기면 바로 선택되고 포커스가 따라간다", async () => {
      renderView();
      await screen.findByRole("tablist");
      list().focus();
      fireEvent.keyDown(list(), { key: "ArrowRight" });
      expect(detail()).toHaveAttribute("aria-selected", "true");
      expect(detail()).toHaveFocus();
      expect(detail()).toHaveAttribute("tabindex", "0");
      expect(list()).toHaveAttribute("tabindex", "-1");
      fireEvent.keyDown(detail(), { key: "ArrowRight" }); // 끝에서 처음으로
      expect(list()).toHaveAttribute("aria-selected", "true");
      fireEvent.keyDown(list(), { key: "End" });
      expect(detail()).toHaveAttribute("aria-selected", "true");
      fireEvent.keyDown(detail(), { key: "Home" });
      expect(list()).toHaveAttribute("aria-selected", "true");
      fireEvent.keyDown(list(), { key: "ArrowLeft" });
      expect(detail()).toHaveAttribute("aria-selected", "true");
    });

    it("탭을 오가도 검색어와 걸어 둔 필터·정렬이 그대로다", async () => {
      renderView();
      await screen.findByRole("tablist");
      fireEvent.change(screen.getByLabelText("곡 검색어"), { target: { value: "단일" } });
      fireEvent.click(screen.getByRole("button", { name: /^필터/ }));
      fireEvent.click(screen.getByRole("button", { name: "중" }));
      fireEvent.click(detail());
      fireEvent.click(list());
      expect(screen.getByLabelText("곡 검색어")).toHaveValue("단일");
      expect(screen.getByRole("button", { name: "중" })).toHaveAttribute("aria-pressed", "true");
    });

    it("목록 탭에서 좌우로 쓸면 이웃 난이도로 가고, 현황을 다녀와도 같다", async () => {
      renderView();
      await screen.findByRole("tablist");
      fireEvent.click(detail());
      fireEvent.click(list());
      const area = screen.getByTestId("folder-swipe-area");
      fireEvent.touchStart(area, { touches: [{ clientX: 200, clientY: 300 }] });
      fireEvent.touchEnd(area, { changedTouches: [{ clientX: 100, clientY: 300 }] });
      expect(replaceMock).toHaveBeenLastCalledWith("/table/folder/6.1", { scroll: false });
    });

    it("현황 탭에서 아래 이웃 난이도 버튼으로 옮기면 다음 폴더도 현황 탭으로 시작한다", async () => {
      const first = renderView();
      await screen.findByRole("tablist");
      fireEvent.click(detail());
      fireEvent.click(await screen.findByRole("button", { name: "다음 난이도 6.1" }));
      expect(replaceMock).toHaveBeenLastCalledWith("/table/folder/6.1", { scroll: false });
      first.unmount();
      renderView("6.1"); // 화면은 난이도마다 새로 마운트된다
      await screen.findByRole("tablist");
      expect(detail()).toHaveAttribute("aria-selected", "true");
    });

    it("옮긴 것이 아니라 처음 들어온 폴더는 목록 탭으로 시작한다", async () => {
      renderView();
      await screen.findByRole("tablist");
      expect(list()).toHaveAttribute("aria-selected", "true");
    });
  });

  describe("한 줄 검색·필터", () => {
    it("예전 검색 카드의 제목·안내 글자·접힌 필터 줄은 없고, 입력칸과 `필터` 버튼이 같은 줄에 있다", async () => {
      renderView();
      await screen.findByRole("tablist");
      const input = screen.getByLabelText("곡 검색어");
      const button = screen.getByRole("button", { name: /^필터/ });
      expect(screen.queryByRole("heading", { name: "서열표 곡 검색" })).not.toBeInTheDocument();
      expect(screen.queryByText(/곡명이나 아티스트를 입력하면/)).not.toBeInTheDocument();
      expect(input.parentElement).toBe(button.parentElement); // 한 줄(같은 가로 묶음)
      expect(input.className).toContain("min-h-11"); // 44px
      expect(button.className).toContain("min-h-11");
      expect(button).toHaveAttribute("aria-expanded", "false");
      expect(document.getElementById("folder-filters")).toHaveClass("hidden"); // 접혀 있다(모바일)
    });

    it("`필터`를 누르면 파트가 아닌 추천·속성·정렬·평균 계산 패널이 펼쳐진다", async () => {
      renderView();
      await screen.findByRole("tablist");
      const button = screen.getByRole("button", { name: /^필터/ });
      fireEvent.click(button);
      expect(button).toHaveAttribute("aria-expanded", "true");
      const panel = document.getElementById("folder-filters") as HTMLElement;
      expect(panel).toHaveClass("flex");
      expect(within(panel).getByText("추천")).toBeInTheDocument();
      expect(within(panel).getByText("속성")).toBeInTheDocument();
      expect(within(panel).getByText("정렬")).toBeInTheDocument();
      expect(within(panel).getByText("평균 계산")).toBeInTheDocument();
      fireEvent.click(button);
      expect(panel).toHaveClass("hidden");
    });

    it("걸린 조건이 있으면 버튼에 개수가 보이고(접어도), 읽는 글자에는 조건 요약이 있다", async () => {
      renderView();
      await screen.findByRole("tablist");
      const button = screen.getByRole("button", { name: /^필터/ });
      expect(within(button).queryByText("1")).not.toBeInTheDocument();
      fireEvent.click(button);
      fireEvent.click(screen.getByRole("button", { name: "중" })); // 추천 1종
      fireEvent.click(screen.getByRole("button", { name: "0% 포함" })); // 평균 계산 바꿈
      fireEvent.click(button); // 접는다
      expect(within(button).getByText("2")).toBeInTheDocument();
      expect(button).toHaveTextContent("추천 중");
    });

    it("검색어를 입력하면 입력칸 아래에 결과가 나오고, 누르면 곡 상세로 가는 링크다", async () => {
      fetchMock.mockImplementation((input) => {
        const url = String(input);
        const page: PageResponse<TierGroupResponse> = { content: groups, page: 0, size: 20, totalElements: 2, totalPages: 1 };
        if (url.includes("/skills/me/play-level")) return Promise.resolve(json({ status: "NEW_PLAYER", tier: null }));
        if (url.includes("/skills/me")) return Promise.resolve(json({ single: [], other: [], singleLimit: 15, otherLimit: 25 }));
        if (url.includes("/songs")) {
          return Promise.resolve(
            json({
              content: [{ songDifficultyId: 1, songId: 1, title: "단일A", addedVersion: null, part: "GUITAR", difficulty: "MASTER", level: 9.5, mine: null }],
              page: 0,
              size: 50,
              totalElements: 1,
              totalPages: 1,
            }),
          );
        }
        return Promise.resolve(url.includes("/entries") ? json(page) : json([table]));
      });
      renderView();
      await screen.findByRole("tablist");
      expect(screen.queryByRole("list", { name: "검색 결과" })).not.toBeInTheDocument(); // 입력 전에는 결과 칸이 없다
      fireEvent.change(screen.getByLabelText("곡 검색어"), { target: { value: "단일A" } });
      const results = await screen.findByRole("list", { name: "검색 결과" });
      const link = within(results).getByRole("link", { name: /단일A/ });
      expect(link.getAttribute("href")).toMatch(/^\/songs\/1/);
    });

    it("좌측 하단 검색 버튼(lg 이상)을 누르면 이 입력칸으로 포커스가 간다", async () => {
      Element.prototype.scrollIntoView = vi.fn();
      renderView();
      await screen.findByRole("tablist");
      const input = screen.getByLabelText("곡 검색어");
      expect(input).not.toHaveFocus();
      fireEvent.click(screen.getByRole("button", { name: "곡 검색" }));
      expect(input).toHaveFocus();
    });
  });

  describe("현황 탭의 속성별 분포 (손으로 계산한 값)", () => {
    async function openDetail() {
      renderView();
      await screen.findByRole("tablist");
      fireEvent.click(detail());
      return await screen.findByRole("region", { name: "속성별 현황" });
    }
    const row = (section: HTMLElement, pattern: string) => section.querySelector(`[data-pattern="${pattern}"]`) as HTMLElement;

    it("단일·복합(단일)·복합·이중·삼중·기타 순서로 곡 수와 `기록 n/전체 · 평균`을 보여 준다 (0% 미포함)", async () => {
      const section = await openDetail();
      const rows = Array.from(section.querySelectorAll("[data-pattern]")).map((el) => el.getAttribute("data-pattern"));
      expect(rows).toEqual(["단일", "복합(단일)", "복합", "이중", "삼중", "other"]);
      expect(row(section, "단일")).toHaveTextContent("단일 3곡");
      expect(row(section, "단일")).toHaveTextContent("기록 2/3 · 평균 88.00%");
      expect(row(section, "복합")).toHaveTextContent("복합 2곡");
      expect(row(section, "복합")).toHaveTextContent("기록 1/2 · 평균 90.00%");
      expect(row(section, "이중")).toHaveTextContent("이중 0곡");
      expect(row(section, "이중")).toHaveTextContent("기록 0/0 · 평균 –");
      expect(row(section, "삼중")).toHaveTextContent("기록 1/1 · 평균 100.00%");
      expect(row(section, "other")).toHaveTextContent("기타 1곡");
      expect(row(section, "other")).toHaveTextContent("기록 0/1 · 평균 –");
    });

    it("속성별 기록 수의 합은 폴더의 기록 수(도넛 옆 4/7)와 같다", async () => {
      const section = await openDetail();
      const sum = Array.from(section.querySelectorAll("[data-pattern]")).reduce((acc, el) => {
        const m = /기록 (\d+)\/(\d+)/.exec(el.textContent ?? "");
        return { recorded: acc.recorded + Number(m?.[1]), total: acc.total + Number(m?.[2]) };
      }, { recorded: 0, total: 0 });
      expect(sum).toEqual({ recorded: 4, total: 7 });
      expect(screen.getByRole("region", { name: "6.0 진행도" })).toHaveTextContent("기록 4 / 7곡");
    });

    it("단계 비율 막대: 단일은 SS 1칸·S 1칸이 전체 3곡 기준 33.3%씩이고 나머지는 바탕이다", async () => {
      const section = await openDetail();
      const segments = Array.from(row(section, "단일").querySelectorAll("[data-stage-bar] [data-stage]"));
      expect(segments.map((s) => s.getAttribute("data-stage"))).toEqual(["SS", "S"]);
      expect(segments.map((s) => (s as HTMLElement).style.width)).toEqual(["33.33333333333333%", "33.33333333333333%"]);
    });

    it("0% 포함 토글을 켜면 평균이 0% 포함 값이 된다 (단일 58.67 · 복합 45.00, 곡이 없는 이중은 `–`)", async () => {
      renderView();
      await screen.findByRole("tablist");
      fireEvent.click(screen.getByRole("button", { name: /^필터/ }));
      fireEvent.click(screen.getByRole("button", { name: "0% 포함" }));
      fireEvent.click(detail());
      const section = await screen.findByRole("region", { name: "속성별 현황" });
      expect(row(section, "단일")).toHaveTextContent("평균 58.67%");
      expect(row(section, "복합")).toHaveTextContent("평균 45.00%");
      expect(row(section, "이중")).toHaveTextContent("평균 –");
      expect(screen.getByRole("region", { name: "6.0 진행도" })).toHaveTextContent("평균 52.29%");
    });

    it("추천 필터를 건 채 현황 탭을 보면 걸러진 채보만 센다 (추천 중 = 단일B 1곡)", async () => {
      renderView();
      await screen.findByRole("tablist");
      fireEvent.click(screen.getByRole("button", { name: /^필터/ }));
      fireEvent.click(screen.getByRole("button", { name: "중" }));
      fireEvent.click(detail());
      const section = await screen.findByRole("region", { name: "속성별 현황" });
      expect(row(section, "단일")).toHaveTextContent("단일 1곡");
      expect(row(section, "단일")).toHaveTextContent("기록 1/1 · 평균 80.00%");
      expect(row(section, "복합")).toHaveTextContent("복합 0곡");
      expect(section.querySelector('[data-pattern="other"]')).toBeNull(); // 기타가 0곡이면 줄을 두지 않는다
    });

    it("로그인하지 않은 방문자에게는 임계 안내가 없다", async () => {
      renderView("6.0", 0);
      await screen.findByRole("tablist");
      fireEvent.click(detail());
      await screen.findByRole("region", { name: "속성별 현황" });
      await waitFor(() => expect(screen.queryByText(/레이팅에 반영됩니다/)).not.toBeInTheDocument());
    });
  });
});

describe("splitByPattern", () => {
  it("다섯 속성은 0곡이어도 항상 있고, 그 밖(없음·레이팅 제외)은 기타 한 줄로 모이고(D134) 합이 원래 묶음과 같다", () => {
    const g = groupOf(6.0, [
      entry(1, "a", "단일", { rate: 90, stage: "S+" }),
      entry(2, "b", "레이팅 제외", null),
      entry(3, "c", "복합(단일)", { rate: 70, stage: "B" as AchievementStage }),
      entry(4, "d", null, null),
    ]);
    const parts = splitByPattern(g);
    expect(parts.map((p) => p.key)).toEqual(["단일", "복합(단일)", "복합", "이중", "삼중", "other"]);
    expect(parts.map((p) => p.group.total)).toEqual([1, 1, 0, 0, 0, 2]); // 기타는 b·d
    expect(parts.reduce((acc, p) => acc + p.group.recorded, 0)).toBe(2);
    expect(parts[1].group.belowS).toBe(1); // 복합(단일) 묶음의 B 기록 하나 = S 미만
  });

  it("기타가 0곡이면 돌려주지 않는다", () => {
    expect(splitByPattern(groupOf(6.0, [entry(1, "a", "단일", null)])).map((p) => p.key)).toEqual(["단일", "복합(단일)", "복합", "이중", "삼중"]);
  });
});
