import type { Translator } from "@/i18n/translator";
import type { TierChangeResponse } from "@/lib/api-types";
import { patternLabel, recommendLabel } from "@/lib/chart-labels";
import { EMPTY_MARK } from "@/lib/format";
import { ratingConstant } from "@/lib/rating-guide";
import type { MergedTierChange } from "@/lib/tier-changes";

/**
 * 서열표 변경 줄의 글자를 만드는 곳(홈 `새소식`과 공지사항 `서열표 변경` 탭 공용).
 * 두 화면이 같은 변경을 다른 말로 쓰지 않게 한 곳에 둔다.
 */

/** 화면 점수의 바탕이 되는 레이팅상수(R). 서버가 변경 이력에 주지 않으므로 기준 난이도에서 같은 공식(rating-guide)으로 구한다 */
function constantText(tier: number | null): string {
  return tier === null ? EMPTY_MARK : ratingConstant(Math.round(tier * 10)).toFixed(2);
}

/**
 * 바뀐 순서대로 `전 → 후`를 잇는다.
 * 값이 둘이면 줄 끝에서 쪼개지지 않게 모두 묶는다.
 * 셋 이상이면 좁은 화면에서 넘칠 수 있어 화살표 앞에서만 줄을 바꿀 수 있게 한다.
 */
function flow<T>(chain: readonly T[], label: (v: T) => string): string {
  return chain.map(label).join(chain.length > 2 ? " →\u00A0" : "\u00A0→\u00A0");
}

/**
 * 한 줄(같은 날 같은 채보를 묶은 것)이 말하는 변경 내용(시안 개선 B): `기준 5.8 → 5.7`, `상수 13.00 → 12.00`, `속성 단일 → 복합(단일)`.
 * 흐름이 둘 이상인 항목만 `전 → 후`로 쓰고(그날 여러 번 바뀌면 `5.1 → 5.2 → 5.1`), 추가된 채보는 `기준 5.7`, `속성 복합`처럼 값만 쓴다
 * (추가에는 상수·추천을 따로 쓰지 않는다: 추천은 위쪽 `속성 | 추천` 줄에 이미 있다).
 * 사용자 본인의 기록(랭크·달성률)은 넣지 않는다.
 */
export function newsChangeTexts(item: MergedTierChange, t: Translator): string[] {
  const tier = (v: number | null) => (v === null ? EMPTY_MARK : v.toFixed(1));
  const pattern = (v: string | null) => (v === null ? EMPTY_MARK : patternLabel(v, t));
  const recommend = (v: string | null) => (v === null ? EMPTY_MARK : recommendLabel(v, t));
  const texts: string[] = [];
  if (item.created) {
    const lastTier = item.tiers[item.tiers.length - 1];
    const lastPattern = item.patterns[item.patterns.length - 1];
    if (lastTier !== null) {
      texts.push(t("Home.newsTierValue", { value: tier(lastTier) }));
    }
    if (lastPattern !== null) {
      texts.push(t("Home.newsPatternValue", { value: pattern(lastPattern) }));
    }
    return texts;
  }
  if (item.tiers.length > 1) {
    texts.push(t("Home.newsTierChange", { change: flow(item.tiers, tier) }));
    texts.push(t("Home.newsConstantChange", { change: flow(item.tiers, constantText) }));
  }
  if (item.patterns.length > 1) {
    texts.push(t("Home.newsPatternChange", { change: flow(item.patterns, pattern) }));
  }
  if (item.recommends.length > 1) {
    texts.push(t("Home.newsRecommendChange", { change: flow(item.recommends, recommend) }));
  }
  if (item.ratings && item.ratings.length > 1) {
    texts.push(t("NextSeasonChanges.ratingChange", { change: flow(item.ratings, (on) => t(on ? "Song.on" : "Song.off")) }));
  }
  return texts;
}

/** 줄 위쪽의 `속성 | 추천 상`(바뀐 뒤의 값). 값이 없으면 그 칸은 쓰지 않는다 */
export function metaText(row: TierChangeResponse, t: Translator): string | null {
  const parts = [
    row.afterPattern ? patternLabel(row.afterPattern, t) : null,
    row.afterRecommend ? t("TierHistory.recommendValue", { value: recommendLabel(row.afterRecommend, t) }) : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" | ") : null;
}
