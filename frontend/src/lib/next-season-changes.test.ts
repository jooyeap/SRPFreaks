import { describe, expect, it } from "vitest";
import { koT } from "@/i18n/ko-translator";
import { asMergedChange, changeFilterFromParam, changeMark, nextSeasonChangeKeys, targetOfChange, type NextSeasonChange } from "@/lib/next-season-changes";
import { newsChangeTexts } from "@/lib/tier-change-texts";

const row = (over: Partial<NextSeasonChange> = {}): NextSeasonChange => ({
  changedAt: "2026-12-31T03:00:00Z", created: false, songId: 5, title: "Sample Horizon", songDifficultyId: 50, part: "GUITAR", difficulty: "MASTER", level: 8.75,
  beforeTier: 5.8, afterTier: 5.7, beforePattern: "단일", afterPattern: "복합(단일)", beforeRecommend: "상", afterRecommend: "상",
  beforeRatingEnabled: true, afterRatingEnabled: true, ...over,
});
const texts = (r: NextSeasonChange) => newsChangeTexts(asMergedChange(r), koT).map((x) => x.replace(/\u00A0/g, " "));

describe("다음 시즌 변경 (D135)", () => {
  it("표시: 난이도가 움직인 폭, 정해짐·미정, 속성만 바뀜. 화살표는 읽어 줄 글을 따로 준다", () => {
    expect(changeMark(row(), koT)).toEqual({ text: "▼ 0.1", label: "0.1 내려감" });
    expect(changeMark(row({ beforeTier: 6.2, afterTier: 6.4 }), koT)).toEqual({ text: "▲ 0.2", label: "0.2 올라감" });
    expect(changeMark(row({ afterTier: 5.8 }), koT).text).toBe("속성");
    expect(changeMark(row({ beforeTier: null, afterTier: 5.2 }), koT).text).toBe("정해짐");
    expect(changeMark(row({ afterTier: null }), koT).text).toBe("미정");
  });

  it("표시: 난이도 > 속성 > 추천 > 반영 가운데 하나", () => {
    const only = { afterTier: 5.8, afterPattern: "단일" };
    expect(changeMark(row({ ...only, afterRatingEnabled: false }), koT)).toEqual({ text: "반영", label: "반영" });
    expect(changeMark(row({ ...only, afterRecommend: null, afterRatingEnabled: false }), koT).text).toBe("추천");
    expect(changeMark(row({ afterTier: 5.8, afterRecommend: null, afterRatingEnabled: false }), koT).text).toBe("속성");
    expect(changeMark(row({ afterRecommend: null, afterRatingEnabled: false }), koT).text).toBe("▼ 0.1");
  });

  it("바뀐 항목만 글로 쓴다 (5.8 → R 13, 5.7 → R 12)", () => {
    expect(texts(row())).toEqual(["기준 5.8 → 5.7", "상수 13.00 → 12.00", "속성 단일 → 복합(단일)"]);
    expect(texts(row({ afterTier: 5.8 }))).toEqual(["속성 단일 → 복합(단일)"]);
    expect(texts(row({ beforeTier: null, afterTier: 5.2, afterPattern: "단일" }))).toEqual(["기준 – → 5.2", "상수 – → 7.00"]);
    expect(texts(row({ afterTier: 5.8, afterPattern: "단일", beforeRecommend: "중", beforeRatingEnabled: false }))).toEqual(["추천 중 → 상", "레이팅 반영 꺼짐 → 켜짐"]);
  });

  it("주소의 필터는 아는 값만 받고, 줄을 값 창의 대상으로 바꾼다", () => {
    expect(changeFilterFromParam("mine")).toBe("mine");
    expect(changeFilterFromParam("MINE")).toBe("all");
    expect(changeFilterFromParam(null)).toBe("all");
    expect(targetOfChange(row())).toMatchObject({ tier: 5.8, pattern: "단일", changed: true, nextTier: 5.7, nextPattern: "복합(단일)" });
  });

  it("조회 키는 유저 번호가 든 다음 시즌 키 아래에만 있다 (지금 서열표 키와 섞이지 않는다)", () => {
    for (const key of [nextSeasonChangeKeys.counts(7), nextSeasonChangeKeys.list(7, "all"), nextSeasonChangeKeys.song(7, 5), nextSeasonChangeKeys.search(7, "a")]) {
      expect(key.slice(0, 4)).toEqual(["skill", 7, "next-season", "changes"]);
    }
  });
});
