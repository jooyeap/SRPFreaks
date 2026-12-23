"use client";

import { useQuery } from "@tanstack/react-query";
import { ErrorRetry } from "@/components/ErrorRetry";
import { Skeleton } from "@/components/Skeleton";
import { allGroupsKey, fetchAllTierGroups, fetchDifficultyTables, pickRatingTable, tableKeys } from "@/lib/difficulty-table";
import { patternLabel } from "@/lib/chart-labels";
import {
  barRatios,
  fewestPattern,
  formatPatternAverage,
  patternStats,
  RADAR_ANGLES,
  radarGeometry,
  RADAR_TICKS,
  tickRatio,
  type PatternStat,
} from "@/lib/pattern-radar";
import { polarPoint } from "@/lib/rival-charts";
import { useSkeletonFade } from "@/lib/use-skeleton-fade";
import { useTranslations } from "next-intl";

const WIDTH = 320;
const HEIGHT = 286;
const CX = 160;
const CY = 146;
const RADIUS = 72;
// 좌우 글자는 점에서 이만큼 떨어뜨려, 360px 폭에서도 왼쪽(삼중)·오른쪽(복합) 글자가 레이더 면과 겹치지 않게 한다
const SIDE_GAP = 12;

/**
 * 속성별 달성률(D127): 내 속성별 레이더 + 곡 수 막대 + 도전 안내. 내 기록만 쓴다(다른 유저 값·비교선 없음).
 * 서열표 전체 채보를 한 번 받아(곡 상세·레이팅 화면과 같은 쿼리 키라 캐시를 함께 쓴다) 화면에서 계산한다.
 */
export function PatternRadarCard({ userId }: { userId: number }) {
  const t = useTranslations();
  const tables = useQuery({
    queryKey: tableKeys.list,
    queryFn: ({ signal }) => fetchDifficultyTables(signal),
    select: pickRatingTable,
  });
  const tableId = tables.data?.id ?? null;
  const groups = useQuery({
    queryKey: allGroupsKey(userId, tableId ?? 0),
    queryFn: ({ signal }) => fetchAllTierGroups(tableId ?? 0, signal),
    enabled: tableId !== null,
  });
  const fade = useSkeletonFade(groups.isPending && tableId !== null);

  if (tables.isSuccess && tableId === null) return null; // 서열표가 없으면 이 카드도 없다(아래 목록이 안내한다)
  if (tables.isError || groups.isError) {
    return (
      <ErrorRetry
        onRetry={() => void (tables.isError ? tables.refetch() : groups.refetch())}
        retrying={tables.isFetching || groups.isFetching}
      >
        {t("MyPage.patternFailed")}
      </ErrorRetry>
    );
  }
  // 불러온 뒤 아래 내용이 덜컥 움직이지 않게 2단 카드 높이에 맞춘다.
  // 레이더가 md에서는 반 칸 폭, lg부터는 최대 폭이라 높이가 둘로 나뉜다.
  if (!groups.data) return <Skeleton label={t("MyPage.patternLoading")} className="h-[26rem] md:h-[23rem] lg:h-[27.5rem]" />;
  return (
    <div className={fade}>
      <PatternRadarView stats={patternStats(groups.data)} />
    </div>
  );
}

