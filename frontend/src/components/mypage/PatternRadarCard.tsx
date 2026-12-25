import { patternLabel } from "@/lib/chart-labels";
import {
  fewestPattern,
  formatPatternAverage,
  RADAR_ANGLES,
  radarGeometry,
  type PatternStat,
} from "@/lib/pattern-radar";
import { polarPoint } from "@/lib/rival-charts";
import { useTranslations } from "next-intl";

const WIDTH = 160;
const HEIGHT = 142;
const CX = 80;
const CY = 70;
const RADIUS = 50;
/** 축 이름과 바깥 원 사이 */
const NAME_GAP = 7;

/**
 * 속성별 달성률(D127, 2026-12-25 개정): 왼쪽 작은 레이더 + 오른쪽 속성·곡 수·평균 네 줄 + 도전 안내.
 * 내 기록만 쓴다(다른 유저 값·비교선 없음). 계산이 끝난 값을 그리기만 한다(불러오기는 TableStatsCards).
 */
export function PatternRadarView({ stats }: { stats: readonly PatternStat[] }) {
  const t = useTranslations();
  const geo = radarGeometry(stats, CX, CY, RADIUS);
  const fewest = fewestPattern(stats);
  const name = (s: PatternStat) => patternLabel(s.key, t);
  const summary = stats
    .map((s) =>
      s.average === null
        ? t("MyPage.patternAxisNone", { pattern: name(s) })
        : t("MyPage.patternAxisText", { pattern: name(s), count: s.played, average: formatPatternAverage(s.average) }),
    )
    .join(", ");

  return (
    <section aria-label={t("MyPage.patternTitle")} className="flex flex-col gap-2 rounded-2xl border border-line bg-card px-4 py-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-bold text-fg">{t("MyPage.patternTitle")}</h2>
        <p className="text-xs text-fg-sub">{t("MyPage.recordedOnly")}</p>
      </div>

      <div className="flex items-center gap-2.5 md:gap-6">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={t("MyPage.patternAria", { summary })} className="h-auto w-[140px] shrink-0 md:w-[180px]">
          {geo.rings.map((ring) => (
            <polygon
              key={ring.tick}
              points={ring.points}
              fill="none"
              className={ring.tick === 100 ? "stroke-chip-line" : "stroke-row-line"}
              strokeWidth={1}
            />
          ))}
          <polygon points={geo.polygon} className="fill-check-line stroke-check-line" fillOpacity={0.2} strokeWidth={1.5} strokeLinejoin="round" />
          {geo.vertices.map((v) => (
            <circle
              key={v.key}
              data-key={v.key}
              data-hollow={v.hollow ? "true" : "false"}
              cx={v.point.x}
              cy={v.point.y}
              r={3.5}
              // 5곡 미만은 빈 점(색만으로 구분하지 않는다: 줄의 "아직 적어요" 글자도 같이 있다)
              className={v.hollow ? "fill-card stroke-check-line" : "fill-check-line stroke-card"}
              strokeWidth={v.hollow ? 2 : 1}
            />
          ))}
          {stats.map((s) => {
            const angle = RADAR_ANGLES[s.key];
            const p = polarPoint(CX, CY, RADIUS + NAME_GAP, angle);
            const side = angle === 0 ? "start" : angle === 180 ? "end" : "middle";
            return (
              <text key={s.key} data-axis={s.key} x={p.x} y={p.y + (angle === -90 ? 0 : angle === 90 ? 8 : 4)} textAnchor={side} className="fill-fg-sub text-[12px]">
                {name(s)}
              </text>
            );
          })}
        </svg>

        <ul className="min-w-0 flex-1">
          {stats.map((s) => (
            <li key={s.key} data-row={s.key} data-few={s.few ? "true" : "false"} className="flex min-h-[31px] items-center gap-2 border-b border-row-line py-1 last:border-b-0">
              <span className="shrink-0 whitespace-nowrap text-[13px] font-bold text-fg">{name(s)}</span>
              <span className="min-w-0 text-xs leading-tight text-fg-sub">
                {t("MyPage.patternCount", { count: s.played })}
                {s.few ? <span className="block text-[11px] text-fg-dim">{t("MyPage.patternFew")}</span> : null}
              </span>
              <span className={`ml-auto font-num text-[15px] font-bold ${s.few ? "text-fg-sub" : "text-fg"}`}>
                {formatPatternAverage(s.average)}
                {s.average === null ? "" : "%"}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {fewest ? (
        <p data-hint={fewest.key} className="break-keep rounded-xl bg-table-head px-4 py-3 text-sm text-fg">
          {t("MyPage.patternHint", { pattern: name(fewest), count: fewest.played })}
        </p>
      ) : null}
    </section>
  );
}
