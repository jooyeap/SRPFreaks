import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyPageView } from "@/components/mypage/MyPageView";
import type { ChartFolderListResponse, RateFolderListResponse, SkillResponse } from "@/lib/api-types";
import type { MyPageState } from "@/lib/my-page";

const skill = {
  noteOption: "SUPER_RANDOM_PLUS",
  totalScore: 10,
  singleScore: 5,
  otherScore: 5,
  tier: { key: "WHITE", displayName: "White", minScore: 0, nextMinScore: 500, nextDisplayName: "Gray" },
  singleLimit: 15,
  otherLimit: 25,
  single: [],
  other: [],
} as unknown as SkillResponse;

const rateFolders: RateFolderListResponse = {
  folders: [
    {
      key: 9.5,
      total: 10,
      recorded: 6,
      averageRecorded: 91.5,
      averageWithZero: 54.9,
      buckets: [
        { bucket: "R95", count: 3, exc: 1, fc: 1 },
        { bucket: "R90", count: 1, exc: 0, fc: 0 },
        { bucket: "R85", count: 0, exc: 0, fc: 0 },
        { bucket: "R80", count: 1, exc: 0, fc: 0 },
        { bucket: "R73", count: 0, exc: 0, fc: 0 },
        { bucket: "BELOW", count: 1, exc: 0, fc: 0 },
        { bucket: "UNPLAYED", count: 4, exc: 0, fc: 0 },
      ],
    },
  ],
};

const folders: ChartFolderListResponse = {
  totalSongs: 1,
  totalCharts: 20,
  versions: [], patternCounts: {},
  folders: [
    { lo: 9, hi: 9.5, total: 20, recorded: 10, exc: 1, fc: 2, ss: 3, sPlus: 0, s: 2, belowS: 2, averageRecorded: null, averageWithZero: 0, subFolders: [] },
  ],
};

