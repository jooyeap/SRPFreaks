import type { NextSeasonGroup, NextSeasonGroupKey, NextSeasonItem, NextSeasonRatingResponse } from "@/lib/next-season";
import type { UserResponse } from "@/lib/api-types";

/** 다음 시즌 모드 테스트가 함께 쓰는 서버 응답. 값은 화면이 계산하지 않는다는 것을 보이려고 일부러 식과 맞추지 않았다. */
export function seasonItem(over: Partial<NextSeasonItem> = {}): NextSeasonItem {
  return {
    rank: 1, songDifficultyId: 10, songId: 100, title: "단일곡", part: "GUITAR", difficulty: "MASTER", level: 9.5, tier: 6.0, pattern: "단일",
    achievementRate: 85, fullCombo: false, stage: "S", ratingConstant: 15, baseRate: 80, base: 192, overRate: 5, over: 15, rewards: [], reward: 3,
    floored: false, score: 200, currentScore: 261.33, currentScaled: 209.07, diff: -9.07, inCurrentList: true, ...over,
  };
}

const group = (key: NextSeasonGroupKey, limit: number, score: number, items: NextSeasonItem[]): NextSeasonGroup => ({ key, limit, chartCount: items.length, score, items });

export function seasonRating(over: Partial<NextSeasonRatingResponse> = {}): NextSeasonRatingResponse {
  return {
    current: { totalScore: 9999.99, tier: { key: "IRIDESCENT", displayName: "Iridescent", minScore: 9500, nextDisplayName: "6 Fingers", nextMinScore: 10000 }, chartCount: 40, limit: 40 },
    next: { totalScore: 10181.56, tier: { key: "SIX_FINGERS", displayName: "6 Fingers", minScore: 10000, nextDisplayName: "Mutant", nextMinScore: 10500 }, chartCount: 3, limit: 50 },
    totalDiff: 181.57,
    rules: { baseMultiplier: 12.8, capRate: 80, overMultiplier: 3, comparePercent: 80 },
    groups: [
      group("SINGLE", 15, 4328.66, [seasonItem()]),
      group("COMPOSITE_SINGLE", 10, 732.24, [seasonItem({ songDifficultyId: 11, title: "복합단일곡", pattern: "복합(단일)", score: 199.99 })]),
      group("OTHER", 25, 5120.66, [seasonItem({ songDifficultyId: 12, title: "복합곡", pattern: "복합", score: 230 })]),
    ],
    ...over,
  };
}

export function seasonUser(over: Partial<UserResponse> = {}): UserResponse {
  return { id: 7, email: "sample@example.com", nickname: "sample", role: "USER", tester: true, createdAt: "2026-10-01T00:00:00Z", ...over } as UserResponse;
}
