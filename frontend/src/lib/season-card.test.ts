import { describe, expect, it, vi } from "vitest";
import { seasonItem, seasonRating } from "@/components/season/season-test-data";
import { jaT } from "@/i18n/ja-translator";
import { koT } from "@/i18n/ko-translator";
import type { NextSeasonGroupKey, NextSeasonRatingResponse } from "@/lib/next-season";
import { CARD_FRAME, PART_TEXT_COLORS, STAGE_COLORS, TIER_STYLES } from "@/lib/rating-card";
import { JACKET_COLOR, TEXT } from "@/lib/rating-card-draw";
import { buildSeasonCardModel, JACKET_SOURCE, SEASON_CARD, seasonCardLayouts, type SeasonCardModel, seasonCardStyle, type SeasonCardStyle, type SeasonCardTile } from "@/lib/season-card";
import { drawSeasonCard, JACKET_SHADE } from "@/lib/season-card-draw";
import { TIER_CHIPS } from "@/lib/tier-chip";

const NOW = new Date("2026-12-28T15:30:00Z"); // 서울은 12-29
const PATTERNS: Record<NextSeasonGroupKey, string[]> = { SINGLE: ["단일"], COMPOSITE_SINGLE: ["복합(단일)"], OTHER: ["복합", "이중", "삼중"] };
const STYLES = Object.keys(SEASON_CARD) as SeasonCardStyle[];
const LONG = "아주 긴 곡 이름이 들어가는 샘플 곡 夜明けのテスト曲 ~Long Version~ and more and more";

function rating(single: number, composite: number, other: number, next: Partial<NextSeasonRatingResponse["next"]> = {}): NextSeasonRatingResponse {
  const base = seasonRating();
  const counts = { SINGLE: single, COMPOSITE_SINGLE: composite, OTHER: other };
  return {
    ...base,
    next: { ...base.next, chartCount: single + composite + other, ...next },
    groups: base.groups.map((group) => ({
      ...group,
      score: counts[group.key] === 0 ? 0 : group.score,
      items: Array.from({ length: counts[group.key] }, (_, i) =>
        seasonItem({ rank: i + 1, songId: i, songDifficultyId: i, title: i % 3 === 1 ? LONG : `Song ${i}`, part: i % 2 ? "BASS" : "GUITAR", pattern: PATTERNS[group.key][i % PATTERNS[group.key].length], score: 270 - i * 6 }),
      ),
    })),
  };
}
const build = (style: SeasonCardStyle, data = rating(15, 10, 25), t = koT, jacket = true) =>
  buildSeasonCardModel(style, data, t, { nickname: "sample", now: NOW, ...(jacket ? { jacketUrlOf: (id: number) => (id % 2 ? null : `/jackets/${id}.webp`) } : {}) });
const tiles = (m: SeasonCardModel) => m.sections.flatMap((s) => s.tiles);
const section = (m: SeasonCardModel, key: NextSeasonGroupKey) => m.sections.find((s) => s.key === key)!;
const end = (list: SeasonCardTile[]) => Math.max(...list.map((tile) => tile.y + tile.h));

/** 칸끼리, 그리고 칸과 머리·아래 문구가 겹치지 않고 안쪽 영역을 넘지 않는다 */
function expectNoOverlap(m: SeasonCardModel): void {
  const all = tiles(m);
  for (const [i, a] of all.entries()) {
    expect(a.x).toBeGreaterThanOrEqual(m.contentX - 0.001);
    expect(a.x + a.w).toBeLessThanOrEqual(m.contentX + m.contentW + 0.001);
    expect(a.y).toBeGreaterThan(Math.max(...m.parts.map((p) => p.y + p.h)));
    expect(a.y + a.h).toBeLessThan(m.height - CARD_FRAME - 40);
    for (const b of all.slice(i + 1)) {
      const apart = a.x + a.w <= b.x + 0.001 || b.x + b.w <= a.x + 0.001 || a.y + a.h <= b.y + 0.001 || b.y + b.h <= a.y + 0.001;
      expect(apart, `${a.title} / ${b.title}`).toBe(true);
    }
  }
}

