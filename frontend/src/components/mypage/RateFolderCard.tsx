"use client";

import Link from "next/link";
import { useState } from "react";
import { BarFill } from "@/components/BarFill";
import { Collapse } from "@/components/Collapse";
import { StageCells } from "@/components/mypage/StageCells";
import { StageBar } from "@/components/table/StageBar";
import { groupStage } from "@/components/table/TierGroupSection";
import type { RateBucketKey, RateFolderResponse } from "@/lib/api-types";
import {
  bucketBadges,
  bucketCount,
  bucketListHref,
  bucketStage,
  BUCKETS,
  bucketLabel,
  folderAverage,
  folderLabel,
  folderStageCounts,
  formatFolderAverage,
  type StatsAxis,
} from "@/lib/rate-folders";
import { EMPTY_MARK } from "@/lib/format";
import { stagger } from "@/lib/motion";
import type { AchievementStage } from "@/lib/types";
import { useTranslations } from "next-intl";

/**
 * 구간 앞 칩 글자. A 미만(B·C)은 합쳐서 보이고, 미플레이는 단계가 없다.
 * 85 ~ 89.99%는 S+의 시작점(87.50, D83)이 가운데라 두 단계가 섞인다. 그래서 여기 없고 MixedStageChip이 그린다.
 */
const BUCKET_CHIP: Record<Exclude<RateBucketKey, "R85">, string> = {
  R95: "SS",
  R90: "S+",
  R80: "S",
  R73: "A",
  BELOW: "B·C",
  UNPLAYED: "–",
};

/**
 * 폴더 한 줄의 내용(48px): 이름 · 단계 막대 · `기록/전체` · 평균 · 끝 표시. 모바일 목록과 데스크톱 왼쪽 목록이 같이 쓴다.
 * 폴더의 채보를 모두 플레이했고 모두 같은 단계 이상이면 숫자 아래에 `SS↑`처럼 적는다(색만으로 전달하지 않는다).
 * 막대는 장식이다. 단계별 개수는 펼친 안(데스크톱은 오른쪽 상세)에 글자로 있다.
 */
export function FolderRowContent({
  axis,
  folder,
  includeZero,
  index,
  end,
}: {
  axis: StatsAxis;
  folder: RateFolderResponse;
  includeZero: boolean;
  index?: number;
  /** 줄 끝의 장식 글자(`▾` 등) */
  end: string;
}) {
  const t = useTranslations("MyPage");
  const tRoot = useTranslations(); // folderLabel은 전체 문구 사전을 받는다
  const counts = folderStageCounts(folder);
  const reached = groupStage(counts);
  const average = folderAverage(folder, includeZero);
  return (
    <span className={`grid min-h-12 w-full items-center gap-[9px] px-3.5 ${axis === "level" ? "grid-cols-[74px_minmax(0,1fr)_auto_54px_10px]" : "grid-cols-[40px_minmax(0,1fr)_48px_54px_10px]"}`}>
      <span className={`whitespace-nowrap font-num font-bold text-fg ${axis === "level" ? "text-[13px]" : "text-base"}`}>{folderLabel(axis, folder.key, tRoot)}</span>
      <StageBar counts={counts} total={folder.total} className="stage-track h-[7px]" motionKey={`folder:${axis}:${folder.key}`} motionIndex={index} />
      <span className="flex flex-col items-end whitespace-nowrap font-num text-xs leading-tight text-fg-sub">
        <span>
          <span className="sr-only">{t("rowRecorded")} </span>
          {folder.recorded}/{folder.total}
        </span>
        {reached ? (
          <span data-stage={reached} className="stage-text text-[10px] font-bold">
            <span className="sr-only">{t("allAtLeast", { stage: reached })}</span>
            <span aria-hidden="true">{reached === "EXC" ? reached : `${reached}↑`}</span>
          </span>
        ) : null}
      </span>
      <span className="text-right font-num text-sm font-bold text-fg">
        <span className="sr-only">{t("rowAverage")} </span>
        {average === null ? EMPTY_MARK : `${average.toFixed(1)}%`}
      </span>
      <span aria-hidden="true" className="text-[11px] text-fg-dim">
        {end}
      </span>
    </span>
  );
}

/**
 * 폴더(레벨 폴더 또는 서열표 난이도) 한 줄. 누르면 그 자리에서 단계별 개수와 달성률 구간 7개가 펼쳐진다.
 * 구간을 누르면 그 폴더·구간의 채보 목록 화면으로 간다.
 * 줄의 평균은 소수 첫째 자리로 줄여 적고, 정확한 값(둘째 자리)은 펼친 안에 있다(2026-12-25, 시안 stats-3 B안).
 */
export function RateFolderCard({ axis, folder, includeZero, index }: { axis: StatsAxis; folder: RateFolderResponse; includeZero: boolean; index?: number }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const title = folderLabel(axis, folder.key, t);
  const reached = groupStage(folderStageCounts(folder));
  const bodyId = `rate-folder-${axis}-${folder.key.toFixed(2)}`;

  return (
    <section aria-label={t("MyPage.folderAria", { axis, title })} className="border-b border-row-line last:border-b-0">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((v) => !v)}
          data-stage={reached ?? undefined}
          className={`relative flex w-full text-left hover:bg-table-head ${reached ? "stage-tint" : ""}`}
        >
          {reached ? <span className="stage-bar absolute inset-y-0 left-0 w-1" aria-hidden="true" /> : null}
          <FolderRowContent axis={axis} folder={folder} includeZero={includeZero} index={index} end={open ? "▴" : "▾"} />
        </button>
      </h3>
      <Collapse open={open} id={bodyId}>
        {() => (
          <div className="border-t border-row-line bg-table-head/40">
            <FolderFigures folder={folder} includeZero={includeZero} className="px-3.5 pt-3" />
            <BucketList axis={axis} folder={folder} />
          </div>
        )}
      </Collapse>
    </section>
  );
}

