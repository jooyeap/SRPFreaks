import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SkillSnapshotPanel } from "@/components/rating/SkillSnapshotPanel";
import type { SkillSnapshotResponse, SkillSnapshotStatusResponse, SnapshotCompareChange, SnapshotCompareResponse } from "@/lib/api-types";

function row(id: number, date: string, total: number, change: number | null): SkillSnapshotResponse {
  return { id, date, totalScore: total, singleScore: total / 2, otherScore: total / 2, change };
}

function change(id: number, title: string, before: number | null, after: number | null): SnapshotCompareChange {
  return {
    songDifficultyId: id, songId: id * 10, title, part: "GUITAR", difficulty: "MASTER", group: "SINGLE",
    rateBefore: before === null ? null : 90, rateAfter: after === null ? null : 95, scoreBefore: before, scoreAfter: after,
  };
}
const emptyCompare: SnapshotCompareResponse = {
  available: true, reason: null, fromDate: "2026-10-01", toDate: "2026-10-09", fromTotal: 120, toTotal: 130, totalChange: 10,
  entered: [], improved: [], declined: [], left: [],
};

describe("SkillSnapshotPanel", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let status: SkillSnapshotStatusResponse;
  let rows: SkillSnapshotResponse[];
  let current: number;
  let postResponse: () => Response;
  let compare: SnapshotCompareResponse;
  let compareStatus: number;

  const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code, headers: { "Content-Type": "application/json" } });

  function renderPanel() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <SkillSnapshotPanel userId={1} current={current} />
      </QueryClientProvider>,
    );
  }
  const button = () => screen.getByRole("button", { name: /저장하기|저장 중입니다/ });

  beforeEach(() => {
    status = { available: true, reason: null, replacesToday: false };
    rows = [row(2, "2026-10-09", 130, 10), row(1, "2026-10-01", 120, null)];
    current = 151.7;
    postResponse = () => json(row(3, "2026-10-10", 140, 10), 201);
    compare = emptyCompare;
    compareStatus = 200;
    // 날짜만 고정한다(타이머는 진짜). 올해 날짜는 짧게 적으므로 해가 바뀌어도 테스트가 같아야 한다
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-10T03:00:00Z") });
    fetchMock.mockReset();
    fetchMock.mockImplementation((input, init) => {
      const url = String(input);
      if (init?.method === "POST") return Promise.resolve(postResponse());
      if (url.includes("/compare")) {
        return Promise.resolve(compareStatus === 200 ? json(compare) : json({ code: "ERROR", message: "비교하지 못했습니다.", timestamp: "t" }, compareStatus));
      }
      if (url.includes("/snapshots/status")) return Promise.resolve(json(status));
      const params = new URL(url, "http://x").searchParams;
      const page = Number(params.get("page"));
      const size = Number(params.get("size"));
      return Promise.resolve(json({ content: rows.slice(page * size, (page + 1) * size), page, size, totalElements: rows.length, totalPages: Math.ceil(rows.length / size) }));
    });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const list = () => screen.findByRole("list", { name: "레이팅 저장 내역" });
  /** n개의 저장. 최근 것부터 하루 간격, 1점씩 내려간다 */
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => row(1000 - i, new Date(Date.UTC(2026, 9, 9) - i * 864e5).toISOString().slice(0, 10), 5000 - i, i === n - 1 ? null : 1));

  it("저장 카드: 마지막 저장 날짜와 그 뒤의 변화를 보이고, 긴 설명은 처음 저장하는 사람에게만 보인다", async () => {
    renderPanel();
    await list();
    const card = screen.getByRole("region", { name: "레이팅 저장" });
    expect(card).toHaveTextContent("마지막 저장(10-092026-10-09) 이후"); // 보이는 날짜 + 읽는 전체 날짜
    expect(within(card).getByText("10-09")).toHaveAttribute("aria-hidden", "true");
    expect(within(card).getByText("2026-10-09")).toHaveClass("sr-only");
    expect(within(card).getByText("▲ +21.70")).toBeInTheDocument();
    expect(within(card).queryByText(/레이팅을 저장해 두면/)).toBeNull();
  });

  it("순서는 저장 카드 → 그래프 → 목록이다", async () => {
    renderPanel();
    const rowsList = await list();
    const card = screen.getByRole("region", { name: "레이팅 저장" });
    const trend = screen.getByRole("region", { name: "레이팅 추이" });
    expect(card.compareDocumentPosition(trend) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(trend.compareDocumentPosition(rowsList) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("줄은 44px이고 전체가 버튼이다. 증감을 글자로 보이고(오름 ▲ +), 첫 저장은 `첫 저장`이라 누를 수 없다", async () => {
    renderPanel();
    const items = within(await list()).getAllByRole("listitem");
    const button = within(items[0]).getByRole("button");
    expect(button).toHaveClass("min-h-11", "w-full");
    expect(button).toHaveAccessibleName("2026-10-09 130.00 ▲ +10.00 이전 저장과 비교");
    expect(items[1]).toHaveTextContent("첫 저장");
    expect(within(items[1]).queryByRole("button")).toBeNull();
  });

  it("지난해 저장은 연도까지 적는다", async () => {
    rows = [row(2, "2026-01-02", 130, 10), row(1, "2025-12-30", 120, null)];
    renderPanel();
    const items = within(await list()).getAllByRole("listitem");
    expect(within(items[0]).getByText("01-02")).toBeInTheDocument();
    expect(within(items[1]).getAllByText("2025-12-30")).toHaveLength(2); // 보이는 글자와 읽는 글자
  });

  it("처음에는 최근 5개만 보이고, `더 보기`를 누르면 나머지가 나오며 초점이 새로 나온 첫 줄로 간다", async () => {
    rows = many(12);
    renderPanel();
    expect(within(await list()).getAllByRole("listitem")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "이전 저장 7개 더 보기" }));
    const items = within(await list()).getAllByRole("listitem");
    expect(items).toHaveLength(12);
    expect(within(items[5]).getByRole("button")).toHaveFocus();
    expect(screen.queryByRole("button", { name: /더 보기/ })).toBeNull();
  });

  it("50개를 넘으면 그래프는 최근 50개까지 그리고, 목록은 다음 묶음을 더 받는다", async () => {
    rows = many(70);
    renderPanel();
    await list();
    expect(screen.getByText("최근 저장 50번")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-plot-point]")).toHaveLength(51); // 저장 50 + 지금
    fireEvent.click(screen.getByRole("button", { name: "이전 저장 65개 더 보기" }));
    fireEvent.click(screen.getByRole("button", { name: "이전 저장 20개 더 보기" }));
    await waitFor(async () => expect(within(await list()).getAllByRole("listitem")).toHaveLength(70));
    expect(document.querySelectorAll("[data-plot-point]")).toHaveLength(51);
    expect(screen.queryByRole("button", { name: /더 보기/ })).toBeNull();
  });

  it("총점 글자는 그 점수의 플레이어 티어 색을 갖고, 숫자는 그대로 보인다", async () => {
    rows = [row(3, "2026-10-19", 8135.47, 108.97), row(2, "2026-10-13", 7472.03, 3626.61), row(1, "2026-10-10", 3845.42, null)];
    renderPanel();
    const list = await screen.findByRole("list", { name: "레이팅 저장 내역" });
    expect(within(list).getByText("8135.47")).toHaveAttribute("data-tier", "GOLD");
    expect(within(list).getByText("7472.03")).toHaveAttribute("data-tier", "BRONZE");
    expect(within(list).getByText("3845.42")).toHaveAttribute("data-tier", "GREEN_GRADIENT");
  });

  it("내려간 저장은 ▼ −로 보인다", async () => {
    rows = [row(2, "2026-10-09", 110, -10), row(1, "2026-10-01", 120, null)];
    renderPanel();
    expect(await screen.findByText("▼ −10.00")).toBeInTheDocument();
  });

  it("저장할 수 있으면 버튼이 켜져 있고, 누르면 POST 한 뒤 목록을 다시 읽는다", async () => {
    renderPanel();
    await screen.findByRole("list", { name: "레이팅 저장 내역" });
    await waitFor(() => expect(button()).toBeEnabled());
    const before = fetchMock.mock.calls.length;
    fireEvent.click(button());
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => c[1]?.method === "POST")).toBe(true));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before + 1)); // 목록·상태를 다시 읽는다
  });

  it.each([
    ["NO_CHANGE", "마지막 저장과 점수가 같아 저장할 수 없습니다."],
    ["NO_RECORDS", "레이팅에 들어간 기록이 없어 저장할 수 없습니다."],
  ] as const)("%s이면 버튼이 꺼지고 이유를 글자로 적는다", async (reason, text) => {
    status = { available: false, reason, replacesToday: false };
    renderPanel();
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(button()).toBeDisabled();
  });

  it("서버가 거절하면(409) 서버 문구를 알려 준다", async () => {
    postResponse = () => json({ code: "CONFLICT", message: "방금 기록했습니다. 잠시 후 다시 시도해 주세요.", timestamp: "t" }, 409);
    renderPanel();
    await waitFor(() => expect(button()).toBeEnabled());
    fireEvent.click(button());
    expect(await screen.findByRole("alert")).toHaveTextContent("방금 기록했습니다. 잠시 후 다시 시도해 주세요.");
  });

  it("오늘 저장이 이미 있으면 버튼이 `오늘 저장 갱신`이고, 누르면 같은 요청으로 오늘 저장을 덮어쓴다", async () => {
    status = { available: true, reason: null, replacesToday: true };
    renderPanel();
    const update = await screen.findByRole("button", { name: "오늘 저장 갱신" });
    await waitFor(() => expect(update).toBeEnabled());
    fireEvent.click(update);
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => c[1]?.method === "POST")).toBe(true));
  });

  it("저장이 하나도 없으면 안내와 긴 설명만 보이고 그래프와 목록은 없다", async () => {
    rows = [];
    renderPanel();
    expect(await screen.findByText("아직 저장한 레이팅이 없습니다.")).toBeInTheDocument();
    expect(screen.getByText("레이팅을 저장해 두면 날짜별로 얼마나 올랐는지 비교할 수 있습니다. 저장은 하루에 한 번, 점수가 달라졌을 때만 가능합니다.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "레이팅 추이" })).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("저장이 1개면 그래프 대신 짧은 안내를 보인다", async () => {
    rows = [row(1, "2026-10-09", 130, null)];
    renderPanel();
    await list();
    expect(screen.getByText("레이팅을 두 번 이상 저장하면 추이 그래프가 표시됩니다.")).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("그래프 마지막은 속이 빈 점으로 지금 레이팅을 적고, 읽는 글이 있다", async () => {
    renderPanel();
    await list();
    const now = document.querySelector("[data-plot-point='now']");
    expect(now).toHaveClass("bg-card", "border-check-line");
    expect(document.querySelector("[data-plot-value='now']")).toHaveTextContent("151.70");
    expect(screen.getByRole("img")).toHaveAccessibleName(/2026-10-01 120\.00부터 지금 151\.70까지, 저장 2번\. 가장 낮은 값 120\.00, 가장 높은 값 151\.70\./);
  });

  describe("이전 기록과 비교", () => {
    const compareButton = (date: string) => screen.getByRole("button", { name: new RegExp(`^${date} .*이전 저장과 비교`) });

    it("가장 오래된 기록에는 비교 버튼이 없고, 이전 기록이 있는 줄에만 있다", async () => {
      renderPanel();
      await screen.findByRole("list", { name: "레이팅 저장 내역" });
      expect(compareButton("2026-10-09")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^2026-10-01/ })).not.toBeInTheDocument();
    });

    it("누르기 전에는 비교를 불러오지 않고, 누르면 기록 갱신에 새로 들어온 곡 NEW와 오른 곡을 묶어 보여 준다", async () => {
      compare = {
        ...emptyCompare,
        entered: [change(1, "Alpha", null, 35.5)],
        improved: [change(2, "Beta", 30, 35.5)],
        declined: [change(3, "Gamma", 40, 38)],
        left: [change(4, "Delta", 20, null)],
      };
      renderPanel();
      await screen.findByRole("list", { name: "레이팅 저장 내역" });
      expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/compare"))).toBe(false);

      fireEvent.click(compareButton("2026-10-09"));
      const updated = await screen.findByRole("region", { name: "기록 갱신" });
      expect(within(updated).getByText("NEW")).toBeInTheDocument();
      expect(within(updated).getByText("Alpha")).toBeInTheDocument();
      // 새로 들어온 곡(Alpha)과 오른 곡(Beta)이 한 묶음에 있고 NEW는 새로 들어온 곡에만 붙는다
      const rows = within(updated).getAllByRole("listitem");
      expect(rows).toHaveLength(2);
      expect(within(updated).getAllByText("NEW")).toHaveLength(1);
      // 점수는 티어 색을 위해 각각 span이라 줄 전체 글자로 확인한다
      expect(rows[1]).toHaveTextContent(/30\.00 → 35\.50 \(\+5\.50\)/);
      expect(within(screen.getByRole("region", { name: "점수가 내려간 곡" })).getByRole("listitem")).toHaveTextContent(/\(-2\.00\)/);
      expect(within(screen.getByRole("region", { name: "후보곡" })).getByRole("listitem")).toHaveTextContent(/목록 밖/);
    });

    it("이전·이후 점수는 각각 자기 점수의 티어 색을 갖고, 숫자 글자도 그대로 보인다", async () => {
      // 곡 점수 기준(티어 최소 점수 ÷ 40): White Gradient 12.5~25, Orange 25~37.5
      compare = { ...emptyCompare, improved: [change(2, "Beta", 20, 30)], left: [change(4, "Delta", 30, null)] };
      renderPanel();
      await screen.findByRole("list", { name: "레이팅 저장 내역" });
      fireEvent.click(compareButton("2026-10-09"));

      const row = within(await screen.findByRole("region", { name: "기록 갱신" })).getByRole("listitem");
      const before = within(row).getByText("20.00");
      const after = within(row).getByText("30.00");
      expect(before).toHaveAttribute("data-tier", "WHITE_GRADIENT"); // 12.5 이상 25 미만
      expect(after).toHaveAttribute("data-tier", "ORANGE"); // 25 이상 37.5 미만
      expect(before).toHaveClass("tier-score");
      const left = within(screen.getByRole("region", { name: "후보곡" })).getByText("30.00");
      expect(left).toHaveAttribute("data-tier", "ORANGE");
    });

    it("다시 누르면 닫힌다", async () => {
      renderPanel();
      await screen.findByRole("list", { name: "레이팅 저장 내역" });
      fireEvent.click(compareButton("2026-10-09"));
      expect(await screen.findByText("곡 목록에는 달라진 점이 없습니다.")).toBeInTheDocument();
      fireEvent.click(compareButton("2026-10-09"));
      await waitFor(() => expect(screen.queryByText("곡 목록에는 달라진 점이 없습니다.")).not.toBeInTheDocument());
    });

    it("곡별 상세가 없던 옛 기록이면 이유를 글자로 알려 준다", async () => {
      compare = { ...emptyCompare, available: false, reason: "NO_DETAIL" };
      renderPanel();
      await screen.findByRole("list", { name: "레이팅 저장 내역" });
      fireEvent.click(compareButton("2026-10-09"));
      expect(await screen.findByText(/곡별 상세를 남기기 전의 기록/)).toBeInTheDocument();
    });

    it("서버 오류면 문구를 보여 준다", async () => {
      compareStatus = 500;
      renderPanel();
      await screen.findByRole("list", { name: "레이팅 저장 내역" });
      fireEvent.click(compareButton("2026-10-09"));
      expect(await screen.findByRole("alert")).toHaveTextContent("비교하지 못했습니다.");
    });
  });
});
