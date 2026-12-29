import { chartTierAttrs, chartTierStart, PLAYER_TIER_MINS, RATED_CHART_COUNT } from "@/lib/chart-tier";
import { NEXT_SEASON_CHART_COUNT, nextSeasonChartScore, nextSeasonGuideRows } from "@/lib/next-season-guide";
import { chartScore, guideRows, GUIDE_RATES } from "@/lib/rating-guide";
import { useTranslations } from "next-intl";

/**
 * 레이팅 상수표: 기준 난이도(행) × 달성률(열)의 채보 점수. 칸 색은 점수에 따른 그라데이션이다.
 * 숫자는 항상 칸 안에 글자로 있으므로 색만으로 값을 전달하지 않는다. 칸의 배경·글자색은 점수로 계산한 값이라
 * 테마(다크/라이트)와 무관하다(글자색은 배경 밝기에 맞춰 검정/흰색, 대비 4.5 이상).
 * 지금 시즌 표는 서버 컴포넌트로 그린다: 계산은 빌드/요청 시 한 번 하고, 브라우저에는 완성된 표만 간다.
 * season: 다음 시즌 모드(D133)의 표. 점수 식과 색 기준(÷ 50)만 다르다. 이때는 브라우저가 그린다(GuideScoreTable).
 */
export function ConstantTable({ season = false }: { season?: boolean }) {
  const t = useTranslations();
  const rows = season ? nextSeasonGuideRows() : guideRows();
  const scoreOf = season ? nextSeasonChartScore : chartScore;
  const chartCount = season ? NEXT_SEASON_CHART_COUNT : RATED_CHART_COUNT;
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card px-2 py-3">
      <table className="w-full table-fixed border-separate border-spacing-0.5 text-center">
        <caption className="sr-only">{season ? t("Season.tableCaption") : t("Guide.tableCaption")}</caption>
        <colgroup>
          <col className="w-11" />
          <col className="w-9" />
          {GUIDE_RATES.map((rate) => (
            <col key={rate} />
          ))}
        </colgroup>
        <thead>
          <tr className="text-[11px] font-normal leading-tight text-fg-dim">
            <th scope="col" className="pb-1.5 font-normal">
              {t.rich("Guide.colTier", { br: () => <br /> })}
            </th>
            <th scope="col" className="pb-1.5 font-normal">
              {t.rich("Guide.colConst", { br: () => <br /> })}
            </th>
            {GUIDE_RATES.map((rate) => (
              <th key={rate} scope="col" className="pb-1.5 font-normal">
                {rate}%
                {rate === 80 ? (
                  <>
                    <br />
                    (S)
                  </>
                ) : null}
                {rate === 95 ? (
                  <>
                    <br />
                    (SS)
                  </>
                ) : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.tier}>
              <th scope="row" className="font-num text-[13px] font-bold text-fg">
                {row.tier}
              </th>
              <td className="font-num text-[11px] text-fg-sub">{row.constant}</td>
              {row.cells.map((cell) => (
                // 색은 반올림 전 점수로 정한다(표에는 정수로 반올림한 값이 보이지만 서버 비교는 소수 그대로다)
                <td
                  key={cell.rate}
                  {...chartTierAttrs(scoreOf(Math.round(Number(row.tier) * 10), cell.rate), chartCount)}
                  className="chart-cell font-num py-1.5 text-xs font-semibold"
                >
                  {cell.score}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="space-y-2 px-1">
        <p className="text-[11px] text-fg-dim">{season ? t("Season.tableLegend") : t("Guide.legend")}</p>
        <ul className="grid grid-cols-5 gap-x-1 gap-y-1.5">
          {PLAYER_TIER_MINS.map((tier) => (
            <li key={tier.key} className="flex flex-col items-center gap-0.5">
              <span aria-hidden="true" data-tier={tier.key} className="chart-swatch block h-3 w-full max-w-9 rounded-sm" />
              <span className="font-num text-[10px] text-fg-dim">
                {chartTierStart(tier.min, chartCount)}
                {tier.key === "HSB" ? "~" : ""}
              </span>
              <span className="sr-only">{tier.name}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
