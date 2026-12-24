import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomePlayCard } from "@/components/home/HomePlayCard";
import type { SkillResponse } from "@/lib/api-types";
import { buildStartSnapshot } from "@/lib/play-result";
import { writeStart } from "@/lib/play-result-store";

const skill = {
  totalScore: 100,
  singleScore: 100,
  otherScore: 0,
  tier: { key: "GOLD", displayName: "Gold", minScore: 0, nextMinScore: null, nextDisplayName: null },
  single: [],
  other: [],
} as unknown as SkillResponse;

/** 모든 조회가 실패하지 않고 비어 있는 상태라 오늘의 노래는 그려지지 않는다(아래 줄만 본다) */
describe("HomePlayCard (플레이 시작 · 가져오기 줄)", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  function renderCard(showImport = true) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <HomePlayCard userId={1} showImport={showImport} />
      </QueryClientProvider>,
    );
  }
  const startPlay = () => writeStart(buildStartSnapshot({ userId: 1, startedAt: Date.now(), skill, charts: {}, cursor: null }));

  beforeEach(() => {
    localStorage.clear();
    fetchMock.mockReset();
    fetchMock.mockImplementation(() => Promise.resolve(json([])));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("플레이 시작과 가져오기를 반씩 둔다", () => {
    renderCard();
    const start = screen.getByRole("button", { name: "플레이 시작" });
    const link = screen.getByRole("link", { name: "최근 플레이 가져오기" });
    expect(link).toHaveAttribute("href", "/import");
    expect(start.parentElement).toBe(link.parentElement);
    expect(start.parentElement).toHaveClass("grid-cols-2");
  });

  it("플레이 중이면 플레이 시작이 없고 가져오기가 한 줄을 다 쓴다", () => {
    startPlay();
    renderCard();
    expect(screen.queryByRole("button", { name: "플레이 시작" })).toBeNull();
    expect(screen.getByRole("link", { name: "최근 플레이 가져오기" }).parentElement).toHaveClass("grid-cols-1");
  });

  it("시작하지 못하면 같은 카드 안에 오류를 알리고 가져오기는 그대로 쓸 수 있다", async () => {
    fetchMock.mockImplementation((input) => Promise.resolve(String(input).includes("/difficulty-tables") ? json([]) : json({ message: "x" }, 500)));
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "플레이 시작" }));
    expect(screen.getByRole("button", { name: "준비하는 중입니다…" })).toBeDisabled();
    expect(await screen.findByRole("alert")).toHaveTextContent("플레이를 시작하지 못했습니다.");
    expect(screen.getByRole("link", { name: "최근 플레이 가져오기" })).toBeInTheDocument();
  });

  it("보일 것이 하나도 없으면 빈 카드를 남기지 않는다", () => {
    startPlay();
    const { container } = renderCard(false);
    expect(container.firstElementChild).toBeEmptyDOMElement();
    expect(container.firstElementChild).toHaveClass("empty:hidden");
  });
});
