import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { createTranslator } from "use-intl/core";
import { afterEach, expect, it, vi } from "vitest";
import ja from "../../../messages/ja.json";

// 공용 setup은 한국어 번역을 끼우므로 이 파일에서만 일본어로 바꾼다
vi.mock("next-intl", () => ({
  useTranslations: (namespace: string) => createTranslator({ locale: "ja", messages: ja, namespace } as never),
  useLocale: () => "ja",
  NextIntlClientProvider: ({ children }: { children: unknown }) => children,
}));

import { NextSeasonView } from "@/components/admin/NextSeasonView";
import type { NextSeasonRatingResponse } from "@/lib/next-season";

afterEach(() => vi.unstubAllGlobals());

const body: NextSeasonRatingResponse = {
  current: { totalScore: 239.15, tier: null, chartCount: 1, limit: 40 },
  next: { totalScore: 185.32, tier: null, chartCount: 1, limit: 50 },
  totalDiff: -53.83,
  rules: { baseMultiplier: 12.8, capRate: 80, overMultiplier: 3, comparePercent: 80 },
  groups: [
    {
      key: "SINGLE", limit: 15, chartCount: 1, score: 185.32,
      items: [
        {
          rank: 1, songDifficultyId: 12, songId: 22, title: "サンプル曲", part: "GUITAR", difficulty: "MASTER", level: 9.31, tier: 6.3, pattern: "단일",
          achievementRate: 72.47, fullCombo: false, stage: "B", ratingConstant: 16.5, baseRate: 72.47, base: 191.32, overRate: 0, over: 0,
          rewards: [{ kind: "BELOW_A", points: -6 }], reward: -6, floored: false, score: 185.32, currentScore: 239.15, currentScaled: 191.32, diff: -6, inCurrentList: false,
        },
      ],
    },
    { key: "COMPOSITE_SINGLE", limit: 10, chartCount: 0, score: 0, items: [] },
    { key: "OTHER", limit: 25, chartCount: 0, score: 0, items: [] },
  ],
};

const MOVES = { onTabChange: () => {}, onPageChange: () => {}, onFilterChange: () => {}, onOpenTester: () => {}, onBackToList: () => {} };
const list = {
  content: [
    { rank: 1, userId: 21, nickname: "sample", currentScore: 100, nextScore: 90, nextTier: null, chartCount: 48, limit: 50, lackCount: 2, totalDiff: -10, me: false },
    { rank: 2, userId: 9, nickname: null, currentScore: 100, nextScore: 80, nextTier: null, chartCount: 50, limit: 50, lackCount: 0, totalDiff: -20, me: true },
  ],
  page: 0, size: 20, totalElements: 2, totalPages: 1,
};

it("다음 시즌 미리보기가 일본어로 나온다", async () => {
  vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(new Response(JSON.stringify(String(input).includes("/testers") ? list : body), { headers: { "Content-Type": "application/json" } })),
    ));
  const { container } = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NextSeasonView viewerId={9} place={{ view: "mine", userId: null, page: 0, tab: "single", filter: "all" }} moves={MOVES} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "サンプル曲" }));

  expect(screen.getByRole("heading", { name: "次シーズンのプレビュー" })).toBeInTheDocument();
  expect(screen.getByText("新規")).toBeInTheDocument();
  expect(screen.getByText("80%まで (定数 16.5 × 12.8 × 72.47/80)")).toBeInTheDocument();
  expect(screen.getByText("ランク報酬 (A未満 −6)")).toBeInTheDocument();
  expect(screen.getByText("差")).toHaveTextContent("差 −6.00");
  expect(screen.getByText("単色 14曲分の空きあり")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "単色・複合(単色) 25" })).toBeInTheDocument();
  expect(container.textContent).not.toMatch(/[가-힣]/);
});

it("테스터 목록이 일본어로 나온다", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify(list), { headers: { "Content-Type": "application/json" } }))));
  const { container } = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NextSeasonView viewerId={9} place={{ view: "testers", userId: null, page: 0, tab: "single", filter: "all" }} moves={MOVES} />
    </QueryClientProvider>,
  );
  expect(await screen.findByRole("list", { name: "テスター一覧" })).toHaveTextContent("あと2曲");
  expect(screen.getByRole("link", { name: "テスター 2" })).toBeInTheDocument();
  expect(screen.getByText(/テスター同士は互いのスコアと記録を見られます。/)).toBeInTheDocument();
  expect(container.textContent).not.toMatch(/[가-힣]/);
});