/** 계산이 끝난 값을 그리기만 한다(테스트가 서버 없이 바로 그릴 수 있게 따로 뗐다). */
export function PatternRadarView({ stats }: { stats: readonly PatternStat[] }) {
  const t = useTranslations();
  const geo = radarGeometry(stats, CX, CY, RADIUS);
  const ratios = barRatios(stats);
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
    <section aria-label={t("MyPage.patternTitle")} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-num text-[17px] font-bold text-fg">{t("MyPage.patternTitle")}</h2>
        <p className="text-[11px] text-fg-dim">{t("MyPage.patternSub")}</p>
      </div>

      {/*
        폭을 제한하지 않으면 PC에서 레이더가 화면보다 커진다.
        그래서 26rem까지만 키우고, md부터는 막대 목록을 오른쪽에 둔다.
      */}
      <div className="flex flex-col gap-3 md:grid md:grid-cols-2 md:items-center md:gap-8">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={t("MyPage.patternAria", { summary })}
          className="mx-auto h-auto w-full max-w-[26rem]"
        >
          {geo.rings.map((ring) => (
            <polygon
              key={ring.tick}
              points={ring.points}
              fill="none"
              className={ring.tick === 100 ? "stroke-chip-line" : "stroke-row-line"}
              strokeWidth={1}
            />
          ))}
          {stats.map((s) => {
            const end = polarPoint(CX, CY, RADIUS, RADAR_ANGLES[s.key]);
            return <line key={s.key} x1={CX} y1={CY} x2={end.x} y2={end.y} className="stroke-row-line" strokeWidth={1} strokeDasharray="2 3" />;
          })}
          {/* 눈금 숫자는 맨 위 축 오른쪽에 둔다 */}
          {RADAR_TICKS.map((tick) => (
            <text key={tick} x={CX + 4} y={CY - RADIUS * tickRatio(tick) + 3} className="fill-fg-dim font-num text-[9px]">
              {tick}
            </text>
          ))}
          <polygon points={geo.polygon} className="fill-check-line stroke-check-line" fillOpacity={0.2} strokeWidth={1.5} strokeLinejoin="round" />
          {geo.vertices.map((v) => (
            <circle
              key={v.key}
              data-key={v.key}
              data-hollow={v.hollow ? "true" : "false"}
              cx={v.point.x}
              cy={v.point.y}
              r={v.hollow ? 4.5 : 4}
              // 5곡 미만은 빈 점(색만으로 구분하지 않는다: 줄의 "아직 적어요" 글자도 같이 있다)
              className={v.hollow ? "fill-card stroke-check-line" : "fill-check-line stroke-card"}
              strokeWidth={v.hollow ? 2 : 1}
            />
          ))}
          {stats.map((s) => {
            const angle = RADAR_ANGLES[s.key];
            const p = polarPoint(CX, CY, RADIUS, angle);
            const side = angle === 0 ? "start" : angle === 180 ? "end" : "middle";
            const x = side === "start" ? p.x + SIDE_GAP : side === "end" ? p.x - SIDE_GAP : p.x;
            const [nameY, avgY] = angle === -90 ? [p.y - 34, p.y - 15] : angle === 90 ? [p.y + 22, p.y + 41] : [p.y - 4, p.y + 15];
            return (
              <g key={s.key} data-axis={s.key} data-few={s.few ? "true" : "false"}>
                <text x={x} y={nameY} textAnchor={side} className={`text-[11px] ${s.few ? "fill-fg-dim" : "fill-fg"}`}>
                  {t("MyPage.patternAxis", { pattern: name(s), count: s.played })}
                </text>
                <text x={x} y={avgY} textAnchor={side} className={`font-num text-[17px] font-bold ${s.few ? "fill-fg-sub" : "fill-check-fg"}`}>
                  {formatPatternAverage(s.average)}
                </text>
              </g>
            );
          })}
        </svg>

        <ul className="flex flex-col border-t border-row-line md:border-t-0">
          {stats.map((s, i) => (
            <li key={s.key} data-row={s.key} className="grid grid-cols-[3rem_1fr_3.5rem] items-center gap-x-3 border-b border-row-line py-2.5">
              <span className="text-[15px] font-bold text-fg">{name(s)}</span>
              <div className="flex flex-col gap-1">
                {/* 막대는 장식이다. 같은 숫자가 아래 글자에 있다. 5곡 미만은 점선 막대 */}
                <div className="h-2 rounded-full bg-table-head" aria-hidden="true">
                  <div
                    data-bar={s.key}
                    className={`h-full rounded-full ${s.few ? "border border-dashed border-check-line" : "bg-check-line"}`}
                    style={{ width: `${Math.max(s.few ? 8 : 0, ratios[i] * 100)}%` }}
                  />
                </div>
                <span className="text-[11px] text-fg-dim">
                  {t("MyPage.patternPlayed", { count: s.played })}
                  {s.few ? ` · ${t("MyPage.patternFew")}` : ""}
                </span>
              </div>
              <span className={`text-right font-num text-[17px] font-bold ${s.few ? "text-fg-sub" : "text-fg"}`}>{formatPatternAverage(s.average)}</span>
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
