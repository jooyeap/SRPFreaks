import { LinePlot } from "@/components/charts/LinePlot";
import { toRatio } from "@/lib/line-plot";
import { tierAveragePlot, type TierAverage } from "@/lib/tier-averages";
import { useTranslations } from "next-intl";

/** 난이도가 이보다 많으면 점을 작게 그린다 */
const DENSE_FROM = 15;

/**
 * 난이도별 내 평균 그래프(2026-12-25, 시안 stats-3 B안). 기록 있는 채보의 평균만 그린다.
 * 기록이 없는 난이도는 0으로 그리지 않고 비운다(점도 없고 선도 끊긴다).
 */
export function TierAverageCard({ items }: { items: readonly TierAverage[] }) {
  const t = useTranslations("MyPage");
  const plot = tierAveragePlot(items);
  return (
    <section aria-label={t("tierAverageTitle")} className="rounded-2xl border border-line bg-card px-4 pt-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-bold text-fg">{t("tierAverageTitle")}</h2>
        <p className="text-xs text-fg-sub">{t("recordedOnly")}</p>
      </div>
      {plot ? (
        <LinePlot
          label={t("tierAverageAria", { summary: plot.points.map((p) => `${p.tier.toFixed(1)} ${p.average.toFixed(1)}%`).join(", ") })}
          dense={items.length >= DENSE_FROM}
          segments={plot.runs.map((run, i) => ({ key: String(i), points: run }))}
          points={plot.points.map((p) => ({ key: p.tier.toFixed(1), x: p.x, y: p.y, value: p.showValue ? p.average.toFixed(1) : undefined }))}
          yTicks={plot.scale.ticks.map((tick) => ({ y: toRatio(tick, plot.scale), text: String(tick) }))}
          xLabels={plot.xLabels.map((l) => ({ key: l.tier.toFixed(1), x: l.x, text: l.tier.toFixed(1) }))}
        />
      ) : (
        <p className="break-keep pb-4 pt-3 text-sm text-fg-sub">{t("tierAverageEmpty")}</p>
      )}
    </section>
  );
}
