import { rateFromInput } from "@/lib/format";

/**
 * 기록 창 달성률 입력칸의 표시 계산.
 *
 * 입력칸은 지금처럼 정수(`9650`)를 받고, 화면에는 소수점을 찍은 값(`96.50`)을 크게 그린다.
 * 어떤 값으로 읽는지는 `rateFromInput` 한 곳에서만 정한다.
 * 여기서는 그 결과를 글자로 바꾸고, 진짜 커서 위치를 크게 보이는 글자 위의 위치로 옮길 뿐이다.
 */

/** 칸에 들어갈 수 있는 최대 자릿수(10000) */
export const RATE_INPUT_DIGITS = 5;

/**
 * 친 글자(붙여넣기 포함)에서 숫자만 남긴다(`96.50%` → `9650`).
 * 숫자가 아닌 글자를 지우면 브라우저가 커서를 맨 뒤로 보내므로, 커서가 있어야 할 자리도 같이 돌려준다.
 */
export function cleanRateTyping(raw: string, caret: number): { value: string; caret: number } {
  const digits = (text: string) => text.replace(/\D/g, "");
  const value = digits(raw).slice(0, RATE_INPUT_DIGITS);
  return { value, caret: Math.min(digits(raw.slice(0, caret)).length, value.length) };
}

/**
 * 크게 보여 줄 글자. `9650` → `96.50`, `965` → `96.50`, `10000` → `100.00`, 빈칸 → 빈 글자.
 * 범위를 넘은 값(`10500`)도 무엇을 쳤는지 알 수 있게 `105.00`으로 보여 준다(오류는 따로 알린다).
 */
export function rateInputDisplay(text: string): string {
  if (!/^\d+$/.test(text)) {
    return "";
  }
  return (rateFromInput(text) ?? Number(text) / 100).toFixed(2);
}

/**
 * 입력칸의 커서 위치(`9650`에서 2)를 크게 보이는 글자의 위치(`96.50`에서 3)로 바꾼다.
 *
 * 앞쪽은 0이 생기거나 사라지므로(`96` → `0.96`, `0965` → `9.65`) 오른쪽 끝에서부터 센다.
 * 세 자리 규칙으로 뒤에 0이 붙은 값(`965` → `96.50`)은 붙은 0만큼 더 센다.
 */
export function rateDisplayCaret(text: string, caret: number): number {
  const shown = rateInputDisplay(text);
  if (caret >= text.length) return shown.length;
  if (caret <= 0) return 0;
  const shownDigits = String(Math.round(Number(shown) * 100)).length;
  const typedDigits = String(Number(text)).length;
  const appended = Number(text) === 0 ? 0 : shownDigits - typedDigits;
  const right = text.length - caret + appended;
  // 소수점 바로 옆이면 소수점 뒤에 둔다
  return Math.max(0, shown.length - (right > 2 ? right + 1 : right));
}
