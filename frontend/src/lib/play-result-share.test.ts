import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { jaT } from "@/i18n/ja-translator";
import { koT } from "@/i18n/ko-translator";
import type { PlayerTierResponse } from "@/lib/api-types";
import type { PlayRow, PlaySettlement } from "@/lib/play-result";
import {
  buildShareModel,
  buildShareText,
  defaultShareOptions,
  deltaText,
  limitRows,
  selectShareRows,
  SHARE_MAX_ROWS,
  shareFileName,
  type ShareOptions,
  seoulStamp,
} from "@/lib/play-result-share";
import { SHARE_GAIN } from "@/lib/play-result-share-draw";

const SILVER: PlayerTierResponse = { key: "SILVER", displayName: "Silver", minScore: 8000, nextDisplayName: "Gold", nextMinScore: 9000 };
const GOLD: PlayerTierResponse = { key: "GOLD", displayName: "Gold", minScore: 9000, nextDisplayName: "Rainbow", nextMinScore: 10000 };

function row(id: number, patch: Partial<PlayRow> = {}): PlayRow {
  return {
    chartId: id, songId: id * 10, title: `Song${id}`, part: "GUITAR", difficulty: "MASTER", level: 9.45, tier: 5.7, pattern: "단일", rated: true,
    startRate: 87.5, startFullCombo: false, endRate: 95.1, endFullCombo: false, rateDelta: 7.6, status: "improved", ratingDelta: 7.02, entered: false,
    ...patch,
  };
}

// 변한 곡 2 + 레이팅 변화 0인 갱신 1 + 레이팅 제외 1 + 변화 없음 1
const rows: PlayRow[] = [
  row(1, { entered: true }),
  row(2, { startRate: null, endRate: 90, rateDelta: null, status: "first", ratingDelta: 3.5 }),
  row(3, { startRate: 70, endRate: 75, rateDelta: 5, ratingDelta: null, rated: false, tier: null, pattern: null }),
  row(4, { startRate: 80, endRate: 81, rateDelta: 1, ratingDelta: 0 }),
  row(5, { startRate: 90, endRate: 90, rateDelta: 0, status: "unchanged", ratingDelta: 0 }),
];

function settlement(patch: Partial<PlaySettlement> = {}): PlaySettlement {
  return {
    version: 1,
    // 2026-12-22T12:30:00Z = 서울 21:30
    startedAt: Date.parse("2026-12-22T12:30:00Z"),
    endedAt: Date.parse("2026-12-22T13:22:00Z"),
    startTotal: 9864.14, endTotal: 9876.54, delta: 12.4, startTier: GOLD, endTier: GOLD, improvedCount: 4, enteredCount: 1, rows,
    ...patch,
  };
}

const opts = (patch: Partial<ShareOptions> = {}): ShareOptions => ({ ...defaultShareOptions(true), ...patch });

describe("범위별 곡 목록", () => {
  it("기본값은 레이팅이 변한 곡만이고, 이전 선택은 기억하지 않는다", () => {
    expect(defaultShareOptions(true)).toEqual({ scope: "changed", nickname: true, songInfo: true, jacket: true });
    expect(defaultShareOptions(false).jacket).toBe(false); // 재킷 스위치 기본값은 개인 설정을 따른다
  });

  it("레이팅이 변한 곡만: 증감이 0이 아닌 곡만(제외·목록 밖·변화 없음은 빠진다)", () => {
    expect(selectShareRows({ rows }, "changed").map((r) => r.chartId)).toEqual([1, 2]);
  });

  it("갱신한 곡 전체: 목록에 못 든 곡과 레이팅 제외 곡도 들어가고 변화 없음은 빠진다", () => {
    expect(selectShareRows({ rows }, "all").map((r) => r.chartId)).toEqual([1, 2, 3, 4]);
  });

  it("전체에서 레이팅이 해당 없는 곡은 `제외`, 상승 0인 곡은 0.00으로 쓴다", () => {
    const model = buildShareModel({ settlement: settlement(), options: opts({ scope: "all" }), nickname: null, t: koT });
    expect(model.rows.map((r) => r.ratingText)).toEqual(["+7.02", "+3.50", "제외", "0.00"]);
    expect(model.rows[2].ratingExcluded).toBe(true);
  });
});