describe("MyPageView", () => {
  const fetchMock = vi.fn<typeof fetch>();
  function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }
  function renderView(tab: MyPageState["tab"], axis: MyPageState["axis"] = "level", onStateChange = vi.fn(), view: MyPageState["view"] = null, folder?: number) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MyPageView userId={1} state={{ tab, axis, view, folder }} onStateChange={onStateChange} />
      </QueryClientProvider>,
    );
    return onStateChange;
  }

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/stats/level-rate-folders")) return Promise.resolve(json(rateFolders));
      if (url.includes("/songs/chart-folders")) return Promise.resolve(json(folders));
      if (url.includes("/skills/me/snapshots/status")) return Promise.resolve(json({ canSave: true, reason: null }));
      if (url.includes("/skills/me/snapshots")) return Promise.resolve(json({ content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 }));
      if (url.includes("/skills/me")) return Promise.resolve(json(skill));
      return Promise.resolve(json({}, 404));
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("제목과 레이팅·통계·리스트·라이벌 탭 네 개를 보여 주고, 레이팅 탭에는 전체 달성 현황을 그리지 않는다", async () => {
    renderView("rating");
    expect(screen.getByRole("heading", { level: 1, name: "마이페이지" })).toHaveClass("sr-only"); // 화면에는 보이지 않고 탭이 맨 위다

    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["레이팅", "통계", "리스트", "라이벌"]);
    expect(tabs).toHaveLength(4);
    expect(screen.getByRole("tab", { name: "레이팅" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "통계" })).toHaveAttribute("aria-selected", "false");
    expect(await screen.findByRole("region", { name: "내 레이팅" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "전체 달성 현황" })).toBeNull();
  });

  it.each([null, "analysis"] as const)("레이팅 탭(view=%s)의 하위 전환 줄 오른쪽에 `최근 플레이 가져오기 →` 글자 링크가 있다", (view) => {
    renderView("rating", "level", vi.fn(), view);
    const link = screen.getByRole("link", { name: "최근 플레이 가져오기" });
    expect(link).toHaveAttribute("href", "/import");
    expect(link).toHaveTextContent("최근 플레이 가져오기→");
    expect(link).toHaveClass("min-h-11", "whitespace-nowrap");
    expect(link).not.toHaveClass("border"); // 카드가 아니다
    const group = screen.getByRole("group", { name: "레이팅" });
    expect(group.nextElementSibling).toBe(link);
    expect(group).not.toContainElement(link); // 하위 전환 항목이 아니다
  });

  it.each(["stats", "list", "rival"] as const)("%s 탭에는 가져오기 링크가 없다", (tab) => {
    renderView(tab);
    expect(screen.queryByRole("link", { name: "최근 플레이 가져오기" })).toBeNull();
  });

  it("통계 탭 맨 위에 전체 달성 현황(합산한 단계별 개수)을 보여 준다", async () => {
    renderView("stats");
    const overall = await screen.findByRole("region", { name: "전체 달성 현황" });
    expect(overall).toHaveTextContent("10 / 20 기록");
    expect(overall).toHaveTextContent("50%");
    expect(within(overall).getByText("EXC").closest("li")).toHaveTextContent("1");
    expect(within(overall).getByText("FC").closest("li")).toHaveTextContent("2");
    expect(overall).toHaveTextContent("S 미만 2");
    expect(within(overall).getAllByRole("listitem")).toHaveLength(6); // 한 줄 6칸
  });

  it("레이팅 탭이 선택돼 있으면 내 레이팅을 보여 준다", async () => {
    renderView("rating");
    expect(await screen.findByRole("region", { name: "내 레이팅" })).toBeInTheDocument();
  });

  it("통계 탭이 선택돼 있으면 레벨 폴더 통계를 보여 주고 레이팅 요약은 그리지 않는다", async () => {
    renderView("stats");
    expect(await screen.findByRole("region", { name: "레벨 9.50 ~ 9.99" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "통계" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "레벨" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("tab").slice(-2).map((el) => el.textContent)).toEqual(["난이도", "레벨"]); // 난이도가 먼저
    expect(screen.queryByRole("region", { name: "내 레이팅" })).toBeNull();
  });

  it("폴더를 펼치면 달성률 구간 7개와 95~100 구간의 MAX·FC 뱃지가 보이고, 구간은 목록 화면으로 가는 링크다", async () => {
    renderView("stats");
    const card = await screen.findByRole("region", { name: "레벨 9.50 ~ 9.99" });
    expect(card).toHaveTextContent("기록 6/10");
    fireEvent.click(within(card).getByRole("button", { name: /9\.50 ~ 9\.99/ }));

    const list = within(card).getByRole("list", { name: "9.50 ~ 9.99 달성률 구간" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(7);
    expect(rows[0]).toHaveTextContent("95 ~ 100%");
    expect(rows[0]).toHaveTextContent("MAX 1");
    expect(rows[0]).toHaveTextContent("FC 1");
    expect(rows[1]).not.toHaveTextContent("MAX");
    expect(rows[6]).toHaveTextContent("미플레이");
    expect(within(rows[0]).getByRole("link")).toHaveAttribute("href", "/me/folder?axis=level&key=9.50&bucket=R95");
  });

  it("95~100 구간의 막대는 MAX · FC · SS 순으로 단계별로 칠해진다", async () => {
    renderView("stats");
    const card = await screen.findByRole("region", { name: "레벨 9.50 ~ 9.99" });
    fireEvent.click(within(card).getByRole("button", { name: /9\.50 ~ 9\.99/ }));
    const buckets = within(within(card).getByRole("list", { name: /달성률 구간/ })).getAllByRole("listitem");
    const row = buckets[0];
    const segs = Array.from(row.querySelectorAll("[data-segment]"));
    // R95 3개 = EXC 1 + FC 1 + SS 1, 폴더 전체 10개 기준 각 10%
    expect(segs.map((e) => e.getAttribute("data-segment"))).toEqual(["EXC", "FC", "SS"]);
    expect(segs.map((e) => e.getAttribute("data-stage"))).toEqual(["EXC", "FC", "SS"]);
    expect(segs.map((e) => (e as HTMLElement).style.width)).toEqual(["10%", "10%", "10%"]);
    // 다른 구간은 한 칸(S 구간 90~94.99는 1개)
    expect(buckets[1].querySelectorAll("[data-segment]")).toHaveLength(1);
  });

  it("폴더 줄에 평균이 보이고 `미플레이도 0%로 계산`을 켜면 미플레이를 0%로 넣은 평균으로 바뀐다", async () => {
    renderView("stats");
    const card = await screen.findByRole("region", { name: "레벨 9.50 ~ 9.99" });
    expect(within(card).getByRole("button", { name: /9\.50 ~ 9\.99/ })).toHaveTextContent("평균 91.5%"); // 기본은 0% 미포함
    const zero = screen.getByRole("checkbox", { name: "미플레이도 0%로 계산" });
    expect(zero).not.toBeChecked();

    fireEvent.click(zero);

    expect(zero).toBeChecked();
    const row = within(card).getByRole("button", { name: /9\.50 ~ 9\.99/ });
    expect(row).toHaveTextContent("평균 54.9%");
    fireEvent.click(row);
    expect(card).toHaveTextContent("평균 54.90%"); // 펼친 안에는 둘째 자리까지
  });

  it("단계별 개수는 줄이 아니라 펼친 안에 6칸으로 보인다", async () => {
    renderView("stats");
    const card = await screen.findByRole("region", { name: "레벨 9.50 ~ 9.99" });
    const header = within(card).getByRole("button", { name: /9\.50 ~ 9\.99/ });
    // R95 3개 = EXC 1 + FC 1 + SS 1, S = R90 1 + R80 1, S 미만 = BELOW 1
    expect(header).not.toHaveTextContent("EXC");
    fireEvent.click(header);
    const cells = within(within(card).getByRole("list", { name: "단계 분포" })).getAllByRole("listitem");
    expect(cells.map((el) => el.textContent)).toEqual(["EXC 1", "FC 1", "SS 1", "S+ 0", "S 2", "S 미만 1"]);
  });

  it("펼친 구간의 칩: 90 ~ 94.99%는 S+이고 막대도 같은 단계 색이다", async () => {
    renderView("stats");
    const card = await screen.findByRole("region", { name: "레벨 9.50 ~ 9.99" });
    fireEvent.click(within(card).getByRole("button", { name: /9\.50 ~ 9\.99/ }));
    const chipOf = (label: string) => {
      const link = within(card).getByRole("link", { name: new RegExp(`^${label}`) });
      return { chip: link.querySelector(".stage-chip"), bar: link.querySelector("[data-segment]") };
    };
    const r90 = chipOf("90 ~ 94.99%");
    expect(r90.chip).toHaveTextContent(/^S\+$/);
    expect(r90.chip).toHaveAttribute("data-stage", "S+");
    expect(r90.bar).toHaveAttribute("data-stage", "S+");
    // 85 ~ 89.99%는 87.50을 경계로 S와 S+가 섞인 구간이라 한 칩에 두 칸이다. 막대 색은 S 그대로다
    const mixed = within(within(card).getByRole("link", { name: /^85 ~ 89\.99%/ })).getByRole("img", { name: "S, S+" });
    const halves = Array.from(mixed.children);
    expect(halves.map((el) => el.textContent)).toEqual(["S", "S+"]);
    expect(halves.map((el) => el.getAttribute("data-stage"))).toEqual(["S", "S+"]);
    halves.forEach((el) => expect(el).toHaveClass("stage-chip"));
    expect(chipOf("80 ~ 84.99%").chip).toHaveTextContent(/^S$/);
  });

  it("서버가 S+ 개수를 주면 개수와 막대가 6단계로 나뉜다", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/stats/level-rate-folders")) return Promise.resolve(json({ folders: [{ ...rateFolders.folders[0], sPlus: 1 }] }));
      return Promise.resolve(json({ folders: [] }));
    });
    renderView("stats");
    const card = await screen.findByRole("region", { name: "레벨 9.50 ~ 9.99" });
    const header = within(card).getByRole("button", { name: /9\.50 ~ 9\.99/ });
    // S 이상 구간 2개(R90 1 + R80 1) = S+ 1 + S 1
    fireEvent.click(header);
    const cells = within(within(card).getByRole("list", { name: "단계 분포" })).getAllByRole("listitem");
    expect(cells.map((el) => el.textContent)).toEqual(["EXC 1", "FC 1", "SS 1", "S+ 1", "S 1", "S 미만 1"]);
    const bar = header.querySelector("[data-stage-bar]");
    expect(Array.from(bar?.children ?? []).map((e) => e.getAttribute("data-stage"))).toEqual(["EXC", "FC", "SS", "S+", "S", "A"]);
  });

  it("폴더가 10개를 넘으면 10개씩 나눠 보여 주고 다음 페이지로 넘어간다", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...rateFolders.folders[0], key: 20 - i }));
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/stats/level-rate-folders")) return Promise.resolve(json({ folders: many }));
      if (url.includes("/songs/chart-folders")) return Promise.resolve(json(folders));
      return Promise.resolve(json({}, 404));
    });
    renderView("stats");
    await screen.findByRole("region", { name: "레벨 20.00 ~ 20.49" });
    expect(screen.getAllByRole("region", { name: /^레벨 / })).toHaveLength(10);
    expect(screen.getByText("1 / 2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    expect(screen.getAllByRole("region", { name: /^레벨 / })).toHaveLength(2);
    expect(screen.getByRole("region", { name: "레벨 10.00 ~ 10.49" })).toBeInTheDocument();
  });

  it("난이도 기준을 누르면 바꿔 달라고 알린다", async () => {
    const onStateChange = renderView("stats");
    fireEvent.click(await screen.findByRole("tab", { name: "난이도" }));
    expect(onStateChange).toHaveBeenCalledWith({ tab: "stats", axis: "tier", view: null });
  });

  it("서열표 난이도 기준이면 서열표를 찾아 난이도별 통계를 보여 준다", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/difficulty-tables")) {
        return Promise.resolve(json([{ id: 3, name: "SRN+ 서열표", instrumentPart: "GUITAR", noteOption: "SUPER_RANDOM_PLUS", status: "ACTIVE", revision: 1 }]));
      }
      if (url.includes("/stats/tier-rate-folders")) {
        expect(url).toContain("tableId=3");
        return Promise.resolve(json({ folders: [{ ...rateFolders.folders[0], key: 5.8 }] }));
      }
      if (url.includes("/songs/chart-folders")) return Promise.resolve(json(folders));
      return Promise.resolve(json({}, 404));
    });
    renderView("stats", "tier");
    expect(await screen.findByRole("region", { name: "레이팅 상수 난이도 5.8" })).toBeInTheDocument();
  });

  it("모든 채보를 같은 단계 이상으로 달성한 폴더는 그 단계로 밝아지고 글자도 같이 보인다", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/stats/level-rate-folders")) {
        return Promise.resolve(json({ folders: [{ key: 8, total: 4, recorded: 4, averageRecorded: 97.25, averageWithZero: 97.25, buckets: [
          { bucket: "R95", count: 4, exc: 1, fc: 0 }, { bucket: "R90", count: 0, exc: 0, fc: 0 }, { bucket: "R85", count: 0, exc: 0, fc: 0 },
          { bucket: "R80", count: 0, exc: 0, fc: 0 }, { bucket: "R73", count: 0, exc: 0, fc: 0 }, { bucket: "BELOW", count: 0, exc: 0, fc: 0 },
          { bucket: "UNPLAYED", count: 0, exc: 0, fc: 0 },
        ] }] }));
      }
      if (url.includes("/songs/chart-folders")) return Promise.resolve(json(folders));
      return Promise.resolve(json({}, 404));
    });
    renderView("stats");
    const card = await screen.findByRole("region", { name: "레벨 8.00 ~ 8.49" });
    expect(within(card).getByRole("button")).toHaveAttribute("data-stage", "SS"); // EXC 1 + 나머지 SS 3 -> 모두 SS 이상
    expect(card).toHaveTextContent("전부 SS 이상"); // 읽는 글자
    expect(within(card).getByText("SS↑")).toBeInTheDocument(); // 보이는 글자
  });

  it("탭을 누르면 바꿔 달라고 부모에게 알린다(탭을 바꾸면 하위 전환은 기본으로 돌아간다)", async () => {
    const onStateChange = renderView("rating", "level", vi.fn(), "analysis");
    fireEvent.click(screen.getByRole("tab", { name: "통계" }));
    expect(onStateChange).toHaveBeenCalledWith({ tab: "stats", axis: "level", view: null });
    fireEvent.click(screen.getByRole("tab", { name: "리스트" }));
    expect(onStateChange).toHaveBeenCalledWith({ tab: "list", axis: "level", view: null });
    fireEvent.click(screen.getByRole("tab", { name: "라이벌" }));
    expect(onStateChange).toHaveBeenCalledWith({ tab: "rival", axis: "level", view: null });
  });

  it("선택된 탭은 글자가 굵고 아래 밑줄이 두꺼워서 색만으로 구분하지 않는다", () => {
    renderView("stats");
    const selected = screen.getByRole("tab", { name: "통계" });
    const other = screen.getByRole("tab", { name: "레이팅" });
    expect(selected).toHaveAttribute("aria-selected", "true");
    expect(selected.className).toContain("font-bold");
    expect(selected.className).toContain("border-b-2");
    // 밑줄은 탭마다가 아니라 미끄러지는 막대 하나(D82, 모션 PR 2)다. 선택 탭은 자리(border-b-2)만 같고 색은 막대가 낸다
    const bar = screen.getByTestId("mypage-tab-indicator");
    expect(bar).toHaveClass("motion-indicator", "h-0.5");
    expect(bar.style.width).toBe("25%");
    expect(bar.style.transform).toBe("translateX(100%)");
    expect(other).toHaveAttribute("aria-selected", "false");
    expect(other.className).not.toContain("font-bold");
    expect(other.className).toContain("border-transparent");
    expect(screen.getByRole("tabpanel")).toHaveClass("motion-swap");
    // 누르는 영역 44px 이상, 네 개가 한 줄(줄바꿈·가로 스크롤 없음)
    expect(selected.className).toContain("min-h-11");
    expect(screen.getByRole("tablist", { name: "마이페이지 탭" }).className).not.toContain("overflow-x-auto");
    expect(selected.className).toContain("whitespace-nowrap");
  });

  it("레이팅 탭에는 `내 레이팅 · 분석` 하위 전환이 있고, 선택된 글자는 굵게 밑줄이 그어진다(알약이 아니다)", async () => {
    renderView("rating");
    const group = screen.getByRole("group", { name: "레이팅" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["내 레이팅", "분석"]);
    expect(group).toHaveTextContent("내 레이팅·분석");
    expect(buttons[0]).toHaveAttribute("aria-current", "true");
    expect(buttons[0].className).toContain("underline");
    expect(buttons[0].className).toContain("font-bold");
    expect(buttons[1]).not.toHaveAttribute("aria-current");
    expect(buttons[1].className).not.toContain("underline");
    expect(buttons[0].className).not.toContain("rounded"); // 칩(알약) 모양이 아니다
    expect(await screen.findByRole("region", { name: "내 레이팅" })).toBeInTheDocument();
  });

  it("하위 전환 줄은 글자 버튼의 안쪽 여백만큼 왼쪽으로 당겨서 첫 글자가 아래 줄과 같은 왼쪽 끝에 선다", () => {
    // 글자 버튼은 px-1.5(6px)를 두므로 줄에 같은 값의 음수 여백(-ml-1.5)이 없으면 첫 글자가 6px 들어가 보인다(360~412px 폰에서 보인 어긋남).
    renderView("rating");
    const group = screen.getByRole("group", { name: "레이팅" });
    const pad = /(?:^|\s)px-(\d+(?:\.\d+)?)(?:\s|$)/.exec(within(group).getAllByRole("button")[0].className)?.[1];
    const offset = /(?:^|\s)-ml-(\d+(?:\.\d+)?)(?:\s|$)/.exec(group.className)?.[1];
    expect(pad).toBeDefined();
    expect(offset).toBe(pad);
    // 줄 자체에는 왼쪽 안쪽 여백(pl-/px-)이나 양의 왼쪽 바깥 여백(ml-)이 더 붙지 않는다
    expect(group.className).not.toMatch(/(?:^|\s)(?:pl|px|ml)-\d/);
  });

  it("하위 전환 `분석`을 누르면 view=analysis로 바꿔 달라고 알리고, `내 레이팅`은 기본(view=null)으로 돌아간다", () => {
    const onStateChange = renderView("rating");
    fireEvent.click(screen.getByRole("button", { name: "분석" }));
    expect(onStateChange).toHaveBeenCalledWith({ tab: "rating", axis: "level", view: "analysis" });
  });

  it("view=analysis이면 분석(약점 분석)을 열고 `분석`이 선택 표시된다", async () => {
    fetchMock.mockImplementation((input) => {
      if (String(input).includes("/skills/me/weakness")) return Promise.resolve(json({ message: "no" }, 500));
      return Promise.resolve(json({}, 404));
    });
    const onStateChange = renderView("rating", "level", vi.fn(), "analysis");
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/skills/me/weakness"))).toBe(true));
    expect(screen.getByRole("tab", { name: "레이팅" })).toHaveAttribute("aria-selected", "true"); // 분석은 레이팅 탭 안
    expect(screen.getByRole("button", { name: "분석" })).toHaveAttribute("aria-current", "true");
    expect(screen.queryByRole("region", { name: "내 레이팅" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "내 레이팅" }));
    expect(onStateChange).toHaveBeenCalledWith({ tab: "rating", axis: "level", view: null });
  });

  it("리스트 탭은 `세트리스트 · 내 리스트` 하위 전환을 그리고, 기본은 세트리스트다", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 })));
    renderView("list");
    expect(screen.getByRole("tab", { name: "리스트" })).toHaveAttribute("aria-selected", "true");
    const group = screen.getByRole("group", { name: "리스트" });
    expect(within(group).getByRole("button", { name: "세트리스트" })).toHaveAttribute("aria-current", "true");
    expect(within(group).getByRole("button", { name: "내 리스트" })).not.toHaveAttribute("aria-current");
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/setlist"))).toBe(true));
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/me/lists"))).toBe(false);
  });

  it("「내 리스트」를 누르면 view=mine으로 바꿔 달라고 요청하고, 그 화면은 /me/lists를 부른다", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 0 })));
    const onStateChange = renderView("list");
    fireEvent.click(screen.getByRole("button", { name: "내 리스트" }));
    expect(onStateChange).toHaveBeenCalledWith({ tab: "list", axis: "level", view: "mine" });
  });

  it("view=mine이면 내 리스트 화면(빈 상태 안내 + 새 리스트 만들기)을 그린다", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 0 })));
    renderView("list", "level", vi.fn(), "mine");
    expect(await screen.findByText(/만든 리스트가 없습니다/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /새 리스트 만들기/ })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/setlist"))).toBe(false);
  });

  it("통계·라이벌 탭에도 하위 전환이 없다", async () => {
    renderView("stats");
    expect(screen.queryByRole("group", { name: "통계" })).toBeNull();
  });

  it("달성 현황을 못 받아도 통계 탭의 폴더 목록은 그대로 쓴다", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/skills/me/snapshots")) return Promise.resolve(json({ content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 }));
      if (url.includes("/stats/level-rate-folders")) return Promise.resolve(json(rateFolders));
      return Promise.resolve(json({ code: "ERR", message: "x" }, 500));
    });
    renderView("stats");
    expect(await screen.findByText("달성 현황을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.")).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "레벨 9.50 ~ 9.99" })).toBeInTheDocument();
  });

  describe("데스크톱(좌우 분할)", () => {
    beforeEach(() => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: true,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
    });

    it("레벨 기준은 처음부터 첫 폴더가 골라져 오른쪽에 달성률 구간이 나온다 (주소·초점은 그대로)", async () => {
      const onStateChange = renderView("stats");
      const list = await screen.findByRole("list", { name: "폴더 목록" });
      const item = within(list).getByRole("button", { name: /9\.50 ~ 9\.99/ });
      expect(onStateChange).not.toHaveBeenCalled();
      expect(document.body).toHaveFocus();
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes("play-level"))).toBe(false); // 레벨 폴더에는 평균 난이도가 없다

      expect(item).toHaveAttribute("aria-pressed", "true");
      const detail = screen.getByRole("region", { name: "9.50 ~ 9.99 상세" });
      const rows = within(within(detail).getByRole("list", { name: "9.50 ~ 9.99 달성률 구간" })).getAllByRole("listitem");
      expect(rows).toHaveLength(7);
      expect(rows[0]).toHaveTextContent("MAX 1");
      expect(within(rows[0]).getByRole("link")).toHaveAttribute("href", "/me/folder?axis=level&key=9.50&bucket=R95");
      // 모바일 카드는 함께 그리지 않는다
      expect(screen.queryByRole("region", { name: "레벨 9.50 ~ 9.99" })).toBeNull();
    });

    it("목록 줄과 오른쪽 상세에 같은 평균이 보이고 토글에 따라 함께 바뀐다", async () => {
      renderView("stats");
      const list = await screen.findByRole("list", { name: "폴더 목록" });
      const item = within(list).getByRole("button", { name: /9\.50 ~ 9\.99/ });
      fireEvent.click(item);
      const detail = screen.getByRole("region", { name: "9.50 ~ 9.99 상세" });
      expect(item).toHaveTextContent("평균 91.5%");
      expect(detail).toHaveTextContent("평균 91.50%");

      fireEvent.click(screen.getByRole("checkbox", { name: "미플레이도 0%로 계산" }));

      expect(item).toHaveTextContent("평균 54.9%");
      expect(detail).toHaveTextContent("평균 54.90%");
    });

    it("다른 폴더를 고르면 상세가 그 폴더로 바뀐다", async () => {
      fetchMock.mockImplementation((input) => {
        const url = String(input);
        if (url.includes("/stats/level-rate-folders")) return Promise.resolve(json({ folders: [rateFolders.folders[0], { ...rateFolders.folders[0], key: 8 }] }));
        if (url.includes("/songs/chart-folders")) return Promise.resolve(json(folders));
        return Promise.resolve(json({}, 404));
      });
      renderView("stats");
      const list = await screen.findByRole("list", { name: "폴더 목록" });
      fireEvent.click(within(list).getByRole("button", { name: /9\.50 ~ 9\.99/ }));
      fireEvent.click(within(list).getByRole("button", { name: /8\.00 ~ 8\.49/ }));
      expect(screen.getByRole("region", { name: "8.00 ~ 8.49 상세" })).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "9.50 ~ 9.99 상세" })).toBeNull();
    });

    describe("서열표 난이도 기준의 처음 폴더 (2026-12-25)", () => {
      /** 7.0 ~ 5.0 (0.1 단위, 5.7 제외) 20개. 한 페이지는 10개다 */
      const keys = Array.from({ length: 21 }, (_, i) => (70 - i) / 10).filter((k) => k !== 5.7);
      function givenTiers(playLevel: () => Promise<Response>, list: () => number[] = () => keys) {
        fetchMock.mockImplementation((input) => {
          const url = String(input);
          if (url.includes("/stats/tier-rate-folders")) return Promise.resolve(json({ folders: list().map((key) => ({ ...rateFolders.folders[0], key })) }));
          if (url.includes("/difficulty-tables/")) return Promise.resolve(json({}, 404));
          if (url.includes("/difficulty-tables")) {
            return Promise.resolve(json([{ id: 3, name: "SRN+ 서열표", instrumentPart: "GUITAR", noteOption: "SUPER_RANDOM_PLUS", status: "ACTIVE", revision: 1 }]));
          }
          if (url.includes("/skills/me/play-level")) return playLevel();
          if (url.includes("/songs/chart-folders")) return Promise.resolve(json(folders));
          return Promise.resolve(json({}, 404));
        });
      }
      const pressed = (list: HTMLElement) => within(list).getAllByRole("button").filter((b) => b.getAttribute("aria-pressed") === "true");

      it("내 평균 난이도 폴더를 고르고 그 폴더가 있는 페이지를 연다. 주소·초점은 바뀌지 않는다", async () => {
        givenTiers(() => Promise.resolve(json({ status: "READY", tier: 5.52 })));
        const onStateChange = renderView("stats", "tier");
        expect(await screen.findByRole("region", { name: /5\.5 상세$/ })).toBeInTheDocument();
        const list = screen.getByRole("list", { name: "폴더 목록" });
        expect(pressed(list)).toHaveLength(1);
        expect(pressed(list)[0]).toHaveTextContent("5.5");
        expect(screen.getByText("2 / 2")).toBeInTheDocument();
        expect(onStateChange).not.toHaveBeenCalled();
        expect(document.body).toHaveFocus();
      });

      it("평균 난이도의 폴더가 없으면 서열표 첫 화면처럼 가장 가까운(같은 거리면 낮은) 폴더를 고른다", async () => {
        givenTiers(() => Promise.resolve(json({ status: "READY", tier: 5.7 })));
        renderView("stats", "tier");
        expect(await screen.findByRole("region", { name: /5\.6 상세$/ })).toBeInTheDocument();
      });

      it.each([
        ["평균을 못 낸 유저", () => Promise.resolve(json({ status: "NEW_PLAYER", tier: null }))],
        ["평균을 못 받음", () => Promise.resolve(json({}, 500))],
      ] as const)("%s이면 첫 폴더를 고른다", async (_name, playLevel) => {
        givenTiers(playLevel);
        renderView("stats", "tier");
        expect(await screen.findByRole("region", { name: /7\.0 상세$/ })).toBeInTheDocument();
        expect(screen.getByText("1 / 2")).toBeInTheDocument();
      });

      it("평균을 기다리는 동안은 폴더를 고르지 않고 불러오는 중으로 둔다", async () => {
        givenTiers(() => new Promise(() => {}));
        renderView("stats", "tier");
        await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes("play-level"))).toBe(true));
        expect(screen.queryByRole("list", { name: "폴더 목록" })).toBeNull();
      });

      it("폴더를 고르면 주소에 남기도록 부모에게 알린다", async () => {
        givenTiers(() => Promise.resolve(json({ status: "READY", tier: 5.5 })));
        const onStateChange = renderView("stats", "tier");
        fireEvent.click(within(await screen.findByRole("list", { name: "폴더 목록" })).getByRole("button", { name: /^5\.2/ }));
        expect(onStateChange).toHaveBeenCalledExactlyOnceWith({ tab: "stats", axis: "tier", view: null, folder: 5.2 });
      });

      it("주소에 고른 폴더가 있으면(뒤로 가기·새로고침) 내 평균 대신 그 폴더와 그 페이지를 연다", async () => {
        givenTiers(() => Promise.resolve(json({ status: "READY", tier: 5.5 })));
        const onStateChange = renderView("stats", "tier", vi.fn(), null, 6.6);
        expect(await screen.findByRole("region", { name: /6\.6 상세$/ })).toBeInTheDocument();
        expect(pressed(screen.getByRole("list", { name: "폴더 목록" }))[0]).toHaveTextContent("6.6");
        expect(screen.getByText("1 / 2")).toBeInTheDocument();
        expect(onStateChange).not.toHaveBeenCalled();
      });

      it("주소의 폴더가 목록에 없으면 무시하고 내 평균 난이도 폴더를 고른다", async () => {
        givenTiers(() => Promise.resolve(json({ status: "READY", tier: 5.5 })));
        renderView("stats", "tier", vi.fn(), null, 9.9);
        expect(await screen.findByRole("region", { name: /5\.5 상세$/ })).toBeInTheDocument();
      });

      it("기준을 바꾸면 고른 폴더를 지우고, 같은 기준을 다시 누르면 그대로 둔다", async () => {
        givenTiers(() => Promise.resolve(json({ status: "READY", tier: 5.5 })));
        const onStateChange = renderView("stats", "tier", vi.fn(), null, 6.6);
        await screen.findByRole("list", { name: "폴더 목록" });
        fireEvent.click(screen.getByRole("tab", { name: "난이도" }));
        expect(onStateChange).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("tab", { name: "레벨" }));
        expect(onStateChange).toHaveBeenLastCalledWith({ tab: "stats", axis: "level", view: null, folder: undefined });
      });

      it("사용자가 고른 폴더는 페이지를 넘겨도 그대로다", async () => {
        givenTiers(() => Promise.resolve(json({ status: "READY", tier: 5.5 })));
        renderView("stats", "tier");
        const list = await screen.findByRole("list", { name: "폴더 목록" });
        fireEvent.click(within(list).getByRole("button", { name: /^5\.2/ }));
        fireEvent.click(screen.getByRole("button", { name: "이전" }));
        expect(pressed(list)).toHaveLength(0);
        expect(screen.getByRole("region", { name: /5\.2 상세$/ })).toBeInTheDocument();
      });
    });
  });

  it.each([undefined, 9.5])("모바일은 처음부터 펼치지 않고 평균 난이도도 묻지 않는다 (주소의 폴더: %s)", async (folder) => {
    renderView("stats", "level", vi.fn(), null, folder);
    const row = within(await screen.findByRole("region", { name: "레벨 9.50 ~ 9.99" })).getByRole("button");
    expect(row).toHaveAttribute("aria-expanded", "false");
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("play-level"))).toBe(false);
  });
});
