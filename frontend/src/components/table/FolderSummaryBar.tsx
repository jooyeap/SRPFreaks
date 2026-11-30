"use client";

import { StageBar } from "@/components/table/StageBar";
import { groupAverage } from "@/lib/difficulty-table";
import { EMPTY_MARK, formatTier } from "@/lib/format";
import { percentOf } from "@/lib/progress";
import type { TierGroupResponse } from "@/lib/api-types";
import { useTranslations } from "next-intl";

/** 평균 표기. 소수 둘째 자리 + %. 기록이 없어 평균이 없으면 `–` */
export function formatAverage(value: number | null): string {
  return value === null ? EMPTY_MARK : `${value.toFixed(2)}%`;
}

/**
 * 폴더 `목록` 탭 맨 위의 한 줄 요약(D113, 시안 Rules6 C안, 높이 약 74px): `5.7 진행도 32%` + `평균 83.51%` / 단계 비율 막대 / 단계 글자 한 줄.
 * 도넛·범례·임계 안내는 `현황` 탭으로 옮겼다. 숫자는 호출하는 쪽이 필터를 건 묶음(group)에서 넘긴다(머리의 `기록 n/전체`와 같은 값).
 * 제목은 제목(heading)이 아니라 글자다(아래 묶음 머리 `5.7 59개`와 같은 이름의 제목이 둘 생기지 않게). 막대는 장식(aria-hidden)이고 같은 숫자가 단계 글자 줄에 글자로 있다(색만으로 전달하지 않는다). 기호+숫자(`32%`, `평균 83.51%`, `19/59`)는 줄 끝에서 쪼개지지 않게 묶는다.
 */
export function FolderSummaryBar({ group, includeZero }: { group: TierGroupResponse; includeZero: boolean }) {
  const t = useTranslations();
  const title = t("Progress.sectionAria", { name: formatTier(group.tier, t) });
  const stages = [
    { stage: "EXC", count: group.exc },
    { stage: "FC", count: group.fc },
    { stage: "SS", count: group.ss },
    { stage: "S+", count: group.sPlus },
    { stage: "S", count: group.s },
  ] as const;
  return (
    <section aria-label={title} className="flex flex-col gap-2 rounded-2xl border border-line bg-card px-3 py-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <p className="min-w-0 text-[15px] font-bold text-fg">
          {title} <span className="whitespace-nowrap font-num">{percentOf(group.recorded, group.total)}%</span>
        </p>
        <p className="shrink-0 whitespace-nowrap text-xs text-fg-sub">
          {t("Chart.average")} <span className="font-num font-semibold text-fg">{formatAverage(groupAverage(group, includeZero))}</span>
        </p>
      </div>
      <StageBar counts={group} total={group.total} className="h-2" />
      <ul aria-label={t("Progress.overallAria")} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        {stages.map((s) => (
          <li key={s.stage} data-stage={s.stage} className={`stage-text flex items-center gap-1 whitespace-nowrap font-num text-[11px] font-bold ${s.count === 0 ? "opacity-60" : ""}`}>
            <span>{s.stage}</span>{" "}
            <span className="text-fg">{s.count}</span>
          </li>
        ))}
        <li className="flex items-center gap-1 whitespace-nowrap text-[11px] text-fg-dim">
          <span>{t("Progress.belowS")}</span>{" "}
          <span className="font-num font-bold text-fg-sub">{group.belowS}</span>
        </li>
        <li className="ml-auto whitespace-nowrap font-num text-[11px] text-fg-dim">{t("Chart.recordedOf", { recorded: group.recorded, total: group.total })}</li>
      </ul>
    </section>
  );
}
