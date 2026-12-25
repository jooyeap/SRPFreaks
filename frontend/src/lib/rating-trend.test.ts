import { describe, expect, it } from "vitest";
import type { SkillSnapshotResponse } from "@/lib/api-types";
import { ratingTrend } from "@/lib/rating-trend";

const row = (id: number, date: string, totalScore: number): SkillSnapshotResponse => ({ id, date, totalScore, singleScore: 0, otherScore: 0, change: 0 });

describe("ratingTrend", () => {
  it("가로는 실제 날짜 간격이고 오른쪽 끝이 지금이다", () => {
    // 12-01 → 12-05(4일) → 12-21(20일 중 20일째는 오늘)
    const trend = ratingTrend([row(2, "2026-12-05", 8900), row(1, "2026-12-01", 8800)], 9000, "2026-12-21");
    expect(trend?.saved.map((p) => p.x)).toEqual([0, 0.2]);
    expect(trend?.now.x).toBe(1);
  });

  it("오늘 저장했으면 마지막 저장과 지금이 같은 날짜 자리다", () => {
    const trend = ratingTrend([row(2, "2026-12-21", 8900), row(1, "2026-12-01", 8800)], 8900, "2026-12-21");
    expect(trend?.saved.at(-1)).toEqual({ id: 2, x: trend?.now.x, y: trend?.now.y });
    expect(trend?.dates.map((d) => d.text)).toEqual(["12-01"]); // `지금` 글자와 겹치는 12-21은 적지 않는다
  });

  it("저장이 0·1개면 그리지 않는다", () => {
    expect(ratingTrend([], 100, "2026-12-21")).toBeNull();
    expect(ratingTrend([row(1, "2026-12-01", 100)], 100, "2026-12-21")).toBeNull();
  });

  it("그래프 범위 안의 티어 경계만 이름과 함께 준다 (8800~9080이면 Rainbow Gradient 9000)", () => {
    const trend = ratingTrend([row(2, "2026-12-05", 8900), row(1, "2026-12-01", 8800)], 9080, "2026-12-21");
    expect(trend?.tiers.map((t) => [t.key, t.name])).toEqual([["RAINBOW_GRADIENT", "Rainbow Gr."]]);
    expect(ratingTrend([row(2, "2026-12-05", 9100), row(1, "2026-12-01", 9050)], 9120, "2026-12-21")?.tiers).toEqual([]);
  });

  it("범위가 넓어 경계가 많으면 서로 떨어진 것만 남기고, 이름 자리에 점이 지나가면 반대쪽에 쓴다", () => {
    const rows = Array.from({ length: 20 }, (_, i) => row(20 - i, `2026-11-${String(20 - i).padStart(2, "0")}`, 9000 - i * 400));
    const trend = ratingTrend(rows, 9100, "2026-11-21");
    const ys = trend!.tiers.map((t) => t.y);
    expect(ys.length).toBeGreaterThan(1);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(0.18);
    for (const tier of trend!.tiers) {
      const near = trend!.saved.filter((p) => (tier.side === "left" ? p.x < 0.3 : p.x > 0.7) && p.y > tier.y && p.y < tier.y + 0.16);
      expect(near).toEqual([]);
    }
  });

  it("지난해 저장이 섞이면 그 날짜만 연도까지 적는다", () => {
    const trend = ratingTrend([row(2, "2026-01-20", 8900), row(1, "2025-11-01", 8800)], 9000, "2026-12-21");
    expect(trend?.dates[0].text).toBe("2025-11-01");
  });
});
