import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TodaySongCard } from "@/components/home/TodaySongCard";
import type { DifficultyTableResponse, MyRecord, PageResponse, TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import ko from "../../../messages/ko.json";
import { playDayKey } from "@/lib/play-day";
import { todaySongCollapsedKey, todaySongPinKey } from "@/lib/today-song-store";

// 기록 입력 창은 따로 테스트한다. 여기서는 어떤 채보로 열리는지만 본다.
vi.mock("@/components/record/RecordDialog", () => ({
  RecordDialog: ({ chart }: { chart: { title: string } | null }) => (chart ? <div role="dialog">기록 입력: {chart.title}</div> : null),
}));

const table: DifficultyTableResponse = { id: 3, name: "SRN+ 서열표", instrumentPart: "GUITAR", noteOption: "SUPER_RANDOM_PLUS", status: "ACTIVE", revision: 1 };

function entry(over: Partial<TableEntryResponse> = {}): TableEntryResponse {
  return {
    entryId: 1,
    songDifficultyId: 11,
    songId: 5,
    title: "Nature",
    addedVersion: null,
    part: "BASS",
    difficulty: "MASTER",
    level: 9.1,
    tierUncertain: false,
    recommend: null,
    recommendUncertain: false,
    pattern: "단일",
    patternUncertain: false,
    ratingEnabled: true,
    mine: null,
    ...over,
  };
}
function group(entries: TableEntryResponse[]): TierGroupResponse {
  return { tier: 5.7, total: entries.length, recorded: 0, exc: 0, fc: 0, ss: 0, sPlus: 0, s: 0, belowS: 0, averageRecorded: null, averageWithZero: 0, entries };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("TodaySongCard", () => {
  const fetchMock = vi.fn<typeof fetch>();
  function mock(entries: TableEntryResponse[], playLevel: unknown = { status: "READY", tier: 5.7 }) {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/skills/me/play-level")) return Promise.resolve(json(playLevel));
      if (url.includes("/skills/me/simulate")) {
        return Promise.resolve(json({ status: "OUT_OF_LIST", simulation: { totalChange: 8.31 } }));
      }
      if (url.includes("/entries")) {
        const page: PageResponse<TierGroupResponse> = { content: [group(entries)], page: 0, size: 20, totalElements: 1, totalPages: 1 };
        return Promise.resolve(json(page));
      }
      if (url.includes("/songs/5")) return Promise.resolve(json({ id: 5, title: "Nature", artist: "Sample Artist", bpmMin: 150, bpmMax: 150, titles: [], difficulties: [] }));
      if (url.includes("/difficulty-tables")) return Promise.resolve(json([table]));
      return Promise.resolve(json({}));
    });
  }
  function renderCard() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <TodaySongCard userId={1} />
      </QueryClientProvider>,
    );
  }

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    localStorage.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("펼친 카드: 곡·아티스트·BPM·기준 난이도·내 기록·목표·달성 시 레이팅·선정 이유가 보인다", async () => {
    mock([entry()]);
    renderCard();
    expect(await screen.findByText("Nature", { selector: "p" })).toBeInTheDocument();
    expect(await screen.findByText("Sample Artist · BPM 150")).toBeInTheDocument();
    expect(screen.getByText("5.7")).toBeInTheDocument();
    expect(screen.getByText("미플레이")).toBeInTheDocument();
    expect(screen.getByText("95.00%")).toBeInTheDocument();
    expect(await screen.findByText("달성 시 레이팅 +8.31")).toBeInTheDocument();
    expect(screen.getByText(/선정 이유: 평균 난이도 근처 곡 중 아직 기록이 없는 곡 · 매일 오전 5시에 바뀜/)).toBeInTheDocument();
  });

  it("'추천'이라는 말을 쓰지 않는다 (카드 글자와 문구 모두)", async () => {
    mock([entry()]);
    const { container } = renderCard();
    await screen.findByText("Nature", { selector: "p" });
    expect(container.textContent).not.toContain("추천");
    expect(JSON.stringify(ko.TodaySong)).not.toContain("추천");
    expect(screen.queryByRole("button", { name: /다시 뽑기/ })).toBeNull();
  });

  it("접으면 한 줄로 줄고 이 기기에 기억한다 (사용자별 키), 펼치면 다시 상세", async () => {
    mock([entry()]);
    const first = renderCard();
    fireEvent.click(await screen.findByRole("button", { name: /접기/ }));
    expect(screen.getByText("서열표 5.7 · 단일 · 미플레이")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "이 곡 기록 입력" })).toBeNull();
    expect(localStorage.getItem(todaySongCollapsedKey(1))).toBe("1");
    expect(localStorage.getItem(todaySongCollapsedKey(2))).toBeNull();
    first.unmount();

    // 다시 열어도 접힌 채로 시작한다
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: /펼치기/ }));
    expect(screen.getByRole("button", { name: "이 곡 기록 입력" })).toBeInTheDocument();
    expect(localStorage.getItem(todaySongCollapsedKey(1))).toBe("0");
  });

  it("처음에는 펼친 상태다", async () => {
    mock([entry()]);
    renderCard();
    expect(await screen.findByRole("button", { name: /접기/ })).toHaveAttribute("aria-expanded", "true");
  });

  it("고른 곡을 오늘 날짜와 함께 고정하고, 다음에 열면 목록이 바뀌어도 같은 곡이다", async () => {
    mock([entry({ songDifficultyId: 11, title: "Nature" }), entry({ songDifficultyId: 12, songId: 6, title: "Other" })]);
    const first = renderCard();
    await screen.findByRole("button", { name: /접기/ });
    const key = todaySongPinKey(1);
    await waitFor(() => expect(localStorage.getItem(key)).not.toBeNull());
    const pin = JSON.parse(localStorage.getItem(key) ?? "{}") as { playDay: string; chartId: number };
    expect(pin.playDay).toBe(playDayKey(new Date()));
    const pinnedTitle = pin.chartId === 11 ? "Nature" : "Other";
    first.unmount();

    // 같은 날 다시 열면 고정한 곡이 그대로 나온다(다른 곡이 미플레이여도 바뀌지 않는다)
    renderCard();
    expect(await screen.findByText(pinnedTitle, { selector: "p" })).toBeInTheDocument();
  });

  it("고정한 곡이 사라졌을 때만 다시 고른다", async () => {
    localStorage.setItem(todaySongPinKey(1), JSON.stringify({ playDay: playDayKey(new Date()), chartId: 999, reason: "UNPLAYED", widened: false }));
    mock([entry({ songDifficultyId: 11, title: "Nature" })]);
    renderCard();
    expect(await screen.findByText("Nature", { selector: "p" })).toBeInTheDocument();
    await waitFor(() => expect(JSON.parse(localStorage.getItem(todaySongPinKey(1)) ?? "{}")).toMatchObject({ chartId: 11 }));
  });

  it("기록이 있으면 단계 칩과 달성률, 다음 단계 목표를 보인다 (FC는 건너뜀)", async () => {
    const mine: MyRecord = { rate: 96.5, fullCombo: false, stage: "SS" };
    mock([entry({ mine })]);
    renderCard();
    await screen.findByText("96.50%");
    expect(screen.getByLabelText(/SS/)).toBeInTheDocument();
    // SS(FC 아님)의 다음 목표는 FC가 아니라 100.00(EXC)이고, 100.00은 MAX로 표시한다
    expect(screen.getByText("MAX")).toBeInTheDocument();
  });

  it("이 곡 기록 입력을 누르면 그 채보로 기록 입력 창이 열린다", async () => {
    mock([entry()]);
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "이 곡 기록 입력" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("기록 입력: Nature");
  });

  it("평균 난이도를 모르거나 후보가 없으면 카드를 그리지 않는다", async () => {
    mock([entry()], { status: "NEW_PLAYER", tier: null });
    const { container } = renderCard();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(container.querySelector("section")).toBeNull();
  });

  it("서열표를 불러오지 못하면 다시 시도 안내가 보인다", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/skills/me/play-level")) return Promise.resolve(json({ status: "READY", tier: 5.7 }));
      if (url.includes("/entries")) return Promise.resolve(json({ message: "x" }, 500));
      return Promise.resolve(json([table]));
    });
    renderCard();
    expect(await screen.findByText("오늘의 노래를 불러오지 못했습니다.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
  });
});
