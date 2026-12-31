import { guideRows, ratingConstant, type GuideRow } from "@/lib/rating-guide";

/**
 * 다음 시즌 점수표(D133)의 설명용 계산. **숫자의 기준은 서버 NextSeasonRatingRules이고 여기는 그 사본이다.**
 * 설명서의 표와 문구 말고는 쓰지 않는다. 화면의 곡 점수·합계·티어는 모두 서버 값이다. 규칙을 바꾸면 두 파일을 같이 고친다.
 */
export const NEXT_SEASON_LIMITS = { single: 15, composite: 10, other: 25 } as const;
export const NEXT_SEASON_CHART_COUNT = NEXT_SEASON_LIMITS.single + NEXT_SEASON_LIMITS.composite + NEXT_SEASON_LIMITS.other;
const BASE_MULTIPLIER = 12.8;
const CAP_RATE = 80;
const OVER_MAX = 15;
const OVER_MULTIPLIER = 3;
/** 이 달성률보다 낮으면 감점한다 */
const PENALTY_BELOW = 73;
const PENALTY = -6;
/** 이 달성률 이상이면 더하는 점수(누적) */
const REWARDS = [
  { from: 80, points: 3 },
  { from: 87.5, points: 3 },
  { from: 95, points: 2 },
] as const;

/** 채보 점수. FC +1과 100% +2(FC 포함)는 달성률만으로 알 수 없거나 표의 열(95%까지) 밖이라 넣지 않고 표 위에 글로 적는다. */
export function nextSeasonChartScore(tenths: number, rate: number): number {
  const base = (ratingConstant(tenths) * BASE_MULTIPLIER * Math.min(rate, CAP_RATE)) / CAP_RATE;
  const over = Math.min(Math.max(rate - CAP_RATE, 0), OVER_MAX) * OVER_MULTIPLIER;
  const reward = REWARDS.reduce((sum, r) => sum + (rate >= r.from ? r.points : 0), rate < PENALTY_BELOW ? PENALTY : 0);
  // 1e-9 자리에서 맞춘다: 159.99999999999997처럼 구간 바로 아래로 밀려 색이 한 단계 낮아지는 것을 막는다
  return Math.max(0, Math.round((base + over + reward) * 1e9) / 1e9);
}

/** 설명서 문구에 넣는 숫자. 문구에 숫자를 직접 적으면 규칙을 바꿀 때 표와 어긋나므로 위 상수에서 만든다. */
export const NEXT_SEASON_GUIDE_POINTS = {
  over: OVER_MULTIPLIER,
  s: REWARDS[0].points,
  sPlus: REWARDS[1].points,
  ss: REWARDS[2].points,
  penalty: -PENALTY,
  /** 상수 20인 곡의 80% 아래 1%당 점수 */
  basePerPercent: Number(((20 * BASE_MULTIPLIER) / CAP_RATE).toFixed(2)),
} as const;

export const nextSeasonGuideRows = (): GuideRow[] => guideRows(nextSeasonChartScore);
