import { describe, expect, it } from "vitest";
import ja from "../../messages/ja.json";
import ko from "../../messages/ko.json";
import { createTranslator } from "use-intl/core";
import { SERVER_ERRORS } from "@/i18n/server-errors";
import { DEFAULT_TABLE_NAME, tableNameLabel } from "@/lib/chart-labels";

type Tree = { [key: string]: string | Tree };

/** 중첩된 문구 객체를 `Nav.home` 같은 한 줄 키로 펴서 { 키: 문구 }로 만든다. */
function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") {
      out[path] = value;
    } else {
      Object.assign(out, flatten(value, path));
    }
  }
  return out;
}

/** `{language}` 같은 자리표시자 이름 목록 */
function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();
}

describe("번역 문구 파일", () => {
  const koFlat = flatten(ko as Tree);
  const jaFlat = flatten(ja as Tree);

  it("일본어에 한국어와 같은 키가 모두 있고, 남는 키도 없다", () => {
    expect(Object.keys(jaFlat).sort()).toEqual(Object.keys(koFlat).sort());
  });

  it("일본어 속성 이름은 단색·이색·삼색 계열로 쓰고, 예전 표기(単一·二重·三重)는 남기지 않는다", () => {
    expect(jaFlat["Chart.patternSingle"]).toBe("単色");
    expect(jaFlat["Chart.patternDouble"]).toBe("二色");
    expect(jaFlat["Chart.patternTriple"]).toBe("三色");
    expect(jaFlat["Chart.patternCompound"]).toBe("複合"); // 복합은 그대로
    for (const [key, text] of Object.entries(jaFlat)) {
      expect(text, key).not.toMatch(/単一|二重|三重/);
    }
    // 설명 문장에도 `コード`를 붙이지 않고 속성 이름만 쓴다(2026-10-21 요청)
    expect(jaFlat["TermHelp.single.line1"]).not.toContain("コード");
    expect(jaFlat["TermHelp.other.line1"]).not.toContain("コード");
    expect(jaFlat["TermHelp.other.line1"]).toContain("二色・三色");
  });

  it("난이도 이름은 `레이팅 상수 난이도`와 좁은 칸의 `기준` 두 가지뿐이다", () => {
    for (const [key, text] of Object.entries(koFlat)) {
      expect(text, key).not.toMatch(/기준 난이도|레이팅상수/);
    }
  });

  it("용어집(docs/I18N-GLOSSARY.md)에서 확정한 일본어 표기와 다른 옛 표기를 쓰지 않는다", () => {
    // 확정 표기 ← 쓰지 않는 표기. 새로 확정하면 용어집과 이 표를 같이 고친다(2026-10-28: 序列表·進行度가 섞여 들어간 일이 있었다).
    const banned: { word: RegExp; use: string }[] = [
      { word: /序列表/, use: "難易度表" },
      { word: /進行度/, use: "進捗" },
      { word: /直近プレ[イー]/, use: "最近のプレー" },
      { word: /基準難易度/, use: "レーティング定数難易度(좁은 칸은 基準)" },
    ];
    for (const [key, text] of Object.entries(jaFlat)) {
      for (const { word, use } of banned) {
        expect(text, `${key}: ${use}로 써 주세요`).not.toMatch(word);
      }
    }
  });

  it("비어 있는 문구가 없다", () => {
    for (const [key, text] of [...Object.entries(koFlat), ...Object.entries(jaFlat)]) {
      expect(text.trim(), key).not.toBe("");
    }
  });

  it("두 언어의 자리표시자({이름})가 같다 (값이 빠지거나 철자가 다르면 화면에 그대로 보인다)", () => {
    for (const [key, text] of Object.entries(koFlat)) {
      expect(placeholders(jaFlat[key] ?? ""), key).toEqual(placeholders(text));
    }
  });

  it("작은따옴표(')는 ICU에서 이스케이프 문자라 문구 안에서는 두 번('')으로 써야 그대로 보인다", () => {
    for (const [key, text] of [...Object.entries(koFlat), ...Object.entries(jaFlat)]) {
      expect(/(?<!')'(?!')/.test(text), key).toBe(false);
    }
  });
  it("서버 오류 코드 표가 ko.json의 ServerErrors와 같다 (서버 고정 문구 비교용)", () => {
    for (const [code, { message, key }] of Object.entries(SERVER_ERRORS)) {
      expect(key, code).toBe(`ServerErrors.${code}`);
      expect(koFlat[key], code).toBe(message);
    }
  });
});

describe("서열표 이름 표시", () => {
  it("기본 서열표 이름만 현재 언어로 바꾸고, 다른 이름은 그대로 둔다", () => {
    const tJa = createTranslator({ locale: "ja", messages: ja } as never) as never;
    const tKo = createTranslator({ locale: "ko", messages: ko } as never) as never;
    expect(tableNameLabel(DEFAULT_TABLE_NAME, tJa)).toBe("SRN+ 難易度表");
    expect(tableNameLabel(DEFAULT_TABLE_NAME, tKo)).toBe("SRN+ 서열표");
    expect(tableNameLabel("내가 만든 표", tJa)).toBe("내가 만든 표");
  });
});
