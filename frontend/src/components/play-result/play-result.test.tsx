import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlayResultHost } from "@/components/play-result/PlayResultHost";
import { PlayResultLog } from "@/components/play-result/PlayResultLog";
import { PlayResultSheet } from "@/components/play-result/PlayResultSheet";
import { PlayResultStart } from "@/components/play-result/PlayResultStart";
import type { PlayerTierResponse, SkillEntryResponse, SkillResponse } from "@/lib/api-types";
import { buildStartSnapshot, type PlayRow, type PlaySettlement } from "@/lib/play-result";
import { appendLog, readLog, readStart, writeStart } from "@/lib/play-result-store";

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { id: 1 } }), useOptionalUser: () => null }));

const GOLD: PlayerTierResponse = { key: "GOLD", displayName: "Gold", minScore: 9000, nextDisplayName: "Rainbow", nextMinScore: 10000 };
const SILVER: PlayerTierResponse = { key: "SILVER", displayName: "Silver", minScore: 8000, nextDisplayName: "Gold", nextMinScore: 9000 };

function entry(id: number, score: number, tier: number, pattern: string): SkillEntryResponse {
  return {
    rank: 1, songDifficultyId: id, songId: id * 10, title: `곡${id}`, part: "BASS", difficulty: "MASTER", level: 9.4, tier, pattern,
    achievementRate: 90, fullCombo: false, stage: "S+", ratingConstant: 13.5, value: score / 20, score,
  };
}
const skillAt = (total: number, tier: PlayerTierResponse, single: SkillEntryResponse[]): SkillResponse => ({
  noteOption: "SUPER_RANDOM_PLUS", totalScore: total, singleScore: total, otherScore: 0, tier, singleLimit: 15, otherLimit: 25, single, other: [],
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const pageOf = <T,>(content: T[]) => ({ content, page: 0, size: 50, totalElements: content.length, totalPages: 1 });

function rec(id: number, chartId: number, rate: number, title: string) {
  return {
    id, songDifficultyId: chartId, songId: chartId * 10, title, part: "BASS", difficulty: "MASTER", level: 9.4, noteOption: "SUPER_RANDOM_PLUS",
    achievementRate: rate, fullCombo: false, stage: "SS", playedAt: null, platform: null, memo: null,
    createdAt: "2026-12-22T01:00:00Z", updatedAt: "2026-12-22T01:00:00Z",
  };
}

function renderWith(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

const fetchMock = vi.fn<typeof fetch>();
const methods = () => fetchMock.mock.calls.map((c) => c[1]?.method ?? "GET");

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("PlayResultStart (홈의 플레이 시작 줄)", () => {
  function routes() {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/skills/me")) return Promise.resolve(json(skillAt(9864.14, GOLD, [entry(2, 40, 5.7, "단일")])));
      if (url.includes("sort=entered")) return Promise.resolve(json(pageOf([rec(99, 2, 84.2, "곡2")])));
      return Promise.resolve(json(pageOf([rec(99, 2, 84.2, "곡2")])));
    });
  }

  it("설명을 읽기 프로그램에 전하고, 누르면 스냅샷을 이 기기에 저장하며 서버에는 읽기 요청만 보낸다", async () => {
    routes();
    renderWith(<PlayResultStart userId={1} />);
    expect(screen.getByRole("button", { name: "플레이 시작" })).toHaveAccessibleDescription("지금부터 갱신한 기록을 모아 결산합니다.");
    fireEvent.click(screen.getByRole("button", { name: /플레이 시작/ }));
    await waitFor(() => expect(readStart(1)).not.toBeNull());
    const saved = readStart(1)!;
    expect(saved.totalScore).toBe(9864.14);
    expect(saved.charts["2"]).toEqual({ rate: 84.2, fullCombo: false });
    expect(saved.scores).toEqual({ "2": 40 });
    expect(methods().every((m) => m === "GET")).toBe(true); // 서버로 보내는 것이 없다
  });

  it("스냅샷을 읽다 실패하면 시작하지 않고 안내한다", async () => {
    fetchMock.mockResolvedValue(json({ code: "INTERNAL_ERROR", message: "x" }, 500));
    renderWith(<PlayResultStart userId={1} />);
    fireEvent.click(screen.getByRole("button", { name: /플레이 시작/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("플레이를 시작하지 못했습니다.");
    expect(readStart(1)).toBeNull();
  });

  it("이미 진행 중이면 이 줄을 그리지 않는다", () => {
    writeStart(buildStartSnapshot({ userId: 1, startedAt: Date.now(), skill: skillAt(100, GOLD, []), charts: {}, cursor: null }));
    renderWith(<PlayResultStart userId={1} />);
    expect(screen.queryByText("플레이 시작")).not.toBeInTheDocument();
  });
});

describe("PlayResultHost (상단 바 · 결산하기 · 플레이 취소)", () => {
  /** 시작: 9864.14(Gold). 끝: 9876.54, 채보 1은 87.50→95.10(상위 진입), 채보 2는 84.20→93.12, 채보 3은 변화 없음. */
  function startPlay(startedAt = Date.now() - 52 * 60_000 - 10_000) {
    writeStart(
      buildStartSnapshot({
        userId: 1,
        startedAt,
        skill: skillAt(9864.14, GOLD, [entry(2, 40, 5.7, "단일"), entry(3, 50, 5.6, "이중")]),
        charts: { "1": { rate: 87.5, fullCombo: false }, "2": { rate: 84.2, fullCombo: false }, "3": { rate: 95.8, fullCombo: false } },
        cursor: null,
      }),
    );
  }
  function routesWithUpdates() {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/skills/me")) return Promise.resolve(json(skillAt(9876.54, GOLD, [entry(1, 7.02, 5.7, "단일"), entry(2, 45.38, 5.7, "단일"), entry(3, 50, 5.6, "이중")])));
      if (url.includes("/records")) return Promise.resolve(json(pageOf([rec(12, 1, 95.1, "곡1"), rec(11, 2, 93.12, "곡2"), rec(10, 3, 95.8, "곡3")])));
      return Promise.resolve(json({}, 404));
    });
  }

  /** 상단 바의 `결산하기` → 확인 창의 `결산하기` */
  async function finishPlay() {
    fireEvent.click(screen.getByRole("button", { name: "결산하기" }));
    const confirm = await screen.findByRole("dialog", { name: "플레이를 끝내고 결산할까요?" });
    fireEvent.click(within(confirm).getByRole("button", { name: "결산하기" }));
  }

  it("플레이 중이 아니면 아무것도 그리지 않는다", () => {
    renderWith(<PlayResultHost />);
    expect(screen.queryByRole("region", { name: "플레이 중" })).not.toBeInTheDocument();
  });

  it("상단 바: 플레이 중 · 경과시간 · 갱신 곡 수 · ▲ 합계 변화 · 결산하기, 높이 40px", async () => {
    startPlay();
    routesWithUpdates();
    renderWith(<PlayResultHost />);
    const bar = await screen.findByRole("region", { name: "플레이 중" });
    expect(within(bar).getByText("플레이 중")).toBeInTheDocument();
    await waitFor(() => expect(bar.textContent).toContain("▲ +12.40"));
    expect(bar.textContent).toMatch(/0:52:\d\d · 2곡/); // 변화 없음(채보 3)은 곡 수에 세지 않는다
    expect(within(bar).getByRole("button", { name: "결산하기" })).toBeInTheDocument();
    expect(bar.querySelector(".h-10")).not.toBeNull();
  });

  it("결산하기: 시트에 합계 변화·곡별 변화가 보이고, 결산이 기기에 저장되며, 플레이는 끝난다(%p 없음)", async () => {
    startPlay();
    routesWithUpdates();
    renderWith(<PlayResultHost />);
    await screen.findByRole("region", { name: "플레이 중" });
    await finishPlay();

    const sheet = await screen.findByRole("dialog", { name: "플레이 결산" });
    expect(within(sheet).getByText("오늘의 플레이 결산")).toBeInTheDocument();
    expect(within(sheet).getByTestId("play-delta")).toHaveTextContent("▲ +12.40");
    expect(within(sheet).getByTestId("play-totals")).toHaveTextContent("9,864.14 → 9,876.54");
    expect(sheet.textContent).toContain("Rainbow까지");
    expect(sheet.textContent).toContain("123.46");
    expect(sheet.textContent).toContain("상위 목록에 새로 들어온 곡 1");
    expect(sheet.textContent).toContain("▲ +7.60%");
    expect(sheet.textContent).toContain("▲ +8.92%");
    expect(sheet.textContent).toContain("변화 없음");
    expect(sheet.textContent).toContain("상위 진입");
    expect(sheet.textContent).toContain("갱신된 기록 기준 · 이 기기에 저장됨");
    expect(sheet.textContent).not.toContain("%p");
    // 이미지 저장 버튼은 공유 시트(D130) 안에만 있고, 결산 시트에는 `공유하기`만 있다
    expect(within(sheet).getByRole("button", { name: "공유하기" })).toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: /이미지 저장/ })).not.toBeInTheDocument();

    // 기기에 결산 한 건이 저장되고 시작 스냅샷은 지워진다. 상단 바도 사라진다
    expect(readStart(1)).toBeNull();
    expect(readLog(1)).toHaveLength(1);
    expect(readLog(1)[0].delta).toBe(12.4);
    expect(screen.queryByRole("region", { name: "플레이 중" })).not.toBeInTheDocument();
    expect(methods().every((m) => m === "GET")).toBe(true);

    fireEvent.click(within(sheet).getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog", { name: "플레이 결산" })).not.toBeInTheDocument();
  });

  it("결산하기를 눌러도 확인하기 전에는 끝나지 않고, 취소하면 플레이가 이어진다", async () => {
    startPlay();
    routesWithUpdates();
    renderWith(<PlayResultHost />);
    await screen.findByRole("region", { name: "플레이 중" });
    fireEvent.click(screen.getByRole("button", { name: "결산하기" }));

    const confirm = await screen.findByRole("dialog", { name: "플레이를 끝내고 결산할까요?" });
    expect(confirm).toHaveTextContent("끝낸 플레이는 이어서 할 수 없습니다.");
    expect(within(confirm).getByRole("button", { name: "취소" })).toHaveFocus(); // Enter로 바로 끝나지 않게
    expect(readStart(1)).not.toBeNull();

    fireEvent.click(within(confirm).getByRole("button", { name: "취소" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("region", { name: "플레이 중" })).toBeInTheDocument();
    expect(readStart(1)).not.toBeNull();
    expect(readLog(1)).toHaveLength(0);
  });

  it("갱신된 기록이 없으면 안내와 닫기만 보이고 기록 목록에는 저장하지 않는다", async () => {
    startPlay();
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/skills/me")) return Promise.resolve(json(skillAt(9864.14, GOLD, [entry(2, 40, 5.7, "단일"), entry(3, 50, 5.6, "이중")])));
      return Promise.resolve(json(pageOf([])));
    });
    renderWith(<PlayResultHost />);
    await screen.findByRole("region", { name: "플레이 중" });
    await finishPlay();
    const sheet = await screen.findByRole("dialog", { name: "플레이 결산" });
    expect(within(sheet).getByText("갱신된 기록이 없습니다.")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "닫기" })).toBeInTheDocument();
    expect(readLog(1)).toHaveLength(0);
    expect(readStart(1)).toBeNull();
  });

  it("결산을 읽다 실패하면 플레이는 그대로 이어지고 안내가 보인다", async () => {
    startPlay();
    routesWithUpdates();
    renderWith(<PlayResultHost />);
    await screen.findByRole("region", { name: "플레이 중" });
    fetchMock.mockImplementation(() => Promise.resolve(json({ code: "INTERNAL_ERROR", message: "x" }, 500)));
    await finishPlay();
    expect(await screen.findByRole("alert")).toHaveTextContent("결산을 불러오지 못했습니다.");
    expect(readStart(1)).not.toBeNull();
  });

  it("플레이 취소: 확인 뒤 시작 스냅샷만 지우고 결산 기록은 그대로다", async () => {
    startPlay();
    routesWithUpdates();
    appendLog(1, { version: 1, startedAt: 5, endedAt: 6, startTotal: 1, endTotal: 2, delta: 1, startTier: GOLD, endTier: GOLD, improvedCount: 1, enteredCount: 0, rows: [] });
    renderWith(<PlayResultHost />);
    await screen.findByRole("region", { name: "플레이 중" });
    fireEvent.click(screen.getByRole("button", { name: "플레이 취소" }));
    // 확인 창이 먼저 뜬다: 아직 지워지지 않았다
    const confirm = await screen.findByRole("dialog");
    expect(readStart(1)).not.toBeNull();
    fireEvent.click(within(confirm).getByRole("button", { name: "플레이 취소" }));
    await waitFor(() => expect(readStart(1)).toBeNull());
    expect(readLog(1)).toHaveLength(1);
  });
});

