"use client";

import { useTranslations } from "next-intl";
import { SongJacket } from "@/components/SongJacket";
import { ChartBadge } from "@/components/table/Badges";
import type { RecordChart } from "@/components/record/RecordForm";
import { formatTier } from "@/lib/format";
import { useJackets } from "@/lib/jackets";

/** 기록 창 머리: 재킷 · 곡명 · 채보 · 닫기(X). 입력 화면과 저장 결과 화면이 같이 쓴다. */
export function RecordHead({ chart, onClose }: { chart: RecordChart; onClose: () => void }) {
  const t = useTranslations();
  const jackets = useJackets();
  return (
    <div className="flex items-center gap-2.5">
      {/* 재킷(D54): 44px. 곡 id를 모르는 경우(일부 진입 경로)는 그리지 않는다 */}
      {jackets.visible && chart.songId !== undefined ? (
        <SongJacket url={jackets.urlOf(chart.songId)} title={chart.title} className="size-11 rounded-[9px]" />
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-bold leading-[1.3] text-fg">{chart.title}</p>
        <p className="mt-[3px] flex flex-wrap items-center gap-x-2 text-xs text-fg-dim">
          <ChartBadge part={chart.part} difficulty={chart.difficulty} level={chart.level} />
          {chart.tier !== undefined && chart.tier !== null ? (
            <span>
              {t("Song.summaryTier")} <span className="font-num">{formatTier(chart.tier, t)}</span>
            </span>
          ) : null}
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={t("Record.closeDialog")}
        className="-mr-2.5 grid size-11 shrink-0 place-items-center rounded-xl text-fg-sub hover:text-fg"
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}
