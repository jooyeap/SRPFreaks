import type { SkillSnapshotResponse } from "@/lib/api-types";
import { PLAYER_TIER_MINS } from "@/lib/chart-tier";
import { fitScale, pickSpaced, toRatio, type PlotScale } from "@/lib/line-plot";
import { shortSnapshotDate } from "@/lib/skill-snapshot";
import { tierChipLabel } from "@/lib/tier-chip";

/** 저장이 이보다 적으면 그래프를 그리지 않는다(점 하나로는 추이가 없다) */
export const TREND_MIN_SNAPSHOTS = 2;

/** 글자 사이의 최소 간격(그래프 폭·높이 대비). 280px 화면에서도 겹치지 않는 값이다 */
const DATE_GAP = 0.2;
const DATE_GAP_WITH_YEAR = 0.34;
const TIER_GAP = 0.18;
/** 티어 이름이 차지하는 자리(폭·높이 대비). 이 안에 점이 있으면 이름과 겹친다 */
const TIER_NAME_WIDTH = 0.3;
const TIER_NAME_HEIGHT = 0.16;

const DAY_MS = 24 * 60 * 60 * 1000;
const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);

export interface RatingTrend {
  scale: PlotScale;
  /** 저장한 점(오래된 것부터) */
  saved: { id: number; x: number; y: number }[];
  /** 아직 저장하지 않은 지금 값 */
  now: { x: number; y: number };
  dates: { id: number; x: number; text: string }[];
  /** 그래프 범위 안의 티어 경계 */
  tiers: { key: string; name: string; y: number; side: "left" | "right" }[];
  min: number;
  max: number;
}

/**
 * 레이팅 추이 그래프의 좌표. 본인의 저장(최근 것부터 온다)과 지금 레이팅만 쓴다.
 * 가로는 실제 날짜 간격이고 오른쪽 끝이 지금(오늘)이다. 저장이 2개 미만이면 null이다.
 * 티어 경계는 화면이 이미 가진 티어 표(PLAYER_TIER_MINS)에서 읽고, 겹치면 줄인다.
 */
export function ratingTrend(rows: readonly SkillSnapshotResponse[], current: number, today: string): RatingTrend | null {
  if (rows.length < TREND_MIN_SNAPSHOTS) return null;
  const ordered = [...rows].reverse();
  const totals = [...ordered.map((r) => r.totalScore), current];
  const scale = fitScale(totals, { minPad: 50 });

  const start = dayNumber(ordered[0].date);
  const end = Math.max(dayNumber(today), dayNumber(ordered[ordered.length - 1].date));
  const saved = ordered.map((r) => ({ id: r.id, x: toRatio(dayNumber(r.date), { lo: start, hi: end }), y: toRatio(r.totalScore, scale) }));

  const texts = ordered.map((r) => shortSnapshotDate(r.date, today));
  const gap = texts.some((text) => text.length > 5) ? DATE_GAP_WITH_YEAR : DATE_GAP;
  // 마지막 자리는 `지금` 글자가 쓴다(그 자리와 겹치는 날짜는 빠진다)
  const picked = pickSpaced([...saved.map((p) => p.x), 1], gap).filter((i) => i < ordered.length);

  const inside = PLAYER_TIER_MINS.filter((tier) => tier.min > scale.lo && tier.min < scale.hi).map((tier) => ({
    key: tier.key,
    name: tierChipLabel(tier.name),
    y: toRatio(tier.min, scale),
  }));

  // 이름은 왼쪽에 쓰고, 그 자리에 점이 지나가면 오른쪽에 쓴다. 양쪽 다 막혔으면 그 경계는 그리지 않는다
  const now = { x: 1, y: toRatio(current, scale) };
  const covers = (y: number, inSide: (x: number) => boolean) => [...saved, now].some((p) => inSide(p.x) && p.y > y - 0.04 && p.y < y + TIER_NAME_HEIGHT);
  const named = inside.flatMap((tier): RatingTrend["tiers"] => {
    if (!covers(tier.y, (x) => x < TIER_NAME_WIDTH)) return [{ ...tier, side: "left" }];
    if (!covers(tier.y, (x) => x > 1 - TIER_NAME_WIDTH)) return [{ ...tier, side: "right" }];
    return [];
  });

  return {
    scale,
    saved,
    now,
    dates: picked.map((i) => ({ id: ordered[i].id, x: saved[i].x, text: texts[i] })),
    tiers: pickSpaced(named.map((tier) => tier.y), TIER_GAP).map((i) => named[i]),
    min: Math.min(...totals),
    max: Math.max(...totals),
  };
}