describe("스위치별 줄 내용", () => {
  it("곡 정보를 켜면 곡명·파트·난이도·서열표·속성이 들어간다", () => {
    const [first] = buildShareModel({ settlement: settlement(), options: opts(), nickname: null, t: koT }).rows;
    expect(first.label).toBe("Song1");
    expect(first.partText).toBe("Guitar");
    expect(first.chartText).toBe("MAS 9.45 · 서열표 5.7 · 단일");
    expect(first.fromText).toBe("87.50");
    expect(first.toText).toBe("95.10");
    expect(first.stageText).toBe("SS");
    expect(first.changeText).toBe("▲ +7.60%");
    expect(first.entered).toBe(true);
  });

  it("곡 정보를 끄면 곡명·서열표 정보 없이 `곡 1` 번호와 숫자만 남는다", () => {
    const model = buildShareModel({ settlement: settlement(), options: opts({ songInfo: false }), nickname: null, t: koT });
    expect(model.rows.map((r) => r.label)).toEqual(["곡 1", "곡 2"]);
    expect(model.rows.map((r) => r.initial)).toEqual(["1", "2"]);
    for (const r of model.rows) {
      expect(r.partText).toBeNull();
      expect(r.chartText).toBeNull();
    }
    expect(model.rows[0].changeText).toBe("▲ +7.60%");
    expect(model.rows[0].ratingText).toBe("+7.02");
  });

  it("첫 기록은 `첫 기록 → 90.00`이고 달성률 변화 글자는 비어 있다", () => {
    const second = buildShareModel({ settlement: settlement(), options: opts(), nickname: null, t: koT }).rows[1];
    expect(second.fromText).toBe("첫 기록");
    expect(second.fromIsRate).toBe(false);
    expect(second.changeText).toBe("");
  });

  it("같은 달성률에서 풀콤보만 달성하면 `단계 상승`", () => {
    const fc = row(6, { startRate: 98, endRate: 98, endFullCombo: true, rateDelta: 0, ratingDelta: 1 });
    const model = buildShareModel({ settlement: settlement({ rows: [fc] }), options: opts(), nickname: null, t: koT });
    expect(model.rows[0].changeText).toBe("단계 상승");
    expect(model.rows[0].stageText).toBe("FC");
  });

  it("닉네임은 스위치가 켜졌고 값이 있을 때만 모델에 들어간다", () => {
    const build = (nickname: boolean, name: string | null) => buildShareModel({ settlement: settlement(), options: opts({ nickname }), nickname: name, t: koT }).nickname;
    expect(build(true, "heavy")).toBe("heavy");
    expect(build(false, "heavy")).toBeNull();
    expect(build(true, null)).toBeNull();
  });

  it("재킷은 사이트 설정(주소 함수) + 스위치 + 곡 정보가 모두 켜졌을 때만 주소가 들어간다", () => {
    const urlOf = (songId: number) => `/jackets/${songId}.webp`;
    const jackets = (o: Partial<ShareOptions>, fn: typeof urlOf | undefined) =>
      buildShareModel({ settlement: settlement(), options: opts(o), nickname: null, jacketUrlOf: fn, t: koT }).rows.map((r) => r.jacketUrl);
    expect(jackets({}, urlOf)).toEqual(["/jackets/10.webp", "/jackets/20.webp"]);
    expect(jackets({ jacket: false }, urlOf)).toEqual([null, null]);
    expect(jackets({ songInfo: false }, urlOf)).toEqual([null, null]);
    expect(jackets({}, undefined)).toEqual([null, null]);
  });
});

