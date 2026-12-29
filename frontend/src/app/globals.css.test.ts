import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 라이트 값은 "버튼으로 고른 라이트"와 "설정 없음 + 시스템이 라이트" 두 곳에 같은 값을 둔다 (globals.css 머리 주석).
// 한쪽에만 고치면 같은 라이트인데 색이 달라지므로, 두 블록의 변수와 값이 같은지 검사한다.
// (실제로 --danger가 한쪽에만 있어서 라이트에서 삭제 글자 대비가 2.19까지 떨어진 적이 있다.)
const css = readFileSync(join(__dirname, "globals.css"), "utf8");

/** 선택자 뒤 `{ ... }` 안의 `--변수: 값` 목록. 블록 안에 중괄호가 더 없다는 전제(이 파일은 그렇다). */
function varsOf(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`선택자를 찾지 못했습니다: ${selector}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  const body = css.slice(open + 1, close).replace(/\/\*[\s\S]*?\*\//g, "");
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim().replace(/\s+/g, " ");
  return out;
}

/** WCAG 상대 휘도 기반 대비비. `#rrggbb`만 받는다. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("globals.css 컨트롤 테두리(--ctl-line)", () => {
  const themes = {
    다크: varsOf(":root {"),
    "라이트(직접 선택)": varsOf(':root[data-theme="light"] {'),
    "라이트(시스템)": varsOf(":root:not([data-theme]) {"),
  };

  for (const [name, vars] of Object.entries(themes)) {
    it(`${name}: 카드 배경 위에서 대비 3:1 이상이다 (버튼·칩·입력칸 윤곽, 비텍스트 대비 기준)`, () => {
      expect(vars["--ctl-line"], "--ctl-line이 없음").toBeDefined();
      expect(vars["--card"], "--card가 없음").toBeDefined();
      expect(contrast(vars["--ctl-line"], vars["--card"])).toBeGreaterThanOrEqual(3);
    });
  }

  it("Tailwind 유틸리티(border-ctl)로 쓸 수 있게 @theme에 등록돼 있다", () => {
    expect(css).toMatch(/--color-ctl:\s*var\(--ctl-line\)/);
  });
});

describe("다음 시즌 레이팅 카드의 비율 막대 색(--split-*, D133)", () => {
  for (const [name, selector] of [["다크", ":root {"], ["라이트(직접 선택)", ':root[data-theme="light"] {'], ["라이트(시스템)", ":root:not([data-theme]) {"]]) {
    it(`${name}: 두 색이 다르고 카드와 칸 바탕에서 대비 3:1 이상이다`, () => {
      const vars = varsOf(selector);
      expect(vars["--split-single"]).not.toBe(vars["--split-other"]);
      for (const color of ["--split-single", "--split-other"]) {
        for (const bg of ["--card", "--page"]) expect(contrast(vars[color], vars[bg]), `${color} on ${bg}`).toBeGreaterThanOrEqual(3);
      }
    });
  }
});

