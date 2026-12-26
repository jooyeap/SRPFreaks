import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "use-intl/core";
import ja from "../../../messages/ja.json";
import ko from "../../../messages/ko.json";

// 공용 setup은 한국어 번역을 끼우므로, 이 파일에서만 일본어로 바꾼다.
vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => createTranslator({ locale: "ja", messages: ja, namespace } as never),
  useLocale: () => "ja",
  NextIntlClientProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock("@/lib/google", () => ({ loadGoogleIdentity: vi.fn(() => Promise.resolve({ disableAutoSelect: vi.fn() })) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }), usePathname: () => "/me" }));

import { AuthProvider } from "@/components/AuthProvider";
import { SetlistTab } from "@/components/setlist/SetlistTab";
import type { ChartRowResponse, SetlistItemResponse } from "@/lib/api-types";
import { clearAccessToken } from "@/lib/auth-token";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
const AUTH = {
  accessToken: "t", tokenType: "Bearer", expiresIn: 900,
  user: { id: 1, email: "a@example.com", nickname: null, role: "USER", createdAt: "2026-10-01T00:00:00Z" },
};
function item(id: number, over: Partial<SetlistItemResponse> = {}): SetlistItemResponse {
  return {
    id, songDifficultyId: 100 + id, songId: 200 + id, title: `曲${id}`, part: "GUITAR", difficulty: "MASTER",
    level: 9.5, tier: 5.6, pattern: "복합", mine: null, done: false, createdAt: "2026-10-16T05:00:00Z", ...over,
  };
}

describe("세트리스트 (일본어)", () => {
  let listed: SetlistItemResponse[] = [];
  let found: ChartRowResponse[] = [];
  beforeEach(() => {
    clearAccessToken();
    listed = [];
    found = [];
    vi.stubGlobal("fetch", vi.fn<typeof fetch>((input) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) return Promise.resolve(json(AUTH));
      if (url.includes("/setlist/recommendations")) return Promise.resolve(json({ status: "UNAVAILABLE", ssChallenge: [], sFill: [], ssTotalPages: 0, sTotalPages: 0 }));
      if (url.includes("/setlist")) return Promise.resolve(json({ content: listed, page: 0, size: 30, totalElements: listed.length, totalPages: 1 }));
      if (url.includes("/songs/charts")) return Promise.resolve(json({ content: found, page: 0, size: 10, totalElements: found.length, totalPages: 1 }));
      return Promise.resolve(json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }));
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  function renderTab() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={client}><AuthProvider><SetlistTab userId={1} tab="mine" onTabChange={() => {}} /></AuthProvider></QueryClientProvider>);
  }

  it("빈 목록 문구가 새 표현(プレイする)이다", async () => {
    renderTab();
    expect(await screen.findByText("今日プレイする曲を追加しておくと、記録を保存したときに完了と表示されます。")).toBeInTheDocument();
  });

  it("줄에 `基準 5.6`(서열 난이도 숫자)과 일본어 버튼이 나온다", async () => {
    listed = [item(1), item(2, { tier: null, done: true })];
    renderTab();
    const rows = within(await screen.findByRole("list", { name: "セットリスト" })).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("基準 5.6");
    expect(rows[1]).toHaveTextContent("基準 未定");
    expect(within(rows[0]).getAllByRole("button").map((b) => b.textContent)).toEqual(["入力", ""]); // 마지막은 ⋮(글자 없음)
    expect(within(rows[1]).getAllByRole("button").map((b) => b.textContent)).toEqual([""]);
    fireEvent.click(within(rows[1]).getByRole("button"));
    expect(within(rows[1]).getAllByRole("button").map((b) => b.textContent)).toEqual(["", "編集", "外す"]);
  });

  it("곡 담기 창의 채보 버튼은 기준 난이도·속성·내 기록을 일본어로 보여 주고 읽는다", async () => {
    const base = { songId: 9, title: "曲", addedVersion: null, part: "GUITAR", difficulty: "MASTER", level: 9.5 } as const;
    found = [
      { ...base, songDifficultyId: 1, tier: 6.4, patternType: "복합(단일)", mine: { rate: 97.4, fullCombo: true, stage: "FC" } },
      { ...base, songDifficultyId: 2, tier: null, patternType: null, mine: null },
    ];
    renderTab();
    fireEvent.click((await screen.findAllByRole("button", { name: "+ 曲を追加" }))[0]);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "曲" } });
    const [rated, none] = within(await screen.findByRole("list", { name: "検索結果" })).getAllByRole("button");
    expect(rated).toHaveTextContent("6.4複合(単色)FC97.40");
    expect(rated).toHaveAccessibleName("曲 Guitar MAS 9.50 をセットリストに追加, レーティング定数難易度 6.4, 属性 複合(単色), 自分の最高記録 FC 97.40");
    expect(none).toHaveTextContent("未定–記録なし");
    expect(none).toHaveAccessibleName("曲 Guitar MAS 9.50 をセットリストに追加, レーティング定数難易度 未定, 属性なし, 記録なし");
  });

  it("ko·ja 메시지 키 구성이 같다 (새 키 포함)", () => {
    expect(Object.keys(ja.Setlist).sort()).toEqual(Object.keys(ko.Setlist).sort());
  });
});
