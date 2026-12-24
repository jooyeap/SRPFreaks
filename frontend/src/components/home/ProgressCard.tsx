"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { PatternChips } from "@/components/home/PatternChips";
import { ProgressDonut } from "@/components/home/ProgressDonut";
import { ProgressTiles } from "@/components/home/ProgressTiles";
import { Skeleton } from "@/components/Skeleton";
import { useSkeletonFade } from "@/lib/use-skeleton-fade";
import { patternLabel } from "@/lib/chart-labels";
import { HIT_HEAD } from "@/lib/hit-area";
import { emptyHighCount, groupsNearAverage, nextGoal, type ProgressSummary } from "@/lib/progress";
import type { PatternCounts, ProgressPattern } from "@/lib/progress-pattern";
import { useTranslations } from "next-intl";

/** 서열표 진행도의 데이터 상태 */
export type ProgressPanel =
  | { kind: "ready"; progress: ProgressSummary }
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "empty"; message: string };

/**
 * 홈 진행도 카드: 서열표 진행도 하나만 보여 준다(2026-12-24 개정, 곡 목록 전환은 뺐다).
 * 위에서부터 도넛(전체 달성 비율), 속성 칩, 내 평균 근처 난이도 표, `전체 난이도 보기`, `다음 목표`다.
 * 숫자는 모두 서버가 준 개수를 합치거나 비교한 값이다(채보를 화면에서 다시 세지 않는다).
 */
export function ProgressCard({
  table,
  average = null,
  pattern = "all",
  onPatternChange,
  patternCounts = null,
}: {
  table: ProgressPanel;
  /** 내 평균 난이도(서열표 기준). 있으면 난이도 표를 이 값 ±0.2로 좁히고, 모르면 전체를 보여 준다 */
  average?: number | null;
  /** 속성 필터(D85): 지금 고른 속성. 도넛·`다음 목표`·난이도 표가 모두 이 속성만으로 만들어진 panel이다 */
  pattern?: ProgressPattern;
  /** 속성 칩을 눌렀을 때. 없으면 칩을 그리지 않는다 */
  onPatternChange?: (pattern: ProgressPattern) => void;
  /** 칩 숫자(속성 필터를 걸기 전 기준). 아직 못 받았으면 null이고 그때는 칩을 그리지 않는다 */
  patternCounts?: PatternCounts | null;
}) {
  const t = useTranslations("Progress");
  const tRoot = useTranslations();
  const title = t("sectionAria", { name: t("tableName") });
  // 카드 머리(시안 Home4): `진행도` 제목 + 고른 속성 + 오른쪽 `보기` 링크. 불러오는 중·실패 때도 같은 머리가 위에 있고, 준비되면 도넛 오른쪽 칸 맨 위로 들어간다
  const heading = (
    <div className="flex items-baseline justify-between gap-2">
      <h2 className="min-w-0 text-[15px] font-bold text-fg">
        {title}
        {onPatternChange && pattern !== "all" ? <span className="ml-1 text-[11px] font-semibold text-fg-sub">{patternLabel(pattern, tRoot)}</span> : null}
      </h2>
      <Link href="/table" className={`shrink-0 text-xs text-fg-sub hover:text-fg ${HIT_HEAD}`}>
        {t("tableLink")}
      </Link>
    </div>
  );
  // 속성 칩: 도넛 바로 아래(시안 Home4). 아직 숫자를 못 받았으면 칩이 없다
  const chips = onPatternChange && patternCounts ? <PatternChips value={pattern} counts={patternCounts} onChange={onPatternChange} /> : null;

  return (
    <section aria-label={title} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-3">
      <PanelBody panel={table} heading={heading} chips={chips} filtered={onPatternChange !== undefined && pattern !== "all"} average={average} />
    </section>
  );
}

function PanelBody({
  panel,
  heading,
  chips,
  average,
  filtered,
}: {
  panel: ProgressPanel;
  heading: ReactNode;
  chips: ReactNode;
  average: number | null;
  filtered: boolean;
}) {
  const t = useTranslations("Progress");
  const name = t("tableName");
  const fade = useSkeletonFade(panel.kind === "loading");
  // 칩은 상태가 바뀌어도(불러오는 중 ↔ 준비됨) 같은 자리·같은 부모에 있어야 한다: 칩이 다시 만들어지면 키보드 초점이 사라진다.
  // 그래서 아래 세 곳 모두 `머리/도넛 → 칩 → 나머지` 순서의 같은 상자 하나로 돌려준다.
  const shell = (first: ReactNode, rest: ReactNode, withFade = false) => (
    <div className={`flex flex-col gap-3 ${withFade ? fade : ""}`}>
      {first}
      {chips}
      {rest}
    </div>
  );
  // 준비되지 않은 상태: 머리(제목·링크)와 칩은 그대로 두고 아래만 바뀐다
  if (panel.kind !== "ready") {
    return shell(
      heading,
      panel.kind === "loading" ? (
        <Skeleton label={t("loading", { name })} className="h-48" />
      ) : panel.kind === "error" ? (
        <p role="alert" className="text-sm text-fg">
          {t("loadFailed", { name })}
        </p>
      ) : (
        <p className="text-sm text-fg-sub">{panel.message}</p>
      ),
    );
  }

  const { progress } = panel;
  // 속성을 골랐는데 그 속성의 채보가 하나도 없을 때(칩 숫자 0): 빈 도넛 대신 한 줄 안내. 전체(속성 없음)가 0이면 예전처럼 0% 도넛이다
  if (filtered && progress.total === 0) {
    return shell(heading, <p className="text-sm text-fg-sub">{t("patternEmpty")}</p>);
  }
  const goal = nextGoal(progress);
  // 평균을 모르거나, 고른 속성의 채보가 평균 근처에 하나도 없으면 예전처럼 전체 난이도를 보여 준다(빈 표를 두지 않는다)
  const nearby = average === null ? null : groupsNearAverage(progress.groups, average);
  const near = nearby !== null && nearby.groups.length > 0 ? nearby : null;
  // 전체를 보여 주면서 평균을 알 때만, 맨 위의 기록 없는 먼 높은 구간을 접어 둔다(2026-10-27)
  const foldCount = near === null && average !== null ? emptyHighCount(progress.groups, average) : 0;
  return shell(
    <ProgressDonut progress={progress} heading={heading} />,
    <>
      {progress.groups.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h3 className="px-0.5 text-[11px] font-bold text-fg-dim">
            {near ? t("nearTitle", { average: near.center.toFixed(1) }) : t("tableMapTitle")}
          </h3>
          <ProgressTiles groups={near ? near.groups : progress.groups} label={t("tableMapLabel")} foldCount={foldCount} />
          {near ? (
            <Link
              href="/table"
              className="mt-1 flex min-h-11 items-center justify-center rounded-xl border border-line text-[13px] font-semibold text-fg-sub hover:bg-table-head hover:text-fg"
            >
              {t("viewAllTiers")}
            </Link>
          ) : null}
        </div>
      ) : null}

      {goal ? (
        <div className="flex items-center gap-2.5 rounded-[10px] border border-line bg-table-head px-3 py-2">
          <span className="shrink-0 rounded-md bg-chip-on-bg px-2 py-0.5 text-[11px] font-bold text-chip-on-fg">{t("nextGoal")}</span>
          <p className="break-keep text-xs leading-snug text-fg">
            {t.rich("goalText", { current: goal.current, target: goal.target, left: goal.left, b: (chunks) => <b className="whitespace-nowrap font-num">{chunks}</b> })}
          </p>
        </div>
      ) : null}
    </>,
    true,
  );
}
