import { describe, expect, it, vi } from "vitest";
import { koT } from "@/i18n/ko-translator";
import type { PlayerTierResponse } from "@/lib/api-types";
import type { PlayRow, PlaySettlement } from "@/lib/play-result";
import { buildShareModel, defaultShareOptions } from "@/lib/play-result-share";
import { drawShareCard } from "@/lib/play-result-share-draw";

/** jsdom에는 캔버스가 없어서, 어떤 호출이든 받는 가짜 컨텍스트로 "예외 없이 끝까지 그리고 글자를 그렸는지"만 본다(D44 테스트와 같다). */
function fakeCtx() {
  const calls: Record<string, unknown[][]> = {};
  const target: Record<string, unknown> = {};
  const ctx = new Proxy(target, {
    get(t, prop: string) {
      if (prop === "measureText") return (s: string) => ({ width: s.length * 10 });
      if (prop === "createLinearGradient") return () => ({ addColorStop: vi.fn() });
      if (prop in t) return t[prop];
      return (...args: unknown[]) => {
        (calls[prop] ??= []).push(args);
      };
    },
    set(t, prop: string, value) {
      t[prop] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const tier = (key: string, name: string, min: number): PlayerTierResponse => ({ key, displayName: name, minScore: min, nextDisplayName: null, nextMinScore: null });
const rowA: PlayRow = {
  chartId: 1, songId: 10, title: "Alpha", part: "BASS", difficulty: "MASTER", level: 9.4, tier: 5.7, pattern: "단일", rated: true,
  startRate: 87.5, startFullCombo: false, endRate: 95.1, endFullCombo: false, rateDelta: 7.6, status: "improved", ratingDelta: 7.02, entered: true,
};
const settlement: PlaySettlement = {
  version: 1, startedAt: Date.parse("2026-12-22T12:30:00Z"), endedAt: Date.parse("2026-12-22T13:22:00Z"), startTotal: 8990, endTotal: 9002.5, delta: 12.5,
  startTier: tier("SILVER", "Silver", 8000), endTier: tier("GOLD", "Gold", 9000), improvedCount: 1, enteredCount: 1, rows: [rowA],
};

describe("drawShareCard", () => {
  it("총점 변화는 한 번의 fillText로 그린다(기호와 숫자가 떨어지지 않는다)", () => {
    const model = buildShareModel({ settlement, options: defaultShareOptions(false), nickname: "heavy", t: koT });
    const { ctx, calls } = fakeCtx();
    drawShareCard(ctx, model, { sans: "sans", num: "num" });
    const drawn = (calls.fillText ?? []).map((a) => a[0]);
    expect(drawn).toContain("▲ +12.50");
    expect(drawn).toEqual(expect.arrayContaining(["heavy", "Alpha", "+7.02", "상위 진입", "SS", "▲ +7.60%", "Silver", "Gold", "Silver → Gold 승급", model.footerLeft]));
  });

  it("빈 범위는 안내 줄을 그리고, 빛·그림자 효과는 쓰지 않는다(D119)", () => {
    const empty = { ...settlement, rows: [] };
    const model = buildShareModel({ settlement: empty, options: defaultShareOptions(false), nickname: null, t: koT });
    const { ctx, calls } = fakeCtx();
    drawShareCard(ctx, model, { sans: "sans", num: "num" });
    expect((calls.fillText ?? []).map((a) => a[0])).toContain("해당하는 곡이 없습니다.");
    // 글자 그림자(shadowBlur)는 설정 자체가 없어야 한다. 칩의 바닥 그림자는 fill로 그린 반투명 면이다
    expect(Object.keys(calls)).not.toContain("shadowBlur");
  });
});