describe("줄 수 제한과 빈 범위", () => {
  const many = Array.from({ length: 13 }, (_, i) => row(i + 1));

  it("최대 10줄까지 그리고 나머지는 `외 3곡`", () => {
    expect(SHARE_MAX_ROWS).toBe(10);
    expect(limitRows(many)).toMatchObject({ hidden: 3 });
    const model = buildShareModel({ settlement: settlement({ rows: many }), options: opts(), nickname: null, t: koT });
    expect(model.rows).toHaveLength(10);
    expect(model.moreText).toBe("외 3곡");
    expect(model.moreY).toBeGreaterThan(model.rows[9].y);
  });

  it("정확히 10곡이면 `외 N곡`이 없다", () => {
    const model = buildShareModel({ settlement: settlement({ rows: many.slice(0, 10) }), options: opts(), nickname: null, t: koT });
    expect(model.moreText).toBeNull();
  });

  it("한 곡도 없는 범위는 빈 카드 대신 안내 줄을 넣는다", () => {
    const model = buildShareModel({ settlement: settlement({ rows: [rows[2]] }), options: opts({ scope: "changed" }), nickname: null, t: koT });
    expect(model.rows).toHaveLength(0);
    expect(model.emptyText).toBe("해당하는 곡이 없습니다.");
  });
});

describe("이미지 크기", () => {
  // 직접 계산한 값: 줄 끝 = 시작 y + 줄 수 × 78 - 6
  // 구분선 = 끝 + 26, 바닥글 = 구분선 + 34, 높이 = 바닥글 + 24. `외 N곡`은 46을 더 쓴다
  const songs = (n: number) => Array.from({ length: n }, (_, i) => row(i + 1));
  const build = (n: number, up = false) =>
    buildShareModel({ settlement: settlement({ rows: songs(n), ...(up ? { startTier: SILVER } : {}) }), options: opts(), nickname: null, t: koT });

  it.each([
    // [곡 수, 승급, 첫 줄 y, 마지막 줄 y, 구분선, 바닥글, 높이]
    [1, false, 256, 256, 354, 388, 412],
    [2, false, 256, 334, 432, 466, 490],
    [10, false, 256, 958, 1056, 1090, 1114],
    [13, false, 256, 958, 1102, 1136, 1160],
    [1, true, 306, 306, 404, 438, 462],
    [13, true, 306, 1008, 1152, 1186, 1210],
  ])("%i곡(승급 %s)", (n, up, first, last, line, foot, height) => {
    const m = build(n, up);
    expect(m.width).toBe(800);
    expect(m.pad).toBe(36);
    expect(m.rows[0].y).toBe(first);
    expect(m.rows.at(-1)?.y).toBe(last);
    expect([m.footLineY, m.footTextY, m.height]).toEqual([line, foot, height]);
  });

  it("`외 N곡`은 마지막 줄 끝(1030)과 구분선(1102) 사이에 있다", () => {
    const m = build(13);
    expect(m.moreText).toBe("외 3곡");
    expect(m.moreY).toBe(1064);
  });

  it("곡이 없는 범위도 안내 한 줄 자리를 남긴다", () => {
    const m = build(0);
    expect(m.emptyText).not.toBeNull();
    expect([m.rowsTop, m.footLineY, m.height]).toEqual([256, 354, 412]);
  });
});