describe("50곡 카드의 배치 (D133)", () => {
  it("가로: 두 판이 5×5이고 왼쪽은 단일 15(3줄) + 복합(단일) 10(2줄), 끝 높이가 같다", () => {
    const m = build("jacket-landscape");
    expect(m.width).toBe(1920);
    expect(m.sections.map((s) => [s.key, s.title, s.tiles.length])).toEqual([
      ["SINGLE", "단일 15곡", 15],
      ["COMPOSITE_SINGLE", "복합(단일) 10곡", 10],
      ["OTHER", "복합·이중·삼중 25곡", 25],
    ]);
    const first = section(m, "SINGLE").tiles;
    // 직접 계산: 안쪽 폭 1800, 판 (1800 − 36) / 2 = 882, 칸 (882 − 4 × 9) / 5 = 169.2
    expect(first[0].x).toBe(60);
    expect(first[0].w).toBeCloseTo(169.2, 5);
    expect(first[5].x).toBe(60);
    expect(first[5].y - first[0].y).toBe(166 + 9);
    const rowsOf = (key: NextSeasonGroupKey) => new Set(section(m, key).tiles.map((tile) => tile.y)).size;
    expect([rowsOf("SINGLE"), rowsOf("COMPOSITE_SINGLE"), rowsOf("OTHER")]).toEqual([3, 2, 5]);
    expect(section(m, "OTHER").tiles[0].x).toBe(60 + 882 + 36);
    expect(section(m, "OTHER").tiles[0].y).toBe(first[0].y);
    expect(end(section(m, "OTHER").tiles)).toBeCloseTo(end(section(m, "COMPOSITE_SINGLE").tiles), 5);
    // 오른쪽 칸은 제목 하나만큼만 높다: (39 + 20 − 9) / 5 = 10
    expect(section(m, "OTHER").tiles[0].h).toBeCloseTo(176, 5);
    expectNoOverlap(m);
  });

  it("세로: 좌우 25줄이고 두 칸이 목록 위에 같은 폭으로 있다. 오른쪽 목록은 따로 제목이 없다", () => {
    const m = build("list-portrait");
    expect(m.width).toBe(1080);
    expect(m.sections.map((s) => s.title)).toEqual(["단일 15곡", "복합(단일) 10곡", null]);
    const [left, right] = m.parts;
    expect([left.x, left.w]).toEqual([60, 472]);
    expect([right.x, right.w]).toEqual([section(m, "OTHER").x, section(m, "OTHER").w]);
    expect(section(m, "SINGLE").tiles[1].y - section(m, "SINGLE").tiles[0].y).toBe(54 + 5);
    expect(end(section(m, "OTHER").tiles)).toBeCloseTo(end(section(m, "COMPOSITE_SINGLE").tiles), 5);
    expect(section(m, "OTHER").tiles[0].h).toBeLessThan(57);
    expectNoOverlap(m);
  });

  it("디자인과 방향: 목록은 세로만 있고, 고른 방향과 상관없이 세로로 그린다", () => {
    expect(seasonCardLayouts("list")).toEqual(["portrait"]);
    expect(seasonCardLayouts("basic")).toEqual(["landscape", "portrait"]);
    expect(seasonCardStyle("list", "landscape")).toBe("list-portrait");
    expect(seasonCardStyle("jacket", "portrait")).toBe("jacket-portrait");
    for (const style of STYLES) expect(`${build(style).design}-${build(style).layout}`).toBe(style);
  });

  // 직접 계산: 첫 칸의 y = 안쪽 위 46 + 머리(211 또는 150) + 제목 39
  it.each([
    // 칸 폭 (960 − 36) / 5, 줄 수 3·2·5
    ["jacket-portrait", 1080, 5, 184.8, 178, 296, 2354],
    // 칸 폭 (1800 − 40) / 5, 줄 수 3·2·5
    ["basic-landscape", 1920, 5, 352, 84, 235, 1350],
    // 칸 폭 (960 − 10) / 2, 줄 수 8·5·13
    ["basic-portrait", 1080, 2, 475, 84, 296, 2915],
  ] as const)("%s: 단일 → 복합(단일) → 복합·이중·삼중을 위에서 아래로 쌓고 구역마다 제목이 있다", (style, width, cols, w, h, top, height) => {
    const m = build(style);
    expect([m.width, m.height]).toEqual([width, height]);
    expect(m.sections.map((s) => s.title)).toEqual(["단일 15곡", "복합(단일) 10곡", "복합·이중·삼중 25곡"]);
    const first = m.sections[0].tiles;
    expect(first[0]).toMatchObject({ x: 60, y: top, h });
    expect(first[0].w).toBeCloseTo(w, 5);
    expect(first[cols - 1].y).toBe(top);
    expect(first[cols]).toMatchObject({ x: 60, y: top + h + SEASON_CARD[style].itemGap });
    for (const [i, s] of m.sections.entries()) {
      expect(s.x).toBe(60);
      if (i > 0) expect(s.y).toBeGreaterThan(end(m.sections[i - 1].tiles));
    }
    // 휴대폰 캔버스 한도(iOS Safari 한 변 4096, 넓이 16,777,216) 안이다
    expect(Math.max(m.width, m.height)).toBeLessThanOrEqual(4096);
    expectNoOverlap(m);
  });

  it("기본 디자인의 타일은 지금 시즌처럼 파트를 다 적고 모든 곡에 속성을 적으며, 재킷을 끄면 재킷 칸이 없다", () => {
    for (const style of ["basic-landscape", "basic-portrait"] as const) {
      expect(build(style).sections.map((s) => [s.tiles[0].partText, s.tiles[0].patternText])).toEqual([["Guitar", "단일"], ["Guitar", "복합(단일)"], ["Guitar", "복합"]]);
      expect(tiles(build(style, undefined, koT, false)).every((tile) => !tile.jacket)).toBe(true);
      expect(draw(build(style, undefined, koT, false)).plain).toHaveLength(0);
    }
    expect(section(build("jacket-portrait"), "OTHER").tiles[0]).toMatchObject({ partText: "G", patternText: "복합" });
  });

  it.each([
    [15, 8, 25], [7, 2, 8], [1, 0, 12], [15, 10, 1], [0, 10, 25], [1, 1, 1], [0, 0, 6], [3, 0, 0], [0, 1, 0],
  ])("덜 찬 목록(%i/%i/%i): 있는 곡만 그리고 칸을 늘리지 않으며 빈 구역은 제목도 없다", (a, b, c) => {
    for (const style of STYLES) {
      const m = build(style, rating(a, b, c));
      expect(tiles(m)).toHaveLength(a + b + c);
      expect(m.sections).toHaveLength([a, b, c].filter(Boolean).length);
      for (const tile of tiles(m)) expect(tile.h).toBe(SEASON_CARD[style].itemH);
      expectNoOverlap(m);
      expect(m.height).toBeLessThanOrEqual(build(style).height);
      // 카드 높이는 더 긴 쪽에 맞춘다
      expect(m.height).toBe(end(tiles(m)) + SEASON_CARD[style].footH + CARD_FRAME);
    }
  });

  it("한쪽이 비면 다른 쪽이 전체 폭을 쓰고, 두 칸은 0.00과 함께 그대로 있다", () => {
    const land = build("jacket-landscape", rating(0, 0, 11));
    expect(land.parts.map((p) => [p.countText, p.sumText])).toEqual([["0곡", "0.00"], ["11곡", "5120.66"]]);
    expect(land.sections[0].tiles[9].y).toBe(land.sections[0].tiles[0].y);
    expect(land.sections[0].tiles[10].y).toBeGreaterThan(land.sections[0].tiles[0].y);
    const port = build("list-portrait", rating(0, 0, 11));
    expect(port.sections[0].tiles[0].w).toBe(960);
    // 두 칸 아래에 목록이 하나뿐이면 어느 칸의 목록인지 제목으로 적는다
    expect(port.sections[0].title).toBe("복합·이중·삼중 11곡");
  });

  it("재킷 타일은 원본(200px)보다 크지 않다", () => {
    for (const data of [rating(15, 10, 25), rating(0, 0, 25), rating(15, 10, 0)]) {
      for (const tile of [...tiles(build("jacket-landscape", data)), ...tiles(build("jacket-portrait", data))]) expect(Math.max(tile.w, tile.h)).toBeLessThanOrEqual(JACKET_SOURCE);
    }
  });

  it("재킷을 켜고 꺼도 배치는 같고 주소만 다르다", () => {
    const box = (m: SeasonCardModel) => tiles(m).map(({ x, y, w, h }) => [x, y, w, h]);
    const [on, off] = [build("jacket-landscape"), build("jacket-landscape", undefined, koT, false)];
    expect(box(on)).toEqual(box(off));
    expect(tiles(on)[0].jacketUrl).toBe("/jackets/0.webp");
    expect(tiles(off).every((tile) => tile.jacketUrl === null)).toBe(true);
  });
});

