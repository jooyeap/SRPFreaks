"use client";

import { useState } from "react";
import { BucketList, FolderRowContent } from "@/components/mypage/RateFolderCard";
import { StageCells } from "@/components/mypage/StageCells";
import { FOLDERS_PER_PAGE, Pager, usePaged } from "@/components/Pager";
import { StageBar } from "@/components/table/StageBar";
import { groupStage } from "@/components/table/TierGroupSection";
import type { RateFolderResponse } from "@/lib/api-types";
import { folderAverage, folderLabel, folderStageCounts, formatFolderAverage, type StatsAxis } from "@/lib/rate-folders";
import { useTranslations } from "next-intl";

/**
 * 데스크톱 통계: 왼쪽에 폴더 목록(10개씩 페이지), 오른쪽에 고른 폴더의 달성률 구간 상세.
 * 폴더를 누르면 그 폴더가 선택(윤곽선)되고 오른쪽 상세가 바뀐다.
 * 오른쪽이 비어 보이지 않게 처음부터 initialKey 폴더(없으면 첫 폴더)를 고른 상태로 연다(2026-12-25).
 * 처음 값은 화면 안의 상태일 뿐이라 주소·초점·스크롤을 바꾸지 않는다. 그 폴더가 있는 페이지부터 보인다.
 * 사용자가 직접 고른 폴더만 주소에 남긴다(onSelect). 뒤로 오면 부모가 그 값을 initialKey로 준다(2026-12-26).
 * 선택은 폴더의 key로 기억해서, 페이지를 넘기거나 기록을 저장해 목록이 새로 와도 같은 폴더가 선택돼 있다.
 * 모바일은 이 화면을 쓰지 않고 접이식 줄(RateFolderCard)를 쓴다.
 */
export function RateFolderMaster({
  axis,
  folders,
  includeZero,
  initialKey = null,
  onSelect,
}: {
  axis: StatsAxis;
  /** 한 개 이상(빈 목록은 부모가 안내한다) */
  folders: readonly RateFolderResponse[];
  includeZero: boolean;
  /** 처음 고를 폴더. 처음 그릴 때 한 번만 쓰므로, 나중에 평균이 바뀌어도 보고 있던 폴더가 바뀌지 않는다 */
  initialKey?: number | null;
  /** 사용자가 폴더를 골랐을 때. 부모가 주소에 남긴다 */
  onSelect: (key: number) => void;
}) {
  const t = useTranslations();
  const [initialIndex] = useState(() => Math.max(folders.findIndex((f) => f.key === initialKey), 0));
  const [selectedKey, setSelectedKey] = useState(folders[initialIndex].key);
  const { page, totalPages, pageItems, setPage } = usePaged(folders, FOLDERS_PER_PAGE, Math.floor(initialIndex / FOLDERS_PER_PAGE));
  // 고른 폴더가 새 목록에 없으면(채보가 모두 옮겨진 경우) 첫 폴더를 보인다
  const selected = folders.find((f) => f.key === selectedKey) ?? folders[0];

  return (
    <div className="grid grid-cols-[24rem_minmax(0,1fr)] items-start gap-4">
      <div className="flex flex-col gap-2">
        <ul aria-label={t("MyPage.folderListAria")} className="overflow-hidden rounded-2xl border border-line bg-card">
          {pageItems.map((folder, folderIndex) => {
            const reached = groupStage(folderStageCounts(folder));
            const isSelected = folder.key === selected.key;
            return (
              <li key={folder.key} className="border-b border-row-line last:border-b-0">
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    // 화면은 바로 바꾸고, 주소는 부모가 뒤따라 바꾼다
                    setSelectedKey(folder.key);
                    onSelect(folder.key);
                  }}
                  data-stage={reached ?? undefined}
                  // 고른 줄은 안쪽 윤곽선으로 보인다(색만으로 구분하지 않는다)
                  className={`relative flex w-full text-left ${reached ? "stage-tint" : ""} ${isSelected ? "ring-2 ring-inset ring-fg" : "hover:bg-table-head"}`}
                >
                  {reached ? <span className="stage-bar absolute inset-y-0 left-0 w-1" aria-hidden="true" /> : null}
                  <FolderRowContent axis={axis} folder={folder} includeZero={includeZero} index={folderIndex} end="›" />
                </button>
              </li>
            );
          })}
        </ul>
        <Pager page={page} totalPages={totalPages} onChange={setPage} />
      </div>

      <FolderDetail axis={axis} folder={selected} includeZero={includeZero} />
    </div>
  );
}

function FolderDetail({ axis, folder, includeZero }: { axis: StatsAxis; folder: RateFolderResponse; includeZero: boolean }) {
  const t = useTranslations();
  const title = folderLabel(axis, folder.key, t);
  const counts = folderStageCounts(folder);
  const reached = groupStage(counts);
  return (
    <section aria-label={t("MyPage.detailAria", { title })} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="font-num text-lg font-semibold text-fg">
          {title} <span className="ml-1 text-sm font-normal text-fg-sub">{t("Songs.chartCount", { count: folder.total })}</span>
        </h3>
        {reached ? (
          <span data-stage={reached} className="stage-text font-num text-xs font-bold">
            {t("MyPage.allAtLeast", { stage: reached })}
          </span>
        ) : null}
        <span className="ml-auto flex items-baseline gap-3 text-xs text-fg-dim">
          <span>
            {t("MyPage.recordedCount", { recorded: folder.recorded, total: folder.total })}
          </span>
          <span className="text-sm text-fg-sub">
            {t.rich("MyPage.averageRich", { n: (c) => <span className="font-num font-semibold text-fg">{c}</span>, value: formatFolderAverage(folderAverage(folder, includeZero)) })}
          </span>
        </span>
      </div>
      <StageBar counts={counts} total={folder.total} className="stage-track h-2" motionKey={`master-detail:${axis}:${folder.key}`} />
      <StageCells counts={counts} />
      <BucketList axis={axis} folder={folder} className="grid grid-cols-2 gap-2" />
      <p className="text-xs text-fg-dim">{t("MyPage.bucketHint")}</p>
    </section>
  );
}
