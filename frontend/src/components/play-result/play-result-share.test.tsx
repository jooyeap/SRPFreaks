import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlayResultShare } from "@/components/play-result/PlayResultShare";
import { PlayResultSheet } from "@/components/play-result/PlayResultSheet";
import type { PlayerTierResponse } from "@/lib/api-types";
import { resetShowJacketsForTest, setJacketData, setShowJackets } from "@/lib/jackets";
import type { PlayRow, PlaySettlement } from "@/lib/play-result";

vi.mock("@/components/AuthProvider", () => ({ useOptionalUser: () => ({ id: 1, nickname: "heavy" }), useAuth: () => ({ user: { id: 1 } }) }));

// 캔버스 그리기는 jsdom에서 할 수 없어 가짜 캔버스를 돌려준다. 그릴 내용은 lib 테스트가 확인한다
const rendered = vi.fn();
vi.mock("@/lib/play-result-share-draw", () => ({
  renderShareCard: (model: unknown) => {
    rendered(model);
    return Promise.resolve({ toDataURL: () => "data:image/png;base64,AAAA", toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["x"], { type: "image/png" })) });
  },
}));

const GOLD: PlayerTierResponse = { key: "GOLD", displayName: "Gold", minScore: 9000, nextDisplayName: null, nextMinScore: null };
const row = (id: number, patch: Partial<PlayRow> = {}): PlayRow => ({
  chartId: id, songId: id * 10, title: `곡명${id}`, part: "GUITAR", difficulty: "MASTER", level: 9.4, tier: 5.7, pattern: "단일", rated: true,
  startRate: 87.5, startFullCombo: false, endRate: 95.1, endFullCombo: false, rateDelta: 7.6, status: "improved", ratingDelta: 7.02, entered: false, ...patch,
});
const settlement = (rows: PlayRow[]): PlaySettlement => ({
  version: 1, startedAt: Date.parse("2026-12-22T12:30:00Z"), endedAt: Date.parse("2026-12-22T13:22:00Z"), startTotal: 9864.14, endTotal: 9876.54, delta: 12.4,
  startTier: GOLD, endTier: GOLD, improvedCount: rows.length, enteredCount: 0, rows,
});

beforeEach(() => {
  rendered.mockClear();
  localStorage.clear();
  resetShowJacketsForTest();
  setJacketData({ enabled: true, jackets: { "10": "/jackets/10.webp" } });
});
afterEach(() => {
  setJacketData(null);
  vi.unstubAllGlobals();
});

