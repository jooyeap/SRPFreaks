import { afterEach, describe, expect, it, vi } from "vitest";
import { canCopyImage, canCopyText, canShareImageFile, isShareCancelled } from "@/lib/play-result-share-actions";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("브라우저 기능 확인", () => {
  it("Web Share로 파일을 보낼 수 없으면 공유 버튼을 숨긴다", () => {
    vi.stubGlobal("navigator", {});
    expect(canShareImageFile()).toBe(false);
    vi.stubGlobal("navigator", { share: vi.fn(), canShare: () => false });
    expect(canShareImageFile()).toBe(false);
    vi.stubGlobal("navigator", { share: vi.fn(), canShare: () => true });
    expect(canShareImageFile()).toBe(true);
  });

  it("클립보드에 이미지를 쓸 수 없으면(ClipboardItem 없음) 이미지 복사를 숨긴다", () => {
    vi.stubGlobal("navigator", { clipboard: { write: vi.fn() } });
    vi.stubGlobal("ClipboardItem", undefined);
    expect(canCopyImage()).toBe(false);
    vi.stubGlobal("ClipboardItem", class {});
    expect(canCopyImage()).toBe(true);
    vi.stubGlobal("navigator", { clipboard: {} });
    expect(canCopyImage()).toBe(false);
  });

  it("글 복사는 writeText가 있을 때만 보인다", () => {
    vi.stubGlobal("navigator", {});
    expect(canCopyText()).toBe(false);
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn() } });
    expect(canCopyText()).toBe(true);
  });

  it("공유 창을 닫은 것(AbortError)은 실패로 보지 않는다", () => {
    expect(isShareCancelled(new DOMException("x", "AbortError"))).toBe(true);
    expect(isShareCancelled(new Error("x"))).toBe(false);
  });
});
