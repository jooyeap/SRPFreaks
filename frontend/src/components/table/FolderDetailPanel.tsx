"use client";

import { ProgressDonut } from "@/components/home/ProgressDonut";
import { formatAverage } from "@/components/table/FolderSummaryBar";
import { FolderThresholdNote } from "@/components/table/FolderThresholdNote";
import { StageBar } from "@/components/table/StageBar";
import type { TierGroupResponse } from "@/lib/api-types";
import { groupAverage } from "@/lib/difficulty-table";
import { splitByPattern } from "@/lib/folder-pattern-stats";
import { formatTier } from "@/lib/format";
import { patternLabel } from "@/lib/chart-labels";
import { useSeasonMode } from "@/lib/season-mode";
import { useTranslations } from "next-intl";

/**
 * 폴더 `현황` 탭(D113, 시안 Rules6 D안): 도넛·범례(홈 ProgressDonut 재사용) → 속성별 현황(단일/복합(단일)/복합/이중/삼중 각각 곡 수·단계 비율 막대·`기록 n/전체 · 평균`) → 임계 안내.
 * 모두 서버가 준 묶음(group = 필터를 건 값)에서 화면이 계산한다(서버·API 변경 없음). 속성별 줄의 기록 수를 더하면 도넛의 기록 수와 같다
 * (다섯 속성 밖의 채보는 `기타` 줄로 센다, lib/folder-pattern-stats.ts). 평균은 `0% 포함/미포함` 토글을 따른다(groupAverage).
 * 곡이 0개인 속성의 평균은 `–`다(0% 포함이어도 0.00%로 보이지 않게). 임계 안내(FolderThresholdNote)는 필터와 상관없이 이 폴더 전체 채보(rawEntries)로 판정한다(예전 위치와 같다).
 */
export function FolderDetailPanel({
  userId,
  group,
  rawGroup,
  includeZero,
  showThreshold,
}: {
  userId: number;
  group: TierGroupResponse;
  rawGroup: TierGroupResponse;
  includeZero: boolean;
  showThreshold: boolean;
}) {
  const t = useTranslations();
  const seasonOn = useSeasonMode(); // 임계 안내는 지금 시즌 목록으로 계산한다(D133)
  const title = t("Progress.sectionAria", { name: formatTier(group.tier, t) });
  const parts = splitByPattern(group);
  return (
    <div className="flex flex-col gap-3">
      <section aria-label={title} className="rounded-2xl border border-line bg-card p-3">
        <ProgressDonut
          progress={{ ...group, groups: [] }}
          heading={
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="min-w-0 text-[15px] font-bold text-fg">{title}</h2>
              <p className="shrink-0 whitespace-nowrap text-xs text-fg-sub">
                {t("Chart.average")} <span className="font-num font-semibold text-fg">{formatAverage(groupAverage(group, includeZero))}</span>
              </p>
            </div>
          }
        />
      </section>

      <section aria-labelledby="folder-pattern-title" className="rounded-2xl border border-line bg-card p-3">
        <h2 id="folder-pattern-title" className="text-[15px] font-bold text-fg">
          {t("Table.folderPatternTitle")}
        </h2>
        <ul className="mt-2 flex flex-col gap-3">
          {parts.map(({ key, group: part }) => (
            <li key={key} data-pattern={key} className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="text-sm font-semibold text-fg">
                  {key === "other" ? t("Table.patternOther") : patternLabel(key, t)}{" "}
                  <span className="whitespace-nowrap font-num text-xs font-normal text-fg-sub">
                    {part.total}
                    {t("Progress.songsUnit")}
                  </span>
                </span>
                <span className="text-xs text-fg-sub">
                  <span className="whitespace-nowrap font-num">{t("Chart.recordedOf", { recorded: part.recorded, total: part.total })}</span>
                  {" · "}
                  <span className="whitespace-nowrap">
                    {t("Chart.average")} <span className="font-num font-semibold text-fg">{formatAverage(part.total === 0 ? null : groupAverage(part, includeZero))}</span>
                  </span>
                </span>
              </div>
              <StageBar counts={part} total={part.total} className="h-1.5" />
            </li>
          ))}
        </ul>
      </section>

      {/* 이 구간을 몇 % 이상 치면 내 레이팅에 반영되는지(로그인했을 때만, 홈 진행도 카드 안내와 같은 계산) */}
      {showThreshold && !seasonOn && rawGroup.tier !== null ? <FolderThresholdNote userId={userId} tier={rawGroup.tier} entries={rawGroup.entries} /> : null}
    </div>
  );
}
