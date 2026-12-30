import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SEASON_CARD_CHOICE, readSeasonCardChoice, saveSeasonCardChoice, SEASON_CARD_CHOICE_KEY } from "@/lib/season-card-choice";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("마지막으로 고른 카드 디자인 (D133)", () => {
  it("처음에는 재킷·가로이고, 고른 값을 기억한다", () => {
    expect(readSeasonCardChoice()).toEqual({ design: "jacket", layout: "landscape" });
    saveSeasonCardChoice({ design: "list", layout: "landscape" });
    expect(localStorage.getItem(SEASON_CARD_CHOICE_KEY)).toBe("list:landscape");
    expect(readSeasonCardChoice()).toEqual({ design: "list", layout: "landscape" });
  });

  it.each(["", "jacket", "poster:landscape", "basic:diagonal", "basic:portrait:x", "{}", "toString:portrait"])("모르는 값 %j은 기본값이다", (raw) => {
    localStorage.setItem(SEASON_CARD_CHOICE_KEY, raw);
    expect(readSeasonCardChoice()).toEqual(DEFAULT_SEASON_CARD_CHOICE);
  });

  it("저장소를 못 써도 던지지 않는다", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(readSeasonCardChoice()).toEqual(DEFAULT_SEASON_CARD_CHOICE);
    expect(() => saveSeasonCardChoice({ design: "basic", layout: "portrait" })).not.toThrow();
  });
});