/** 펼친 폴더의 머리: `기록 n/전체`와 정확한 평균, 단계별 개수 6칸 */
export function FolderFigures({ folder, includeZero, className = "" }: { folder: RateFolderResponse; includeZero: boolean; className?: string }) {
  const t = useTranslations("MyPage");
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <p className="flex items-baseline justify-between gap-3 text-xs text-fg-sub">
        <span>{t("recordedCount", { recorded: folder.recorded, total: folder.total })}</span>
        <span>
          {t.rich("averageRich", { n: (c) => <span className="font-num font-semibold text-fg">{c}</span>, value: formatFolderAverage(folderAverage(folder, includeZero)) })}
        </span>
      </p>
      <StageCells counts={folderStageCounts(folder)} />
    </div>
  );
}

/**
 * 달성률 구간 7개(막대 + 개수) 목록. 모바일 아코디언과 데스크톱 우측 상세가 같이 쓴다. 구간을 누르면 채보 목록 화면으로 간다.
 * className으로 배치(세로 목록 / 2열 격자)만 바꾼다.
 */
export function BucketList({ axis, folder, className = "flex flex-col gap-1.5 p-2.5" }: { axis: StatsAxis; folder: RateFolderResponse; className?: string }) {
  const t = useTranslations();
  const title = folderLabel(axis, folder.key, t);
  const badges = bucketBadges(folder, "R95");
  return (
    <ul aria-label={t("MyPage.bucketsAria", { title })} className={className}>
      {BUCKETS.map(({ key }, index) => {
        const s = stagger(index);
        const label = bucketLabel(key, t);
        const count = bucketCount(folder, key);
        const stage = bucketStage(key);
        // 막대는 구간 안의 단계로 나눠 칠한다: 95~100은 MAX(EXC) · FC · SS 순, 나머지는 한 칸. 칸 너비는 폴더 전체 채보 대비다
        const segments = (key === "R95"
          ? [
              { key: "EXC", stage: "EXC" as const, count: badges.max },
              { key: "FC", stage: "FC" as const, count: badges.fc },
              { key: "SS", stage: "SS" as const, count: count - badges.max - badges.fc },
            ]
          : [{ key, stage, count }]
        ).filter((seg) => seg.count > 0);
        return (
          <li key={key} style={s.style} className={`rounded-lg border border-row-line bg-table-head/40 ${s.className}`}>
            <Link
              href={bucketListHref(axis, folder.key, key)}
              className="motion-press flex flex-col gap-1.5 px-3 py-2 hover:bg-table-head"
              aria-label={t("MyPage.bucketOpenAria", { label: bucketLabel(key, t), count })}
            >
              <span className="flex items-center gap-2">
                {/* 단계 글자를 채운 칩으로 같이 보인다(색만으로 구분하지 않는다) */}
                {key === "R85" ? (
                  <MixedStageChip stages={["S", "S+"]} />
                ) : (
                  <span
                    data-stage={stage ?? undefined}
                    className={`inline-flex min-w-9 justify-center rounded px-1.5 py-px font-num text-[11px] font-bold ${stage ? "stage-chip" : "border border-ctl text-fg-dim"}`}
                  >
                    {BUCKET_CHIP[key]}
                  </span>
                )}
                <span className="text-sm text-fg">{label}</span>
                <span className="ml-auto flex items-baseline gap-1 text-sm text-fg">
                  <span className="font-num font-semibold">{count}</span>
                  <span className="text-xs text-fg-sub">{t("MyPage.songUnit")}</span>
                  <span aria-hidden="true" className="ml-1 text-fg-dim">›</span>
                </span>
              </span>
              {/* 이어진 막대라 칸마다가 아니라 막대 전체가 한 번에 열린다. 구간 7개는 모두 한도(8) 안이다 */}
              <BarFill decorative motionKey={`bucket:${axis}:${folder.key}:${key}`} index={index} className="flex h-[5px] overflow-hidden rounded-full bg-table-head">
                {segments.map((seg) => (
                  <span
                    key={seg.key}
                    data-stage={seg.stage ?? undefined}
                    data-segment={seg.key}
                    className={`h-full ${seg.stage ? "stage-bar" : "bg-chip-line"}`}
                    style={{ width: `${folder.total > 0 ? (seg.count / folder.total) * 100 : 0}%` }}
                  />
                ))}
              </BarFill>
              {key === "R95" ? (
                <span className="flex gap-1.5 text-[11px]">
                  <span data-stage="EXC" className={`stage-text border-l-2 border-current pl-1.5 font-num font-bold ${badges.max === 0 ? "opacity-50" : ""}`}>
                    MAX {badges.max}
                  </span>
                  <span data-stage="FC" className={`stage-text border-l-2 border-current pl-1.5 font-num font-bold ${badges.fc === 0 ? "opacity-50" : ""}`}>
                    FC {badges.fc}
                  </span>
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** 두 단계가 섞인 구간의 칩: 한 칩을 나눠 칸마다 자기 단계 색을 쓴다. 읽는 이름은 `S, S+`처럼 한 번에 읽는다. */
function MixedStageChip({ stages }: { stages: readonly AchievementStage[] }) {
  return (
    <span role="img" aria-label={stages.join(", ")} className="inline-flex overflow-hidden rounded font-num text-[11px] font-bold">
      {stages.map((stage) => (
        <span key={stage} data-stage={stage} className="stage-chip px-1.5 py-px">
          {stage}
        </span>
      ))}
    </span>
  );
}