describe("머리글", () => {
  it("날짜는 플레이 하루가 아니라 시작 시각을 Asia/Seoul로 쓴다", () => {
    // 서울 2026-12-23 04:30은 플레이 하루로는 12-22지만 이미지에는 시작 시각 그대로 적는다
    const ms = Date.parse("2026-12-22T19:30:00Z");
    expect(seoulStamp(ms)).toEqual({ date: "2026-12-23", time: "04:30" });
    expect(shareFileName(ms)).toBe("srpfreaks-play-20261223.png");
    const model = buildShareModel({ settlement: settlement({ startedAt: ms, endedAt: ms + 52 * 60_000 }), options: opts(), nickname: null, t: koT });
    expect(model.dateLine).toBe("2026-12-23 (수) 04:30 · 52분 · 4곡");
  });

  it("총점 변화는 기호와 숫자를 한 글자열로 만든다", () => {
    expect(deltaText(12.4)).toBe("▲ +12.40");
    expect(deltaText(-1.25)).toBe("▼ -1.25");
    expect(deltaText(0)).toBe("± 0.00");
  });

  it("티어가 올랐을 때만 승급 줄이 있고, 줄 시작 위치가 내려간다", () => {
    const base = buildShareModel({ settlement: settlement(), options: opts(), nickname: null, t: koT });
    const up = buildShareModel({ settlement: settlement({ startTier: SILVER }), options: opts(), nickname: null, t: koT });
    expect(base.tierUp).toBeNull();
    expect(up.tierUp?.text).toBe("Silver → Gold 승급");
    expect(up.rowsTop).toBeGreaterThan(base.rowsTop);
    expect(up.totalsText).toBe("9,864.14 → 9,876.54");
  });

  it("아래 문구와 일본어 문구가 만들어진다", () => {
    const ko = buildShareModel({ settlement: settlement(), options: opts(), nickname: null, t: koT });
    expect(ko.footerLeft).toBe("비공식 팬 프로젝트 · KONAMI와 무관");
    const ja = buildShareModel({ settlement: settlement(), options: opts({ songInfo: false }), nickname: null, t: jaT });
    expect(ja.rows[0].label).toBe("曲 1");
    expect(ja.footerLeft).toContain("KONAMI");
  });
});

describe("글 복사", () => {
  it("첫 줄은 `플레이 결산 ▲ +12.40`, 곡별 한 줄, 맨 아래는 `비공식 팬 프로젝트`(해시태그 없음)", () => {
    const text = buildShareText({ settlement: settlement(), options: opts(), t: koT });
    expect(text.split("\n")).toEqual([
      "플레이 결산 ▲ +12.40",
      "Song1 (Guitar MAS 9.45 · 서열표 5.7 · 단일) 87.50 → 95.10 ▲ +7.60% · 레이팅 +7.02 · 상위 진입",
      "Song2 (Guitar MAS 9.45 · 서열표 5.7 · 단일) 첫 기록 → 90.00 · 레이팅 +3.50",
      "비공식 팬 프로젝트",
    ]);
    expect(text).not.toContain("#SRPFreaks");
  });

  it("곡 정보가 꺼져 있으면 곡명을 넣지 않는다", () => {
    const text = buildShareText({ settlement: settlement(), options: opts({ songInfo: false, scope: "all" }), t: koT });
    expect(text).not.toContain("Song");
    expect(text).not.toContain("서열표");
    expect(text).toContain("곡 1 87.50 → 95.10 ▲ +7.60% · 레이팅 +7.02 · 상위 진입");
    expect(text).toContain("곡 3 70.00 → 75.00 ▲ +5.00% · 레이팅 제외");
  });

  it("승급 줄, `외 N곡`, 빈 범위 안내", () => {
    const many = Array.from({ length: 12 }, (_, i) => row(i + 1));
    const lines = buildShareText({ settlement: settlement({ rows: many, startTier: SILVER }), options: opts(), t: koT }).split("\n");
    expect(lines[1]).toBe("Silver → Gold 승급");
    expect(lines).toContain("외 2곡");
    const empty = buildShareText({ settlement: settlement({ rows: [] }), options: opts(), t: koT });
    expect(empty).toContain("해당하는 곡이 없습니다.");
  });
});

describe("색", () => {
  it("늘어남 글자색은 globals.css 다크 테마의 --done-text와 같다", () => {
    const css = readFileSync(join(__dirname, "../app/globals.css"), "utf8");
    const first = css.match(/--done-text:\s*(#[0-9a-f]{6})/)?.[1];
    expect(SHARE_GAIN).toBe(first);
  });
});
