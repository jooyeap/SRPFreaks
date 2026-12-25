import { LinePlot } from "@/components/charts/LinePlot";
import type { SkillSnapshotResponse } from "@/lib/api-types";
import { formatScore } from "@/lib/format";
import { toRatio } from "@/lib/line-plot";
import { ratingTrend } from "@/lib/rating-trend";
import { useTranslations } from "next-intl";

/** 저장이 이보다 많으면 점을 작게 그린다 */
const DENSE_FROM = 20;

/**
 * 레이팅 추이 그래프(2026-12-25, 시안 history-3 A안 + B안의 티어 경계선).
 * 최근 저장(최대 50개)을 선으로 잇고, 마지막에 속이 빈 점으로 지금 레이팅을 점선으로 잇는다.
 * 내 저장만 그린다(남의 스냅샷은 읽지 않는다). 날짜별 값은 아래 목록에 글자로 있다.
 */
export function RatingTrendCard({
  rows,
  total,
  current,
  today,
}: {
  /** 최근 저장부터 */
  rows: readonly SkillSnapshotResponse[];
  /** 전체 저장 수 */
  total: number;
  current: number;
  /** 오늘(Asia/Seoul, YYYY-MM-DD) */
  today: string;
}) {
  const t = useTranslations("Rating");
  const trend = ratingTrend(rows, current, today);
  const summary = trend
    ? [
        t("trendAria", { from: rows[rows.length - 1].date, first: formatScore(rows[rows.length - 1].totalScore), now: formatScore(current), count: rows.length }),
        t("trendAriaRange", { min: formatScore(trend.min), max: formatScore(trend.max) }),
        ...(trend.tiers.length > 0 ? [t("trendAriaTiers", { tiers: trend.tiers.map((tier) => tier.name).join(", ") })] : []),
      ].join(" ")
    : "";
  return (
    <section aria-label={t("snapshotTitle")} className="rounded-2xl border border-line bg-card px-4 pt-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-bold text-fg">{t("snapshotTitle")}</h2>
        {/* 그래프는 최근 저장만 그린다. 더 많으면 몇 번까지인지 적는다 */}
        <p className="text-xs text-fg-sub">{total > rows.length ? t("trendRecent", { count: rows.length }) : t("trendCount", { count: total })}</p>
      </div>
      {trend ? (
        <LinePlot
          label={summary}
          dense={rows.length > DENSE_FROM}
          segments={[
            { key: "saved", points: trend.saved },
            { key: "now", points: [trend.saved[trend.saved.length - 1], trend.now], dashed: true },
          ]}
          points={[...trend.saved.map((p) => ({ key: String(p.id), x: p.x, y: p.y })), { key: "now", ...trend.now, hollow: true, value: formatScore(current) }]}
          yTicks={trend.scale.ticks.map((tick) => ({ y: toRatio(tick, trend.scale), text: String(tick) }))}
          xLabels={[...trend.dates.map((d) => ({ key: String(d.id), x: d.x, text: d.text })), { key: "now", x: 1, text: t("now") }]}
          guides={trend.tiers.map((tier) => ({ key: tier.key, y: tier.y, text: tier.name, side: tier.side }))}
        />
      ) : (
        <p className="break-keep pb-4 pt-3 text-sm text-fg-sub">{t("trendTooFew")}</p>
      )}
    </section>
  );
}
