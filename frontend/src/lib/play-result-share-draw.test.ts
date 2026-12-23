import { afterEach, describe, expect, it, vi } from "vitest";
import { jaT } from "@/i18n/ja-translator";
import { koT } from "@/i18n/ko-translator";
import type { PlayerTierResponse } from "@/lib/api-types";
import type { PlayRow, PlaySettlement } from "@/lib/play-result";
import { buildShareModel, defaultShareOptions, SHARE_ROW_TEXT_GAP } from "@/lib/play-result-share";
import { drawShareCard, renderShareCard } from "@/lib/play-result-share-draw";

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

/** 글자 크기에 비례하는 가짜 폭으로, 그린 글자의 왼쪽·오른쪽 끝을 모은다. 한글·일본어는 전각(1em), 나머지는 0.6em. */
function measuringCtx() {
  const drawn: { text: string; start: number; end: number; y: number; size: number }[] = [];
  const state: Record<string, unknown> = { font: "10px x", textAlign: "left" };
  const sizeOf = () => Number(/(\d+)px/.exec(String(state.font))?.[1]);
  const measure = (s: string) => Array.from(s).reduce((sum, ch) => sum + (ch > "\u2fff" ? 1 : 0.6), 0) * sizeOf();
  const ctx = new Proxy(state, {
    get(t, prop: string) {
      if (prop === "measureText") return (s: string) => ({ width: measure(s) });
      if (prop === "createLinearGradient") return () => ({ addColorStop: vi.fn() });
      if (prop === "fillText")
        return (s: string, x: number, y: number) => {
          const w = measure(s);
          const start = t.textAlign === "right" ? x - w : t.textAlign === "center" ? x - w / 2 : x;
          drawn.push({ text: s, start, end: start + w, y, size: sizeOf() });
        };
      return prop in t ? t[prop] : () => {};
    },
    set(t, prop: string, value) {
      t[prop] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn };
}

describe("곡 줄 아랫줄", () => {
  const long: PlayRow = { ...rowA, part: "GUITAR", tier: 6.1, pattern: "복합(단일)" };
  const cases: [string, PlayRow][] = [
    ["달성률 상승", long],
    ["첫 기록", { ...long, startRate: null, rateDelta: null, status: "first" }],
    ["MAX · EXC", { ...long, endRate: 100, endFullCombo: true, rateDelta: 12.5 }],
    ["단계 상승", { ...long, startRate: 98, endRate: 98, endFullCombo: true, rateDelta: 0 }],
  ];
  for (const [lang, t] of [["ko", koT], ["ja", jaT]] as const) {
    it.each(cases)(`왼쪽 글자가 오른쪽 묶음의 시작점을 넘지 않는다: %s (${lang})`, (_, row) => {
      const model = buildShareModel({ settlement: { ...settlement, rows: [row] }, options: defaultShareOptions(false), nickname: null, t });
      const { ctx, drawn } = measuringCtx();
      drawShareCard(ctx, model, { sans: "sans", num: "num" });
      const y = model.rows[0].y;
      const from = drawn.find((d) => d.text === model.rows[0].fromText && d.y === y + 62);
      const left = drawn.filter((d) => d.y === y + 60);
      expect(left).toHaveLength(2);
      expect(from).toBeDefined();
      expect(left[1].text.startsWith(" MAS")).toBe(true);
      expect(left[1].end).toBeLessThanOrEqual((from?.start ?? 0) - SHARE_ROW_TEXT_GAP);
    });
  }
});

describe("티어 줄", () => {
  const draw = (from: string, to: string, t: typeof koT) => {
    const s = { ...settlement, startTier: tier("RAINBOW_GRADIENT", from, 8000), endTier: tier("IRIDESCENT", to, 9000) };
    const model = buildShareModel({ settlement: s, options: defaultShareOptions(false), nickname: null, t });
    const { ctx, drawn } = measuringCtx();
    drawShareCard(ctx, model, { sans: "sans", num: "num" });
    return { model, line: drawn.find((d) => d.text === model.tierUp?.text) };
  };

  it.each([["ko", koT], ["ja", jaT]] as const)("긴 이름은 글자를 줄여 오른쪽 여백(764) 안에 둔다 (%s)", (_, t) => {
    const { line } = draw("Rainbow Gradient", "Iridescent", t);
    expect(line).toBeDefined();
    expect(line?.size).toBeLessThan(20);
    expect(line?.end).toBeLessThanOrEqual(764);
  });

  it("가장 작은 글자로도 넘치면 글자를 뺀다(칩은 남는다)", () => {
    expect(draw("Very Long Tier Name Gradient", "Another Very Long Tier Name", koT).line).toBeUndefined();
  });
});

describe("renderShareCard", () => {
  afterEach(() => vi.restoreAllMocks());

  it("캔버스는 논리 크기의 2배(폭 1600)이고 2배율로 그린다", async () => {
    const { ctx, calls } = fakeCtx();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
    const model = buildShareModel({ settlement, options: defaultShareOptions(false), nickname: null, t: koT });
    const canvas = await renderShareCard(model);
    // 승급 + 1곡의 논리 높이는 462
    expect([canvas.width, canvas.height]).toEqual([1600, 924]);
    expect(calls.scale).toEqual([[2, 2]]);
  });
});