describe("PlayResultShare 시트", () => {
  it("기본값: 레이팅이 변한 곡만, 닉네임·곡 정보·재킷 켜짐", async () => {
    render(<PlayResultShare settlement={settlement([row(1)])} onClose={() => {}} />);
    expect(screen.getByRole("radio", { name: "레이팅이 변한 곡만" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "갱신한 곡 전체" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("switch", { name: "닉네임 표시" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "곡명 · 서열표 정보" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "재킷 이미지" })).toBeChecked();
    expect(screen.getByText("이미지에 포함되면 나중에 지울 수 없습니다.")).toBeInTheDocument();
    expect(await screen.findByAltText("플레이 결산 공유 이미지 미리보기")).toBeInTheDocument();
  });

  it("재킷 스위치의 기본값은 개인 설정 `재킷 표시`를 따른다", () => {
    setShowJackets(false);
    render(<PlayResultShare settlement={settlement([row(1)])} onClose={() => {}} />);
    expect(screen.getByRole("switch", { name: "재킷 이미지" })).not.toBeChecked();
  });

  it("사이트 설정(ui.show_song_images)이 꺼져 있으면 재킷 스위치와 안내가 보이지 않는다", () => {
    setJacketData({ enabled: false, jackets: {} });
    render(<PlayResultShare settlement={settlement([row(1)])} onClose={() => {}} />);
    expect(screen.queryByRole("switch", { name: "재킷 이미지" })).toBeNull();
    expect(screen.queryByText("이미지에 포함되면 나중에 지울 수 없습니다.")).toBeNull();
  });

  it("곡 정보를 끄면 재킷 스위치도 꺼지고 잠기며, 만들어진 모델에 곡명이 없다", async () => {
    render(<PlayResultShare settlement={settlement([row(1)])} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("switch", { name: "곡명 · 서열표 정보" }));
    const jacket = screen.getByRole("switch", { name: "재킷 이미지" });
    expect(jacket).toBeDisabled();
    expect(jacket).not.toBeChecked();
    await waitFor(() => {
      const last = rendered.mock.calls.at(-1)?.[0] as { rows: { label: string; jacketUrl: string | null }[] };
      expect(last.rows).toEqual([expect.objectContaining({ label: "곡 1", jacketUrl: null })]);
    });
  });

  it("스위치는 버튼이고, 스위치나 줄 글자를 누르면 한 번씩 바뀐다", () => {
    render(<PlayResultShare settlement={settlement([row(1)])} onClose={() => {}} />);
    const nickname = screen.getByRole("switch", { name: "닉네임 표시" });
    expect(nickname.tagName).toBe("BUTTON");
    expect(nickname.closest("label")).toHaveClass("min-h-11");
    fireEvent.click(nickname);
    expect(nickname).toHaveAttribute("aria-checked", "false");
    fireEvent.click(screen.getByText("닉네임 표시"));
    expect(nickname).toHaveAttribute("aria-checked", "true");
  });

  it("잠긴 재킷 스위치는 줄 글자를 눌러도 바뀌지 않는다", () => {
    render(<PlayResultShare settlement={settlement([row(1)])} onClose={() => {}} />);
    const info = screen.getByRole("switch", { name: "곡명 · 서열표 정보" });
    fireEvent.click(info);
    fireEvent.click(screen.getByText("재킷 이미지"));
    fireEvent.click(info);
    expect(screen.getByRole("switch", { name: "재킷 이미지" })).toHaveAttribute("aria-checked", "true");
  });

  it("범위를 바꾸면 곡 목록이 바뀌고, 곡이 없는 범위에는 안내 문구가 나온다", async () => {
    render(<PlayResultShare settlement={settlement([row(1, { ratingDelta: null, rated: false })])} onClose={() => {}} />);
    expect(screen.getByText("이 범위에 해당하는 곡이 없습니다. 다른 범위를 선택해 보세요.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "갱신한 곡 전체" }));
    expect(screen.queryByText("이 범위에 해당하는 곡이 없습니다. 다른 범위를 선택해 보세요.")).toBeNull();
    await waitFor(() => {
      const last = rendered.mock.calls.at(-1)?.[0] as { rows: { ratingText: string }[] };
      expect(last.rows.map((r) => r.ratingText)).toEqual(["제외"]);
    });
  });

  it("닫았다 다시 열면 기본값으로 시작한다(선택을 기억하지 않는다)", () => {
    const first = render(<PlayResultShare settlement={settlement([row(1)])} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("switch", { name: "닉네임 표시" }));
    fireEvent.click(screen.getByRole("radio", { name: "갱신한 곡 전체" }));
    first.unmount();
    render(<PlayResultShare settlement={settlement([row(1)])} onClose={() => {}} />);
    expect(screen.getByRole("switch", { name: "닉네임 표시" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "레이팅이 변한 곡만" })).toHaveAttribute("aria-checked", "true");
  });
});

describe("공유 버튼", () => {
  it("저장은 항상 보이고, Web Share·클립보드가 없는 브라우저에서는 공유·이미지 복사·글 복사가 숨겨진다", async () => {
    render(<PlayResultShare settlement={settlement([row(1)])} onClose={() => {}} />);
    await screen.findByAltText("플레이 결산 공유 이미지 미리보기");
    const save = screen.getByRole("button", { name: "이미지 저장" });
    expect(save).toBeEnabled();
    // 주 버튼: 채운 색 + 전폭
    expect(save).toHaveClass("w-full", "bg-chip-on-bg", "text-chip-on-fg");
    expect(screen.queryByRole("button", { name: "공유" })).toBeNull();
    expect(screen.queryByRole("button", { name: "이미지 복사" })).toBeNull();
    expect(screen.queryByRole("button", { name: "글 복사" })).toBeNull();
  });

  it("지원하는 브라우저에서는 네 버튼이 모두 보이고 높이가 44px 이상(h-11)이다", async () => {
    vi.stubGlobal("ClipboardItem", class {});
    Object.defineProperty(navigator, "share", { value: vi.fn(), configurable: true });
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    Object.defineProperty(navigator, "clipboard", { value: { write: vi.fn(), writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
    render(<PlayResultShare settlement={settlement([row(1)])} onClose={() => {}} />);
    const group = screen.getByRole("group", { name: "공유 방법" });
    for (const name of ["이미지 저장", "공유", "이미지 복사", "글 복사"]) {
      expect(await within(group).findByRole("button", { name })).toHaveClass("h-11");
    }
    fireEvent.click(within(group).getByRole("button", { name: "글 복사" }));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1));
    const text = vi.mocked(navigator.clipboard.writeText).mock.calls[0][0];
    expect(text.split("\n")[0]).toBe("플레이 결산 ▲ +12.40");
    expect(text).toContain("곡명1");
    for (const key of ["share", "canShare", "clipboard"]) Reflect.deleteProperty(navigator, key);
  });
});

describe("결산 시트에서 열기", () => {
  it("갱신이 있으면 공유하기 버튼이 공유 시트를 연다", async () => {
    render(<PlayResultSheet settlement={settlement([row(1)])} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "공유하기" }));
    expect(await screen.findByText("플레이 결산 공유")).toBeInTheDocument();
  });

  it("갱신이 없으면 공유하기 버튼이 없다", () => {
    render(<PlayResultSheet settlement={{ ...settlement([]), improvedCount: 0 }} onClose={() => {}} />);
    expect(screen.queryByRole("button", { name: "공유하기" })).toBeNull();
  });
});
