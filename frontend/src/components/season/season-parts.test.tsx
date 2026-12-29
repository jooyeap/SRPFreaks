import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecordForm } from "@/components/record/RecordForm";
import { SaveResultCard, type SaveOutcome } from "@/components/record/SaveResultCard";
import { PeerReason } from "@/components/setlist/PeerReason";
import { MyRecordCard } from "@/components/song/MyRecordCard";
import { RankRow } from "@/components/song/SongRankingCard";
import { RatedScore } from "@/components/table/RatedScore";
import type { TableEntryResponse } from "@/lib/api-types";
import type { SongRankingItem } from "@/lib/song-ranking";

// 화면 조각마다 모드를 켜고 끈 모습을 비교한다. 켜졌는지의 판단 자체는 season-mode.test.tsx가 확인한다
let on = false;
vi.mock("@/lib/season-mode", async (original) => ({ ...(await original<object>()), useSeasonMode: () => on }));

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
const fetchMock = vi.fn<typeof fetch>();
const wrap = (node: ReactNode) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const entry = {
  entryId: 1, songDifficultyId: 42, songId: 3, title: "곡", part: "GUITAR", difficulty: "MASTER", level: 9.5, pattern: "단일", ratingEnabled: true,
  mine: { rate: 80, fullCombo: false, stage: "S" },
} as unknown as TableEntryResponse;
const outcome: SaveOutcome = {
  before: { rate: 80, fullCombo: false }, after: { rate: 85, fullCombo: false }, tier: 6.0,
  ratingChange: { totalBefore: 8000, totalAfter: 8021.33, change: 21.33, inList: true, entered: false, scoreBefore: 240, scoreAfter: 261.33 } as SaveOutcome["ratingChange"],
};
const cases: [string, ReactNode, RegExp][] = [
  ["서열표 점수", <RatedScore key="a" entry={entry} tier={6.0} />, /240\.00/],
  ["저장 결과", <SaveResultCard key="b" outcome={outcome} onClose={vi.fn()} />, /261\.33|8021\.33/],
  ["추천 근거 인원", <PeerReason key="c" item={{ reason: "PEER_TIER", peerUsers: 6 }} plain />, /6/],
  [
    "알림에서 온 점수",
    <MyRecordCard key="d" mine={null} best={null} chart={null} emphasizeSrn onRecord={vi.fn()} arrival={{ beforeTier: 6, afterTier: 6.1, beforeScore: 240, afterScore: 248 }} />,
    /248\.00/,
  ],
];

describe("모드에서 지금 시즌 점수를 숨기는 조각", () => {
  it.each(cases)("%s", (_name, node, value) => {
    on = false;
    const off = render(wrap(node));
    expect(off.container.textContent).toMatch(value);
    off.unmount();
    on = true;
    expect(render(wrap(node)).container.textContent).not.toMatch(value);
  });

  it("곡별 순위의 닉네임에는 지금 시즌 티어 색을 붙이지 않는다", () => {
    const item = { userId: 3, rank: 1, nickname: "sample", achievementRate: 90, stage: "S+", isMe: false, tier: { key: "GOLD" } } as unknown as SongRankingItem;
    on = false;
    const off = render(<ul><RankRow item={item} /></ul>);
    expect(screen.getByText("sample")).toHaveAttribute("data-tier", "GOLD");
    off.unmount();
    on = true;
    render(<ul><RankRow item={item} /></ul>);
    expect(screen.getByText("sample")).not.toHaveAttribute("data-tier");
  });

  it("기록 입력: 저장 요청은 같고 예상 점수만 보이지 않는다", async () => {
    const bodies: unknown[] = [];
    for (const mode of [false, true]) {
      on = mode;
      const onSaved = vi.fn();
      fetchMock.mockReset();
      fetchMock.mockImplementation((_input, init) => Promise.resolve(json(init?.method === "POST" ? { id: 1, songDifficultyId: 42, achievementRate: 85, fullCombo: false, ratingChange: outcome.ratingChange } : {})));
      const { unmount } = render(wrap(<RecordForm chart={{ songDifficultyId: 42, title: "곡", part: "GUITAR", difficulty: "MASTER", level: 9.5, tier: 6.0, pattern: "단일" }} onSaved={onSaved} />));
      fireEvent.change(screen.getByLabelText("달성률"), { target: { value: "8500" } });
      expect(screen.queryByText("예상 점수") === null).toBe(mode);
      fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      bodies.push(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([input, init]) => [String(input), init?.body]));
      unmount();
    }
    expect(bodies[1]).toEqual(bodies[0]);
  });
});
