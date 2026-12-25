import Link from "next/link";
import type { ReactNode } from "react";
import { SongJacket } from "@/components/SongJacket";
import { ChartBadge } from "@/components/table/Badges";
import type { SetlistItemResponse } from "@/lib/api-types";
import { patternLabel } from "@/lib/chart-labels";
import { EMPTY_MARK, formatRate, formatTier } from "@/lib/format";
import { HIT_TITLE } from "@/lib/hit-area";
import { useJackets } from "@/lib/jackets";
import { useTranslations } from "next-intl";

type LineChart = Pick<SetlistItemResponse, "songId" | "title" | "part" | "difficulty" | "level" | "pattern" | "tier" | "mine">;

/**
 * 세트리스트의 한 줄(담은 곡·추천 공통, 2026-12-25, 시안 setlist-final): 재킷 42px · 곡명 · `채보 칩  단일 6.4` · 오른쪽 버튼.
 *
 * 채보 정보 줄은 자리가 모자라면 다음 줄로 넘어간다.
 * 그래서 좁은 폰(320px)에서도 글자가 오른쪽 버튼과 겹치지 않는다.
 * 아직 완료하지 않았어도 내 최고 기록이 있으면 같은 줄에 단계와 달성률을 적는다(`showMine`).
 */
export function SetlistLine({
  chart,
  href,
  done,
  showMine,
  foot,
  aside,
}: {
  chart: LineChart;
  href: string;
  /** 담은 곡의 완료 여부. 완료면 재킷 위에 ✓를 얹는다(오른쪽에 `완료` 글자도 있다) */
  done?: boolean;
  showMine: boolean;
  /** 정보 줄 아래 한 줄(추천 이유) */
  foot?: ReactNode;
  aside: ReactNode;
}) {
  const t = useTranslations();
  const jackets = useJackets();
  return (
    <li data-done={done === undefined ? undefined : done ? "true" : "false"} className="flex min-h-[62px] items-center gap-2 border-t border-row-line px-3 py-2 first:border-t-0">
      {jackets.visible ? (
        <SongJacket url={jackets.urlOf(chart.songId)} title={chart.title} className="size-[42px] rounded-lg">
          {done ? (
            <span aria-hidden="true" className="absolute inset-0 grid place-items-center bg-black/55 text-white">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12l5 5 9-10" />
              </svg>
            </span>
          ) : null}
        </SongJacket>
      ) : null}
      <div className="min-w-0 flex-1">
        {/* 말줄임(truncate)은 넓힌 누르는 영역(::after)이 잘리지 않게 안쪽 글자 칸에 둔다 */}
        <Link href={href} className={`block text-sm font-semibold leading-[18px] text-fg hover:underline ${HIT_TITLE}`}>
          <span className="block truncate">{chart.title}</span>
        </Link>
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs leading-[18px] text-fg-sub">
          <ChartBadge part={chart.part} difficulty={chart.difficulty} level={chart.level} compact />
          <span className="whitespace-nowrap">
            <span className="sr-only">{t("Chart.patternSr")} </span>
            {chart.pattern ? patternLabel(chart.pattern, t) : EMPTY_MARK} <span className="sr-only">{t("Chart.tierSr")} </span>
            <span className="font-num">{formatTier(chart.tier, t)}</span>
          </span>
          {showMine && chart.mine ? (
            <span data-stage={chart.mine.stage} className="stage-text whitespace-nowrap font-num font-bold">
              <span className="sr-only">{t("Setlist.myBest")} </span>
              {chart.mine.stage} {formatRate(chart.mine.rate)}
            </span>
          ) : null}
        </p>
        {foot}
      </div>
      {aside}
    </li>
  );
}