function row(over: Partial<PlayRow> = {}): PlayRow {
  return {
    chartId: 1, songId: 10, title: "곡1", part: "BASS", difficulty: "MASTER", level: 9.4, tier: 5.7, pattern: "단일", rated: true,
    startRate: 87.5, startFullCombo: false, endRate: 95.1, endFullCombo: false, rateDelta: 7.6, status: "improved", ratingDelta: 7.02, entered: false, ...over,
  };
}
function settlement(startedIso: string, delta: number, over: Partial<PlaySettlement> = {}): PlaySettlement {
  const startedAt = new Date(startedIso).getTime();
  return {
    version: 1, startedAt, endedAt: startedAt + 52 * 60_000, startTotal: 9864.14, endTotal: 9864.14 + delta, delta, startTier: GOLD, endTier: GOLD,
    improvedCount: 3, enteredCount: 0, rows: [row()], ...over,
  };
}

describe("PlayResultSheet (줄 단위 표시)", () => {
  it("첫 기록은 `첫 기록`, 레이팅 비대상은 `제외`, 서열표 정보가 없으면 `미정`", () => {
    renderWith(
      <PlayResultSheet
        onClose={() => {}}
        settlement={settlement("2026-12-22T21:00:00+09:00", 1, {
          rows: [row({ chartId: 5, title: "첫곡", startRate: null, rateDelta: null, status: "first", rated: false, ratingDelta: null, tier: null, pattern: null })],
        })}
      />,
    );
    const sheet = screen.getByRole("dialog", { name: "플레이 결산" });
    expect(sheet.textContent).toContain("첫 기록");
    expect(sheet.textContent).toContain("제외");
    expect(sheet.textContent).toContain("서열표 미정");
    expect(sheet.textContent).not.toContain("%p");
  });

  it("티어가 올랐으면 `Silver → Gold 승급`을 보인다", () => {
    renderWith(<PlayResultSheet onClose={() => {}} settlement={settlement("2026-12-19T21:00:00+09:00", 20.1, { startTier: SILVER, endTier: GOLD })} />);
    expect(screen.getByRole("dialog").textContent).toContain("Silver → Gold 승급");
  });

  it("저장하지 못했으면 `이 기기에 저장됨` 대신 저장하지 못했다고 쓴다", () => {
    renderWith(<PlayResultSheet saved={false} onClose={() => {}} settlement={settlement("2026-12-22T21:00:00+09:00", 1)} />);
    expect(screen.getByRole("dialog").textContent).not.toContain("이 기기에 저장됨");
    expect(screen.getByRole("dialog").textContent).toContain("저장하지 못했습니다");
  });
});

