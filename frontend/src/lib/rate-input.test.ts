import { describe, expect, it } from "vitest";
import { cleanRateTyping, rateDisplayCaret, rateInputDisplay } from "@/lib/rate-input";

describe("rateInputDisplay", () => {
  it.each([
    ["", ""],
    ["0", "0.00"],
    ["1", "0.01"],
    ["96", "0.96"],
    ["100", "100.00"],
    ["965", "96.50"],
    ["0965", "9.65"],
    ["050", "0.50"],
    ["9650", "96.50"],
    ["9999", "99.99"],
    ["10000", "100.00"],
    ["10001", "100.01"],
    ["10500", "105.00"],
    ["99999", "999.99"],
  ])("%s → %s", (text, shown) => expect(rateInputDisplay(text)).toBe(shown));
});

describe("cleanRateTyping", () => {
  it.each([
    ["96.5", 4, "965", 3],
    ["96.50%", 6, "9650", 4],
    ["9.650", 2, "9650", 1], // 가운데에 점을 쳐도 커서는 그 자리
    ["96a50", 3, "9650", 2],
    ["123456", 6, "12345", 5],
    ["", 0, "", 0],
  ])("%s(커서 %i) → %s(커서 %i)", (raw, caret, value, next) => {
    expect(cleanRateTyping(raw, caret)).toEqual({ value, caret: next });
  });
});

describe("rateDisplayCaret", () => {
  // `|`는 커서. 친 글자의 커서가 크게 보이는 값의 어디에 있어야 하는지 적었다
  it.each([
    ["|9650", "|96.50"],
    ["9|650", "9|6.50"],
    ["96|50", "96.|50"],
    ["965|0", "96.5|0"],
    ["9650|", "96.50|"],
    ["9|65", "9|6.50"], // 세 자리는 끝에 0이 붙는다
    ["96|5", "96.|50"],
    ["965|", "96.50|"],
    ["1|00", "1|00.00"],
    ["9|6", "0.9|6"], // 앞에 0이 생긴다
    ["0|965", "|9.65"], // 앞의 0은 사라진다
    ["1|0000", "1|00.00"],
    ["0|0", "0.0|0"],
  ])("%s → %s", (typed, shown) => {
    const text = typed.replace("|", "");
    const at = rateDisplayCaret(text, typed.indexOf("|"));
    const big = rateInputDisplay(text);
    expect(`${big.slice(0, at)}|${big.slice(at)}`).toBe(shown);
  });
});