describe("50곡 카드의 글자와 색", () => {
  it("두 칸의 합산, 총점, 단계 개수, 날짜", () => {
    const m = build("jacket-landscape");
    expect(m.parts.map((p) => [p.label, p.countText, p.sumText])).toEqual([
      ["단일·복합(단일)", "25곡", "5060.90"],
      ["복합·이중·삼중", "25곡", "5120.66"],
    ]);
    expect(m.header.totalText).toBe("10181.56");
    expect(m.header.counts.map((c) => [c.label, c.count])).toEqual([["EXC", 0], ["FC", 0], ["SS", 0], ["S+", 0], ["S", 50]]);
    expect(m.footerLeft).toBe("비공식 팬 프로젝트 · KONAMI와 무관");
    expect(m.footerRight).toMatch(/ · 2026\.12\.29$/);
  });

  it("일본어", () => {
    const m = build("list-portrait", undefined, jaT);
    expect(m.parts.map((p) => `${p.label} ${p.countText}`)).toEqual(["単色・複合(単色) 25曲", "複合・二色・三色 25曲"]);
    expect(build("jacket-landscape", undefined, jaT).sections.map((s) => s.title)).toEqual(["単色 15曲", "複合(単色) 10曲", "複合・二色・三色 25曲"]);
    expect(section(m, "OTHER").tiles.slice(0, 3).map((tile) => tile.patternText)).toEqual(["複合", "二色", "三色"]);
  });

  it("속성은 복합·이중·삼중 구역에만 적고, 가로의 파트는 한 글자다", () => {
    const land = build("jacket-landscape");
    expect(land.sections[0].tiles.concat(land.sections[1].tiles).every((tile) => tile.patternText === "")).toBe(true);
    expect(section(land, "OTHER").tiles.slice(0, 3).map((tile) => [tile.partText, tile.patternText])).toEqual([["G", "복합"], ["B", "이중"], ["G", "삼중"]]);
    expect(section(build("list-portrait"), "OTHER").tiles[1].partText).toBe("Bass");
    expect(section(land, "OTHER").tiles[0].tierText).toBe("6.0");
  });

  it("곡 점수 색의 경계는 티어 최소 점수 ÷ 50이다", () => {
    // Bronze 7000 ÷ 50 = 140, 6 Fingers 10000 ÷ 50 = 200, HSB 11500 ÷ 50 = 230
    const scores = [230, 229.99, 200, 199.99, 140, 139.99];
    const data = rating(6, 0, 0);
    data.groups[0].items.forEach((item, i) => (item.score = scores[i]));
    for (const style of STYLES) {
      expect(tiles(build(style, data)).map((tile) => tile.tier)).toEqual(
        ["HSB", "ALIEN", "SIX_FINGERS", "IRIDESCENT", "BRONZE", "RED_GRADIENT"].map((key) => TIER_STYLES[key]),
      );
    }
  });

  it("티어 구간표가 비어 있으면(null) 칩 없이 그린다", () => {
    const m = build("jacket-landscape", rating(1, 0, 0, { tier: null }));
    expect(m.header.tierChip).toBeNull();
    expect(draw(m).drawn.map((d) => d.text)).toContain("Song 0");
  });
});