describe("PlayResultLog (마이 › 레이팅 › 플레이 결산)", () => {
  beforeEach(() => {
    // 월 제목에 연도를 붙일지(올해가 아닐 때)는 오늘 날짜로 정해서, 날짜만 2026-12-22로 고정한다
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T12:00:00+09:00"));
  });

  it("안내 한 줄과 빈 상태", () => {
    renderWith(<PlayResultLog userId={1} />);
    expect(screen.getByText("이 기기에 저장된 기록입니다. 브라우저 데이터를 지우거나 기기를 바꾸면 보이지 않습니다.")).toBeInTheDocument();
    expect(screen.getByText(/아직 결산한 플레이가 없습니다/)).toBeInTheDocument();
  });

  it("월별로 묶고(횟수·누적), 줄마다 날짜(요일)·곡 수·분·총점·증감을 보인다", () => {
    appendLog(1, settlement("2026-12-22T21:00:00+09:00", 12.4));
    appendLog(1, settlement("2026-12-19T21:00:00+09:00", 20.1, { startTier: SILVER, endTier: GOLD }));
    appendLog(1, settlement("2026-11-30T21:00:00+09:00", 5));
    renderWith(<PlayResultLog userId={1} />);

    const december = screen.getByRole("region", { name: "2026-12" });
    expect(within(december).getByText("12월")).toBeInTheDocument();
    expect(within(december).getByText("2회 · 누적 +32.50")).toBeInTheDocument();
    expect(within(december).getByText("12-22 (화)")).toBeInTheDocument();
    expect(within(december).getByText("12-19 (토)")).toBeInTheDocument();
    expect(december.textContent).toContain("3곡 · 52분 · 총점 9,876.54");
    expect(december.textContent).toContain("▲ 12.40");
    expect(december.textContent).toContain("Silver → Gold 승급");

    const november = screen.getByRole("region", { name: "2026-11" });
    expect(within(november).getByText("1회 · 누적 +5.00")).toBeInTheDocument();
  });

  it("다른 사용자의 기록은 보이지 않는다", () => {
    appendLog(2, settlement("2026-12-22T21:00:00+09:00", 12.4));
    renderWith(<PlayResultLog userId={1} />);
    expect(screen.getByText(/아직 결산한 플레이가 없습니다/)).toBeInTheDocument();
  });

  it("카드 보기: 결산 시트를 다시 연다(오늘이 아니면 제목이 `플레이 결산`)", () => {
    appendLog(1, settlement("2026-12-19T21:00:00+09:00", 20.1));
    renderWith(<PlayResultLog userId={1} />);
    fireEvent.click(screen.getByRole("button", { name: /결산 카드 보기/ }));
    const sheet = screen.getByRole("dialog", { name: "플레이 결산" });
    expect(within(sheet).getByRole("heading", { name: "플레이 결산" })).toBeInTheDocument();
    expect(within(sheet).getByTestId("play-delta")).toHaveTextContent("▲ +20.10");
    fireEvent.click(within(sheet).getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
