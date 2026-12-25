"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { DonutRing } from "@/components/home/ProgressDonut";
import { SONG_CARD, SONG_CARD_TITLE } from "@/components/song/card-style";
import { StageBar, type StageCounts } from "@/components/table/StageBar";
import { TermHelp } from "@/components/TermHelp";
import type { TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import { folderHref } from "@/lib/difficulty-table";
import { EMPTY_MARK, formatTier } from "@/lib/format";
import { HIT_HEAD } from "@/lib/hit-area";
import { percentOf } from "@/lib/progress";
import { nearbyTierGroups, rankInTier } from "@/lib/tier-progress";

/** 단계별 칸의 순서. S 미만(A/B/C 합)은 막대와 같은 A 색을 쓴다 */
const CELLS = [
  { stage: "EXC", pick: (c: StageCounts) => c.exc },
  { stage: "FC", pick: (c: StageCounts) => c.fc },
  { stage: "SS", pick: (c: StageCounts) => c.ss },
  { stage: "S+", pick: (c: StageCounts) => c.sPlus },
  { stage: "S", pick: (c: StageCounts) => c.s },
  { stage: "A", pick: (c: StageCounts) => c.belowS },
] as const;

/** 단계 이름 한 줄. 숫자 칸과 같은 격자에 놓는다 */
function StageHeads() {
  const t = useTranslations("Progress");
  return CELLS.map((cell) =>
    cell.stage === "A" ? (
      <span key={cell.stage} className="whitespace-nowrap font-sans text-fg-dim">
        {t("belowS")}
      </span>
    ) : (
      <span key={cell.stage} data-stage={cell.stage} className="stage-text">
        {cell.stage}
      </span>
    ),
  );
}

/** 단계별 개수 칸. 0이면 색 없이 `-`만 둔다 */
function StageCells({ counts, className }: { counts: StageCounts; className: string }) {
  return CELLS.map((cell) => {
    const count = cell.pick(counts);
    return (
      <span
        key={cell.stage}
        data-stage={cell.stage}
        className={`flex items-center justify-center rounded-[7px] font-num text-sm font-bold ${count > 0 ? "stage-cell" : "text-fg-dim"} ${className}`}
      >
        {count > 0 ? count : "-"}
      </span>
    );
  });
}

/** 화면 읽기용: `EXC 2, FC 2, …`. 칸은 색과 자리로만 단계를 말하므로 글자로 다시 적는다 */
function useStageCountText() {
  const t = useTranslations("Progress");
  return (counts: StageCounts) => CELLS.map((cell) => `${cell.stage === "A" ? t("belowS") : cell.stage} ${cell.pick(counts)}`).join(", ");
}

/**
 * `서열표` 탭의 첫 카드: 이 곡이 속한 난이도의 진행도(2026-12-25).
 * 원형은 기록한 비율과 단계별 몫, 오른쪽은 기록 수·내 평균·이 곡의 순서, 아래는 단계별 개수다.
 * 기준 난이도·추천·레벨은 위의 서열표 요약 줄에 이미 있어서 여기서 되풀이하지 않는다.
 * 숫자는 서열표의 묶음 통계 그대로이고, 순서만 받아 둔 내 달성률끼리 비교한다.
 */
export function TierProgressCard({ group, entry }: { group: TierGroupResponse; entry: TableEntryResponse }) {
  const t = useTranslations();
  const countText = useStageCountText();
  const tier = formatTier(group.tier, t);
  const rank = rankInTier(group, entry);
  const title = t("Song.tierProgress", { tier });
  const row = "flex items-baseline justify-between gap-2";
  const value = "font-num font-bold text-fg";
  return (
    <section aria-label={title} className={SONG_CARD}>
      <div className="flex items-center gap-3.5">
        <DonutRing progress={group} motionKey="song-tier-donut" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className={SONG_CARD_TITLE}>{title}</h2>
            {/* 미정 묶음은 폴더 화면이 없다 */}
            {group.tier !== null ? (
              <Link href={folderHref(group.tier)} className={`shrink-0 text-xs text-fg-sub hover:text-fg ${HIT_HEAD}`}>
                {t("Song.openFolder")} <span aria-hidden="true">›</span>
              </Link>
            ) : null}
          </div>
          <dl className="mt-2 flex flex-col gap-[5px] text-[13px] leading-5">
            <div className={row}>
              <dt className="text-fg-sub">{t("Song.progressRecord")}</dt>
              <dd className="font-num text-fg-dim">
                {t.rich("Song.progressCount", { recorded: group.recorded, total: group.total, b: (chunks) => <b className="text-fg">{chunks}</b> })}
              </dd>
            </div>
            <div className={row}>
              <dt className="text-fg-sub">{t("Song.myAverage")}</dt>
              <dd className={value}>{group.averageRecorded === null ? EMPTY_MARK : `${group.averageRecorded.toFixed(2)}%`}</dd>
            </div>
            <div className={row}>
              <dt className="text-fg-sub">{t("Song.thisSong")}</dt>
              <dd className={value}>{rank ? t("Song.rankInTier", { count: rank.count, rank: rank.rank }) : t("Song.noRecord")}</dd>
            </div>
          </dl>
        </div>
      </div>
      <p className="sr-only">{countText(group)}</p>
      <div aria-hidden="true" className="mt-3.5 grid grid-cols-6 gap-x-[3px] gap-y-[5px] text-center font-num text-[11px] font-bold">
        <StageHeads />
        <StageCells counts={group} className="h-8" />
      </div>
    </section>
  );
}

/** 폴더 줄과 머리의 격자: 난이도 · 달성 · 단계 6칸 */
const FOLDER_GRID = "grid grid-cols-[50px_38px_repeat(6,minmax(0,1fr))] items-center gap-[3px] text-center";

/**
 * `폴더별 진행`: 이 곡의 난이도를 가운데 두고 앞뒤 2개씩, 높은 난이도부터(2026-12-25). 줄을 누르면 그 폴더로 간다.
 * 지금 난이도는 배경과 왼쪽 막대로 강조하고 `aria-current`로도 알린다.
 */
export function NearbyFolders({ groups, tier }: { groups: readonly TierGroupResponse[]; tier: number | null }) {
  const t = useTranslations();
  const countText = useStageCountText();
  const rows = nearbyTierGroups(groups, tier);
  if (rows.length === 0) {
    return null;
  }
  return (
    <section aria-label={t("Song.folderProgress")} className={`${SONG_CARD} pb-0`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className={SONG_CARD_TITLE}>{t("Song.folderProgress")}</h2>
        <TermHelp term="ratingConstant" label={t("Song.ratingConstant")} align="right" />
      </div>
      <div aria-hidden="true" className={`${FOLDER_GRID} mt-2.5 font-num text-[11px] font-bold`}>
        <span className="text-left font-sans text-fg-dim">{t("Progress.colRange")}</span>
        <span className="font-sans text-fg-dim">{t("Progress.colAchieve")}</span>
        <StageHeads />
      </div>
      <ul className="-mx-4 mt-1 overflow-hidden rounded-b-2xl">
        {rows.map((group, index) => {
          const current = group.tier === tier;
          const label = formatTier(group.tier, t);
          return (
            <li key={label} className="border-t border-row-line first:border-t-0">
              <Link
                href={folderHref(group.tier)}
                aria-current={current ? "true" : undefined}
                aria-label={`${t("Song.folderRowAria", { tier: label, recorded: group.recorded, total: group.total })}, ${countText(group)}`}
                className={`motion-press relative block px-4 pb-[9px] pt-2 hover:bg-table-head ${current ? "bg-table-head" : ""}`}
              >
                {current ? <span aria-hidden="true" data-testid="current-folder" className="absolute inset-y-0 left-0 w-[3px] bg-fg" /> : null}
                <span className={FOLDER_GRID}>
                  <span className="text-left font-num text-base font-bold leading-[1.1] text-fg">
                    {label}
                    <span className="mt-0.5 block text-[11px] font-medium text-fg-dim">
                      {group.recorded}/{group.total}
                    </span>
                  </span>
                  <span className="font-num text-[13px] font-bold text-fg">{percentOf(group.recorded, group.total)}%</span>
                  <StageCells counts={group} className="h-7" />
                </span>
                <StageBar counts={group} total={group.total} className="stage-track mt-[7px] h-1" motionKey={`song-folder:${label}`} motionIndex={index} />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