interface Drawn { text: string; left: number; right: number; y: number; size: number }

/** 글자 폭을 크기에 비례해 재는 가짜 캔버스로 그리고, 그린 글자의 좌우 끝과 재킷·단색 칸 호출을 돌려준다 */
function draw(m: SeasonCardModel, images = new Map<string, HTMLImageElement>()) {
  const drawn: Drawn[] = [];
  const jackets: number[][] = [];
  const plain: number[][] = [];
  const strokes = vi.fn();
  const state: Record<string, unknown> = {};
  const size = () => Number(/(\d+)px/.exec(String(state.font))?.[1]);
  const measure = (s: string) => Array.from(s).reduce((sum, ch) => sum + (ch.charCodeAt(0) > 0x2fff ? size() : size() * 0.6), 0);
  const ctx = new Proxy(state, {
    get(target, prop: string) {
      if (prop === "measureText") return (s: string) => ({ width: measure(s) });
      if (prop === "createLinearGradient") return () => ({ addColorStop: vi.fn() });
      if (prop === "stroke") return strokes;
      if (prop === "drawImage") return (...args: number[]) => jackets.push(args.slice(1));
      if (prop === "fillRect") return (...args: number[]) => target.fillStyle === JACKET_COLOR && plain.push(args);
      if (prop === "fillText") {
        return (value: string, x: number, y: number) => {
          const w = measure(value);
          const left = target.textAlign === "right" ? x - w : target.textAlign === "center" ? x - w / 2 : x;
          drawn.push({ text: value, left, right: left + w, y, size: size() });
        };
      }
      return prop in target ? target[prop] : () => {};
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  drawSeasonCard(ctx, m, { sans: "sans", num: "num" }, images);
  return { drawn, jackets, plain, strokes };
}

describe("50곡 카드 그리기", () => {
  const cases = STYLES.flatMap((style) => [[`${style} ko`, style, koT], [`${style} ja`, style, jaT]] as const);

  it.each(cases)("%s: 한 칸 안의 글자가 서로 겹치지 않고 칸을 넘지 않는다", (_name, style, t) => {
    const m = build(style, undefined, t);
    const { drawn } = draw(m);
    for (const tile of tiles(m)) {
      const mine = drawn.filter((d) => d.left >= tile.x && d.left < tile.x + tile.w && d.y > tile.y && d.y <= tile.y + tile.h);
      expect(mine.length).toBeGreaterThanOrEqual(7);
      for (const [i, a] of mine.entries()) {
        expect(a.right, a.text).toBeLessThanOrEqual(tile.x + tile.w + 0.001);
        for (const b of mine.slice(i + 1)) {
          // 글자 높이는 기준선 위 0.72em으로 본다
          const sameLine = a.y - a.size * 0.72 < b.y && b.y - b.size * 0.72 < a.y;
          if (sameLine) expect(a.right <= b.left + 0.001 || b.right <= a.left + 0.001, `${a.text} / ${b.text}`).toBe(true);
        }
      }
    }
    expect(drawn.some((d) => d.text.endsWith("…") && LONG.startsWith(d.text.slice(0, -1)))).toBe(true);
  });

  it.each(STYLES)("%s: 단계 글자와 달성률의 위치가 모든 단계에서 같다", (style) => {
    const data = rating(8, 0, 0);
    const stages = ["EXC", "FC", "SS", "S+", "S", "A", "B", "C"] as const;
    data.groups[0].items.forEach((item, i) => Object.assign(item, { title: `Song ${i}`, stage: stages[i], achievementRate: i === 0 ? 100 : 97.5 - i * 5 }));
    const m = build(style, data);
    const { drawn } = draw(m);
    const places = tiles(m).map((tile) => {
      const inTile = (value: string) => drawn.find((d) => d.text === value && d.left >= tile.x && d.right <= tile.x + tile.w && d.y > tile.y && d.y <= tile.y + tile.h)!;
      const [stage, rate] = [inTile(tile.stageText), inTile(tile.rateText)];
      const center = (d: Drawn) => (d.left + d.right) / 2 - tile.x;
      // 재킷은 단계 아래에 달성률을 가운데로 쌓고, 목록·기본은 단계 왼쪽에 달성률의 오른쪽 끝을 맞춘다
      return { stage: center(stage), rate: style.startsWith("jacket") ? center(rate) : rate.right - tile.x };
    });
    expect(places).toHaveLength(8);
    for (const place of places) {
      expect(place.stage).toBeCloseTo(places[0].stage, 5);
      expect(place.rate).toBeCloseTo(places[0].rate, 5);
    }
    if (style.startsWith("jacket")) expect(places[0].stage).toBeCloseTo(places[0].rate, 5);
  });

  it.each(cases)("%s: 긴 닉네임은 줄여서 머리의 다른 글자와 겹치지 않는다", (_name, style, t) => {
    const data = rating(15, 10, 25, { totalScore: 11999.99 });
    const m = buildSeasonCardModel(style, data, t, { nickname: "ながいニックネームのひとながいニックネーム", now: NOW });
    const { drawn } = draw(m);
    const head = drawn.filter((d) => d.y < m.sections[0].y);
    const name = head.find((d) => d.text.startsWith("ながい"))!;
    expect(name.text.endsWith("…")).toBe(true);
    const chip = head.find((d) => d.text === "6 Fingers")!;
    const total = head.find((d) => d.text === "11999.99")!;
    expect(name.right).toBeLessThan(chip.left);
    expect(chip.right).toBeLessThan(m.layout === "landscape" ? m.parts[0].x : total.left);
  });

  it("닉네임을 끄면 이름을 그리지 않고 칩이 왼쪽 끝에 온다", () => {
    const m = buildSeasonCardModel("jacket-landscape", rating(1, 0, 1), koT, { nickname: null, now: NOW });
    const { drawn, strokes } = draw(m);
    expect(drawn.map((d) => d.text)).not.toContain("sample");
    expect(drawn.find((d) => d.text === "6 Fingers")!.left).toBeLessThan(m.contentX + 193);
    expect(strokes).toHaveBeenCalledTimes(TIER_CHIPS.SIX_FINGERS.border ? 2 : 1);
  });

  it("불러온 재킷만 이미지로, 없거나 못 불러온 곡과 재킷을 끈 카드는 단색 칸으로 그린다", () => {
    const img = { naturalWidth: 200, naturalHeight: 200 } as HTMLImageElement;
    // 짝수 곡만 주소가 있고 그중 0번만 불러왔다(세 구역에 한 번씩)
    const some = draw(build("jacket-landscape"), new Map([["/jackets/0.webp", img]]));
    expect(some.jackets).toHaveLength(3);
    expect(some.plain).toHaveLength(47);
    // 비율을 지킨다: 잘라 낸 원본과 칸의 가로세로 비가 같고, 원본을 벗어나지 않는다
    for (const [sx, sy, sw, sh, , , w, h] of some.jackets) {
      expect(sw / sh).toBeCloseTo(w / h, 5);
      expect(sx + sw).toBeLessThanOrEqual(200.001);
      expect(sy + sh).toBeLessThanOrEqual(200.001);
    }
    const off = draw(build("list-portrait", undefined, koT, false), new Map([["/jackets/0.webp", img]]));
    expect(off.jackets).toHaveLength(0);
    expect(off.plain).toHaveLength(50);
  });

  it("레이팅 막대와 비율 막대가 없다: 다음 티어까지 남은 점수도 그리지 않는다", () => {
    for (const style of STYLES) {
      expect(draw(build(style)).drawn.some((d) => d.text.includes("까지") || d.text.includes("Mutant"))).toBe(false);
    }
  });
});

describe("흰 재킷 위의 글자 대비", () => {
  const channel = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  const lum = ([r, g, b]: number[]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const contrast = (a: number[], b: number[]) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const over = (alpha: number, under: number[]) => [10, 12, 18].map((c, i) => c * alpha + under[i] * (1 - alpha));
  const shadeAt = (at: number) => {
    const next = JACKET_SHADE.findIndex(([stop]) => stop >= at);
    const [[a, from], [b, to]] = [JACKET_SHADE[Math.max(next - 1, 0)], JACKET_SHADE[next]];
    return b === a ? to : from + ((to - from) * (at - a)) / (b - a);
  };
  const WHITE = [255, 255, 255];

  it("곡명과 달성률은 4.5 이상이다 (글자의 가장 위쪽, 가장 옅은 곳 기준)", () => {
    for (const h of [166, 176, 178]) {
      expect(contrast(rgb(TEXT), over(shadeAt((h - 56 - 13) / h), WHITE))).toBeGreaterThanOrEqual(4.5);
      const rate = over(shadeAt((h - 15 - 11) / h), WHITE);
      for (const [stage, color] of Object.entries(STAGE_COLORS)) expect(contrast(rgb(color), rate), stage).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("위쪽 파트·난이도 글자도 4.5 이상이다", () => {
    const tag = over(0.8, WHITE); // 뒤의 그라데이션은 더 어둡게만 만든다
    for (const color of [TEXT, PART_TEXT_COLORS.GUITAR, PART_TEXT_COLORS.BASS]) expect(contrast(rgb(color), tag)).toBeGreaterThanOrEqual(4.5);
  });

  it("점수(큰 글자)의 가장 어두운 티어 색도 3 이상이다", () => {
    const bg = over(shadeAt((166 - 20 - 21) / 166), WHITE);
    for (const [key, style] of Object.entries(TIER_STYLES)) {
      for (const color of style.stops) expect(contrast(rgb(color), bg), `${key} ${color}`).toBeGreaterThanOrEqual(3);
    }
  });
});
