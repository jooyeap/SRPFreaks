import type { Translator } from "@/i18n/translator";

/**
 * 서버·URL·API가 쓰는 값(속성 `단일`, 추천도 `상` 등)은 그대로 두고, 화면에 보여 주는 글자만 현재 언어로 바꾼다.
 * 모르는 값은 그대로 돌려줘서(예: 서버가 새 속성을 추가해도) 화면이 비지 않는다.
 */
export function patternLabel(value: string, t: Translator): string {
  switch (value) {
    case "단일":
      return t("Chart.patternSingle");
    case "복합":
      return t("Chart.patternCompound");
    case "복합(단일)":
      return t("Chart.patternCompoundSingle");
    case "이중":
      return t("Chart.patternDouble");
    case "삼중":
      return t("Chart.patternTriple");
    case "레이팅 제외":
      return t("Chart.patternExcluded");
    default:
      return value;
  }
}

/**
 * 속성 이름을 괄호 앞에서 둘로 나눈다: `복합(단일)` -> ["복합", "(단일)"], 괄호가 없으면 [이름, null].
 * 좁은 칸(타일의 열 이름, 홈 칩, 레이더 축)이 줄을 바꿀 자리를 정하는 데 쓴다. 언어와 상관없이 표시할 글자를 나눈다.
 */
export function splitPatternLabel(label: string): [string, string | null] {
  const at = label.indexOf("(");
  return at > 0 ? [label.slice(0, at), label.slice(at)] : [label, null];
}

export function recommendLabel(value: string, t: Translator): string {
  switch (value) {
    case "상":
      return t("Chart.recommendHigh");
    case "중":
      return t("Chart.recommendMid");
    case "하":
      return t("Chart.recommendLow");
    default:
      return value;
  }
}

/** 서버가 처음 만든 서열표의 이름(DB 값). 이 이름일 때만 현재 언어의 이름으로 바꿔 보여 준다(사용자가 지은 다른 이름은 그대로 둔다). */
export const DEFAULT_TABLE_NAME = "SRN+ 서열표";

export function tableNameLabel(name: string, t: Translator): string {
  return name === DEFAULT_TABLE_NAME ? t("Table.defaultName") : name;
}
