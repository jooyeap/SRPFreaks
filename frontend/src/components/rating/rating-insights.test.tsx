import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RatingInsights } from "@/components/rating/RatingInsights";
import { ToastProvider } from "@/components/Toast";
import type { SkillSnapshotStatusResponse, SnapshotCompareResponse } from "@/lib/api-types";

const compareOk: SnapshotCompareResponse = {
  available: true, reason: null, fromDate: "2026-10-10", toDate: null, fromTotal: 1366.08, toTotal: 1400, totalChange: 33.92,
  entered: [{ songDifficultyId: 9, songId: 9, title: "신곡", part: "GUITAR", difficulty: "MASTER", group: "SINGLE", rateBefore: null, rateAfter: 95, scoreBefore: null, scoreAfter: 280 }],
  improved: [], declined: [], left: [],
};

describe("RatingInsights", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let status: SkillSnapshotStatusResponse;
  let compare: SnapshotCompareResponse;
  const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code, headers: { "Content-Type": "application/json" } });

  function renderInsights() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <RatingInsights userId={1} />
        </ToastProvider>
      </QueryClientProvider>,
    );
  }

  beforeEach(() => {
    status = { available: true, reason: null, replacesToday: false };
    compare = compareOk;
    fetchMock.mockReset();
    fetchMock.mockImplementation((input, init) => {
      const url = String(input);
      if (init?.method === "POST") return Promise.resolve(json({ id: 3, date: "2026-10-16", totalScore: 1400, singleScore: 700, otherScore: 700, change: 33.92 }, 201));
      if (url.includes("/snapshots/status")) return Promise.resolve(json(status));
      if (url.includes("/compare-current")) return Promise.resolve(json(compare));
      return Promise.resolve(json({}, 404));
    });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const HINT = "저장해 두면 나중에 얼마나 올랐는지 비교할 수 있습니다.";
  const posted = () => fetchMock.mock.calls.filter((c) => c[1]?.method === "POST");

  it("저장할 수 있으면 `마지막 저장(날짜) 이후 ▲ 변화량`과 `저장` 버튼만 있고, 누르면 저장한다", async () => {
    renderInsights();
    const line = await screen.findByRole("region", { name: "레이팅 현황" });
    await waitFor(() => expect(line).toHaveTextContent(/^마지막 저장\(2026-10-10\) 이후 ▲ \+33\.92저장$/));
    fireEvent.click(within(line).getByRole("button", { name: "저장" }));
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(await screen.findByText("레이팅을 저장했습니다.")).toBeInTheDocument();
  });

  it("카드 모양·설명 문장·새 곡 수·펼치는 비교는 없다", async () => {
    renderInsights();
    const change = await screen.findByText("▲ +33.92");
    const line = screen.getByRole("region", { name: "레이팅 현황" });
    expect(line).not.toHaveClass("border");
    expect(line).not.toHaveClass("bg-card");
    expect(line).toContainElement(change);
    expect(screen.queryByText(HINT)).toBeNull();
    expect(line).not.toHaveTextContent(/새 곡|신곡|[▾▴]/);
    expect(within(line).getAllByRole("button").map((b) => b.textContent)).toEqual(["저장"]);
    expect(line.querySelector("[aria-expanded]")).toBeNull();
  });

  it("날짜와 기호+숫자는 줄 끝에서 쪼개지지 않고, 두 덩어리 사이에서만 줄이 바뀐다", async () => {
    renderInsights();
    const change = await screen.findByText("▲ +33.92");
    expect(change.parentElement).toHaveClass("flex", "flex-wrap", "whitespace-nowrap");
  });

  it("오른 변화량만 초록 글자이고 내려간 변화량은 기본 글자색이다", async () => {
    const { unmount } = renderInsights();
    expect(await screen.findByText("▲ +33.92")).toHaveClass("text-done-text");
    unmount();
    compare = { ...compareOk, totalChange: -5.5 };
    renderInsights();
    const down = await screen.findByText(/^▼/);
    expect(down).toHaveClass("text-fg");
    expect(down).not.toHaveClass("text-done-text");
  });

  it("저장 버튼은 밑줄 글자이고 누르는 칸은 44px 이상이다", async () => {
    renderInsights();
    expect(await screen.findByRole("button", { name: "저장" })).toHaveClass("underline", "min-h-11", "min-w-11");
  });

  it("저장하는 동안 버튼이 막히고 `저장 중입니다.`로 바뀐다", async () => {
    const base = fetchMock.getMockImplementation();
    fetchMock.mockImplementation((input, init) =>
      init?.method === "POST" ? new Promise<Response>(() => {}) : base!(input, init),
    );
    renderInsights();
    fireEvent.click(await screen.findByRole("button", { name: "저장" }));
    expect(await screen.findByRole("button", { name: "저장 중입니다." })).toBeDisabled();
  });

  it("저장에 실패하면 서버 안내를 보이고 다시 누를 수 있다", async () => {
    const base = fetchMock.getMockImplementation();
    fetchMock.mockImplementation((input, init) =>
      init?.method === "POST" ? Promise.resolve(json({ code: "ERR", message: "잠시 후 다시 시도해 주세요." }, 500)) : base!(input, init),
    );
    renderInsights();
    fireEvent.click(await screen.findByRole("button", { name: "저장" }));
    expect(await screen.findByRole("alert")).not.toBeEmptyDOMElement();
    expect(screen.getByRole("button", { name: "저장" })).toBeEnabled();
  });

  it("점수가 같아 저장할 수 없으면 버튼 없이 줄만 보인다", async () => {
    status = { available: false, reason: "NO_CHANGE", replacesToday: false };
    renderInsights();
    await screen.findByText("▲ +33.92");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("오늘 이미 저장했으면 갱신할 수 있어도 버튼을 다시 띄우지 않는다", async () => {
    status = { available: true, reason: null, replacesToday: true };
    renderInsights();
    await screen.findByText("▲ +33.92");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("저장한 적이 없으면 숫자 없이 안내와 저장 버튼만 보인다", async () => {
    compare = { ...compareOk, available: false, reason: "NO_SNAPSHOT", totalChange: null as unknown as number };
    renderInsights();
    expect(await screen.findByText("아직 저장한 레이팅이 없습니다.")).toHaveClass("break-keep");
    expect(screen.getByRole("button", { name: "저장" })).toBeInTheDocument();
    expect(screen.queryByText(/[▲▼±]/)).toBeNull();
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it("점수도 목록도 그대로면 `변화가 없습니다` 한 줄만 보인다", async () => {
    status = { available: false, reason: "NO_CHANGE", replacesToday: false };
    compare = { ...compareOk, toTotal: 1366.08, totalChange: 0, entered: [] };
    renderInsights();
    expect(await screen.findByText("마지막 저장 2026-10-10 이후 레이팅 변화가 없습니다.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