describe("globals.css 포커스 링", () => {
  it(":focus-visible 전역 규칙이 @layer base 안에 있다 (Tailwind 유틸리티의 outline-none이 이길 수 있게)", () => {
    const layerStart = css.indexOf("@layer base {");
    expect(layerStart).toBeGreaterThanOrEqual(0);
    const layerEnd = css.indexOf("\n}", layerStart);
    const layerBody = css.slice(layerStart, layerEnd);
    expect(layerBody).toMatch(/:focus-visible\s*\{\s*outline:\s*2px solid var\(--check-line\)/);
  });

  it("포커스 링 색(--check-line)은 다크와 라이트 모두에 정의돼 있다", () => {
    expect(varsOf(":root {")["--check-line"]).toBeDefined();
    expect(varsOf(':root[data-theme="light"] {')["--check-line"]).toBeDefined();
  });
});

describe("속성 칩(재킷 모서리, 2026-11-08) 색 대비", () => {
  const themes = {
    다크: varsOf(":root {"),
    "라이트(직접 선택)": varsOf(':root[data-theme="light"] {'),
    "라이트(시스템)": varsOf(":root:not([data-theme]) {"),
  };
  for (const [name, vars] of Object.entries(themes)) {
    it(`${name}: 칩 글자(--fg)는 칩 배경(--page) 위에서 4.5:1 이상, 테두리(--ctl-line)는 3:1 이상이다`, () => {
      expect(contrast(vars["--fg"], vars["--page"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars["--ctl-line"], vars["--page"])).toBeGreaterThanOrEqual(3);
    });
  }
});

describe("라이벌 비교 줄 차이 칩(D65) 색 대비", () => {
  const themes = {
    다크: varsOf(":root {"),
    "라이트(직접 선택)": varsOf(':root[data-theme="light"] {'),
    "라이트(시스템)": varsOf(":root:not([data-theme]) {"),
  };
  for (const [name, vars] of Object.entries(themes)) {
    it(`${name}: 앞(초록 --done-text)·뒤(주황 --weak-text) 칩 글자가 카드·페이지 배경 위에서 4.5:1 이상이다`, () => {
      for (const key of ["--done-text", "--weak-text"]) {
        for (const bg of ["--card", "--page"]) {
          expect(contrast(vars[key], vars[bg]), `${key} on ${bg}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }
});

describe("라이벌 막대(승·패, 2026-11-09) 색 대비", () => {
  /** `rgb(r g b / a)` 틴트를 카드 배경 위에 얹었을 때의 색(#rrggbb) */
  function over(tint: string, base: string): string {
    const m = /rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/.exec(tint);
    if (!m) throw new Error(`틴트 형식이 다름: ${tint}`);
    const a = Number(m[4]);
    const mix = [1, 2, 3].map((i, k) => Math.round(Number(m[i]) * a + parseInt(base.slice(1 + k * 2, 3 + k * 2), 16) * (1 - a)));
    return `#${mix.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  }
  const themes = {
    다크: varsOf(":root {"),
    "라이트(직접 선택)": varsOf(':root[data-theme="light"] {'),
    "라이트(시스템)": varsOf(":root:not([data-theme]) {"),
  };
  for (const [name, vars] of Object.entries(themes)) {
    it(`${name}: 막대 글자(--fg)는 승·패 틴트를 카드 위에 얹은 바탕에서 4.5:1 이상, 막대 윤곽(--done·--weak-line)은 카드 위에서 3:1 이상이다`, () => {
      expect(vars["--done-tint"], "--done-tint가 없음").toBeDefined();
      expect(contrast(vars["--fg"], over(vars["--done-tint"], vars["--card"]))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars["--fg"], over(vars["--weak-tint"], vars["--card"]))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars["--done"], vars["--card"])).toBeGreaterThanOrEqual(3);
      expect(contrast(vars["--weak-line"], vars["--card"])).toBeGreaterThanOrEqual(3);
    });
  }

  it("Tailwind 유틸리티(bg-done-tint)로 쓸 수 있게 @theme에 등록돼 있다", () => {
    expect(css).toMatch(/--color-done-tint:\s*var\(--done-tint\)/);
  });
});

describe("달성 단계 글자색(.stage-text) 대비", () => {
  const themes = {
    다크: varsOf(":root {"),
    "라이트(직접 선택)": { ...varsOf(":root {"), ...varsOf(':root[data-theme="light"] {') },
    "라이트(시스템)": { ...varsOf(":root {"), ...varsOf(":root:not([data-theme]) {") },
  };
  /** `var(--fg-dim)`처럼 다른 변수를 가리키면 그 값까지 따라간다(A·B·C 단계) */
  const resolve = (vars: Record<string, string>, name: string): string => {
    const ref = /^var\((--[\w-]+)\)$/.exec(vars[name]);
    return ref ? resolve(vars, ref[1]) : vars[name];
  };
  for (const [name, vars] of Object.entries(themes)) {
    // --table-head: 랭크·달성률 알약의 달성률 칸 바탕. 라이트에서 가장 어두운 바탕이라 S·EXC가 4.3까지 떨어졌었다
    it(`${name}: 모든 단계가 카드·페이지·알약(--table-head) 바탕에서 4.5:1 이상이다`, () => {
      for (const stage of ["c", "b", "a", "s", "sp", "ss", "fc", "exc"]) {
        for (const bg of ["--card", "--page", "--table-head"]) {
          expect(contrast(resolve(vars, `--stage-${stage}-text`), vars[bg]), `${stage} on ${bg}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }
});

describe("globals.css 테마 변수", () => {
  const dark = varsOf(":root {");
  const lightPicked = varsOf(':root[data-theme="light"] {');
  const lightSystem = varsOf(":root:not([data-theme]) {");

  it("라이트 두 블록(직접 선택 / 시스템)의 변수와 값이 같다", () => {
    expect(lightSystem).toEqual(lightPicked);
  });

  it("다크에서 글자로 쓰는 색 변수는 라이트에서 다시 정의한다 (연한 다크 색이 흰 배경에 남지 않게)", () => {
    for (const name of ["--fg", "--fg-sub", "--fg-dim", "--fg-faint", "--danger", "--part-guitar", "--part-bass", "--rec-high-text"]) {
      expect(dark[name], `${name}: 다크에 없음`).toBeDefined();
      expect(lightPicked[name], `${name}: 라이트에 없음`).toBeDefined();
      expect(lightPicked[name], `${name}: 라이트가 다크와 같은 값`).not.toBe(dark[name]);
    }
  });

  it("일본어에서는 break-keep을 풀어 줄바꿈을 허용한다 (띄어쓰기 없는 문장이 360px를 넘지 않게)", () => {
    const m = css.match(/:lang\(ja\)\s+\.break-keep\s*\{([^}]*)\}/);
    expect(m, ":lang(ja) .break-keep 규칙이 없음").not.toBeNull();
    expect(m?.[1]).toMatch(/word-break:\s*normal/);
    expect(m?.[1]).toMatch(/overflow-wrap:\s*anywhere/);
  });
});

describe("폴더 화면 아래 알약(.folder-pill-float) 글자 대비", () => {
  /** 불투명도 alpha인 색을 바탕 위에 얹은 색 */
  function over(color: string, base: string, alpha: number): string {
    const at = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
    return `#${[1, 3, 5].map((i) => Math.round(at(color, i) * alpha + at(base, i) * (1 - alpha)).toString(16).padStart(2, "0")).join("")}`;
  }
  const alpha = Number(/\.folder-pill-float \{\s*background: color-mix\(in srgb, var\(--card\) (\d+)%, transparent\)/.exec(css)?.[1]) / 100;
  // 뒤에 올 수 있는 가장 나쁜 바탕: 글자가 밝은 다크는 흰색, 글자가 어두운 라이트는 검정
  const themes = [
    ["다크", varsOf(":root {"), "#ffffff"],
    ["라이트(직접 선택)", varsOf(':root[data-theme="light"] {'), "#000000"],
    ["라이트(시스템)", varsOf(":root:not([data-theme]) {"), "#000000"],
  ] as const;
  for (const [name, vars, worst] of themes) {
    it(`${name}: 뒤가 ${worst}여도 글자 4.5 이상, 진행 막대 3 이상이다`, () => {
      const bg = over(vars["--card"], worst, alpha);
      expect(contrast(vars["--fg"], bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars["--fg-sub"], bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars["--stage-ss-bar"], bg)).toBeGreaterThanOrEqual(3);
    });
  }

  it("흐림을 모르는 브라우저에서는 불투명한 카드 색이 바탕이다", () => {
    expect(css).toMatch(/\.folder-pill-float \{ background: var\(--card\);/);
  });
});

describe("전곡 기록 타일(--st-tile)의 글자 대비", () => {
  const hexes = (value: string) => value.match(/#[0-9a-f]{6}/g) ?? [];
  const at = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  const over = (color: string, base: string, alpha: number) =>
    `#${[1, 3, 5].map((i) => Math.round(at(color, i) * alpha + at(base, i) * (1 - alpha)).toString(16).padStart(2, "0")).join("")}`;
  const dark = varsOf(":root {");
  const themes = [
    ["다크", dark],
    ["라이트(직접 선택)", { ...dark, ...varsOf(':root[data-theme="light"] {') }],
    ["라이트(시스템)", { ...dark, ...varsOf(":root:not([data-theme]) {") }],
  ] as const;
  for (const [name, vars] of themes) {
    for (const key of ["s", "sp", "ss", "fc", "exc"]) {
      it(`${name} ${key}: 가장 진한 배경(맨 위) 위에서 단계 글자·그라데이션 숫자·기록 수가 모두 4.5 이상이다`, () => {
        const text = vars[`--stage-${key}-text`];
        const bg = over(text, vars["--card"], parseFloat(vars["--stage-tile-tint"]) / 100);
        expect(contrast(text, bg)).toBeGreaterThanOrEqual(4.5);
        for (const sub of ["--fg-sub", "--fg-dim"]) expect(contrast(vars[sub], bg), sub).toBeGreaterThanOrEqual(4.5);
        expect(contrast(text, vars["--page"]), "페이지 배경(난이도 폴더 머리·칩 띠)").toBeGreaterThanOrEqual(4.5);
        const num = vars[`--stage-${key}-num`];
        if (!num) return;
        const ref = /^var\((--[\w-]+)\)$/.exec(num);
        const stops = hexes(ref ? vars[ref[1]] : num);
        expect(stops.length).toBeGreaterThan(1);
        for (const stop of stops) for (const base of [bg, vars["--page"]]) expect(contrast(stop, base), `${stop} on ${base}`).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

describe("곡 상세 `서열표` 탭의 단계별 개수 칸(.stage-cell) 색 대비", () => {
  const mix = (a: string, b: string, ratio: number) =>
    `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * ratio + parseInt(b.slice(i, i + 2), 16) * (1 - ratio)).toString(16).padStart(2, "0")).join("")}`;
  const themes = {
    다크: { vars: varsOf(":root {"), own: 1 },
    라이트: { vars: varsOf(':root[data-theme="light"] {'), own: 0.75 },
  };
  it("칸 색은 단계 글자색 20%이고, 라이트 글자는 단계색 75% + 기본 글자색이다 (아래 계산의 전제)", () => {
    expect(css).toContain(".stage-cell { background: color-mix(in srgb, var(--st-text) 20%, var(--card));");
    expect(css.match(/--stage-cell-fg: color-mix\(in srgb, var\(--st-text\) 75%, var\(--fg\)\)/g)).toHaveLength(2);
  });
  for (const [name, { vars, own }] of Object.entries(themes)) {
    it(`${name}: 여섯 단계 모두 숫자 대비 4.5 이상이다`, () => {
      for (const stage of ["exc", "fc", "ss", "sp", "s", "a"]) {
        // 라이트에서 바꾸지 않은 변수는 기본(다크) 정의를 그대로 쓴다
        const raw = vars[`--stage-${stage}-text`] ?? varsOf(":root {")[`--stage-${stage}-text`];
        const color = raw.startsWith("var(") ? vars[raw.slice(4, -1)] : raw;
        expect(contrast(mix(color, vars["--fg"], own), mix(color, vars["--card"], 0.2)), stage).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
