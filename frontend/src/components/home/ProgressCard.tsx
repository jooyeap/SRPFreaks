"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AverageLevelHelp } from "@/components/HelpTip";
import { PatternChips } from "@/components/home/PatternChips";
import { ProgressDonut } from "@/components/home/ProgressDonut";
import { ProgressTiles } from "@/components/home/ProgressTiles";
import { Skeleton } from "@/components/Skeleton";
import { useSkeletonFade } from "@/lib/use-skeleton-fade";
import type { SkillResponse } from "@/lib/api-types";
import { patternLabel } from "@/lib/chart-labels";
import { HIT_HEAD } from "@/lib/hit-area";
import { emptyHighCount, nextGoal, weakestGroupNear, type ProgressSummary } from "@/lib/progress";
import type { PatternCounts, ProgressPattern } from "@/lib/progress-pattern";
import { ratingEntryThreshold } from "@/lib/rating-threshold";
import { useTranslations } from "next-intl";

/** 탭 하나의 데이터 상태. 두 탭을 각자 불러오므로 한쪽이 실패(또는 서열표 없음)해도 다른 탭은 그대로 쓴다. */
export type ProgressPanel =
  | { kind: "ready"; progress: ProgressSummary }
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "empty"; message: string };

type TabKey = "table" | "songs";

/** 탭 하나의 글자는 messages의 Progress 아래 키다(탭마다 이름·링크·칸 지도 제목·접근성 이름) */
const TABS = [
  { key: "table", href: "/table", name: "tableName", link: "tableLink", mapLabel: "tableMapLabel", mapTitle: "tableMapTitle" },
  { key: "songs", href: "/songs", name: "songsName", link: "songsLink", mapLabel: "songsMapLabel", mapTitle: "songsMapTitle" },
] as const;

/** 번역을 마친 탭 글자 */
interface TabText {
  name: string;
  href: string;
  link: string;
  mapLabel: string;
  mapTitle: string;
}

/**
 * 홈 진행도 카드: `서열표 | 곡 목록` 탭 하나로 전환한다.
 * 위에서부터 도넛(전체 달성 비율), `다음 목표`(SS 이상을 다음 10곡 단위까지), 칸 지도(묶음별 진행),
 * 가장 빈 구간 안내와 `구간 보기` 링크다. 숫자는 모두 서버가 준 개수를 합치거나 비교한 값이다(채보를 화면에서 다시 세지 않는다).
 * 탭은 버튼 둘(aria-pressed)이고 모바일에서 누르기 쉽게 높이를 44px로 둔다.
 */
export function ProgressCard({
  table,
  songs,
  average = null,
  skill = null,
  pattern = "all",
  onPatternChange,
  patternCounts,
  goalExtra,
}: {
  table: ProgressPanel;
  songs: ProgressPanel;
  /** 내 평균 난이도(서열표 기준). 있으면 서열표 탭의 `가장 비어 있는 구간`을 이 값 ±0.1 안으로 좁힌다. 곡 목록 탭은 단위(레벨 폴더)가 달라 그대로다 */
  average?: number | null;
  /** 내 레이팅 목록. 있으면 평균 근처 안내 뒤에 `N% 이상이면 레이팅에 반영됩니다`를 붙인다(목록이 덜 찼으면 붙이지 않는다) */
  skill?: SkillResponse | null;
  /** 속성 필터(D85): 지금 고른 속성. 두 탭이 같은 값을 쓴다(링·`다음 목표`·칸 지도가 모두 이 속성만으로 만들어진 panel이다) */
  pattern?: ProgressPattern;
  /** 속성 칩을 눌렀을 때. 없으면 칩을 그리지 않는다 */
  onPatternChange?: (pattern: ProgressPattern) => void;
  /** 탭별 칩 숫자(속성 필터를 걸기 전 기준). 아직 못 받은 탭은 null이고 그때는 칩을 그리지 않는다 */
  patternCounts?: { table: PatternCounts | null; songs: PatternCounts | null };
  /** `다음 목표` 바로 아래에 붙일 내용(추천 곡, D89). 다음 목표가 있을 때만 그린다 */
  goalExtra?: ReactNode;
}) {
  const t = useTranslations("Progress");
  const tRoot = useTranslations();
  const [active, setActive] = useState<TabKey>("table");
  const base = TABS.find((candidate) => candidate.key === active) ?? TABS[0];
  const tab: TabText = { href: base.href, name: t(base.name), link: t(base.link), mapLabel: t(base.mapLabel), mapTitle: t(base.mapTitle) };
  const panel = active === "table" ? table : songs;
  // 카드 머리(시안 Home4): `진행도` 제목 + 고른 속성 + 오른쪽 `보기` 링크. 불러오는 중·실패 때도 같은 머리가 위에 있고, 준비되면 도넛 오른쪽 칸 맨 위로 들어간다
  const heading = (
    <div className="flex items-baseline justify-between gap-2">
      <h2 className="min-w-0 text-[15px] font-bold text-fg">
        {t("sectionAria", { name: tab.name })}
        {onPatternChange && pattern !== "all" ? <span className="ml-1 text-[11px] font-semibold text-fg-sub">{patternLabel(pattern, tRoot)}</span> : null}
      </h2>
      <Link href={tab.href} className={`shrink-0 text-xs text-fg-sub hover:text-fg ${HIT_HEAD}`}>
        {tab.link}
      </Link>
    </div>
  );
  // 속성 칩: 도넛 바로 아래(시안 Home4). 아직 숫자를 못 받은 탭은 칩이 없다
  const chips =
    onPatternChange && patternCounts?.[active] ? <PatternChips value={pattern} counts={patternCounts[active]} onChange={onPatternChange} /> : null;

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label={t("kindAria")} className="flex gap-1.5 rounded-2xl border border-line bg-card p-1">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={item.key === active}
            onClick={() => setActive(item.key)}
            className={`min-h-11 flex-1 rounded-[9px] text-sm font-bold ${
              item.key === active ? "bg-chip-on-bg text-chip-on-fg" : "text-fg-sub hover:bg-table-head"
            }`}
          >
            {t(item.name)}
          </button>
        ))}
      </div>

      <section aria-label={t("sectionAria", { name: tab.name })} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-3">
        <PanelBody
          panel={panel}
          tab={tab}
          heading={heading}
          chips={chips}
          filtered={onPatternChange !== undefined && pattern !== "all"}
          average={active === "table" ? average : null}
          skill={skill}
          showWeak={active === "table"}
          goalExtra={goalExtra}
        />
      </section>
    </div>
  );
}

function PanelBody({
  panel,
  tab,
  heading,
  chips,
  average,
  skill,
  showWeak,
  filtered,
  goalExtra,
}: {
  panel: ProgressPanel;
  tab: TabText;
  heading: ReactNode;
  chips: ReactNode;
  average: number | null;
  skill: SkillResponse | null;
  showWeak: boolean;
  filtered: boolean;
  goalExtra?: ReactNode;
}) {
  const t = useTranslations("Progress");
  const fade = useSkeletonFade(panel.kind === "loading");
  // 칩은 상태가 바뀌어도(불러오는 중 ↔ 준비됨) 같은 자리·같은 부모에 있어야 한다: 칩을 누르면 새 속성을 받는 동안 카드가 잠깐 불러오는 상태가 되는데,
  // 그때 칩이 다시 만들어지면 키보드 초점이 사라진다. 그래서 아래 세 곳 모두 `머리/도넛 → 칩 → 나머지` 순서의 같은 상자 하나로 돌려준다.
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
        <Skeleton label={t("loading", { name: tab.name })} className="h-48" />
      ) : panel.kind === "error" ? (
        <p role="alert" className="text-sm text-fg">
          {t("loadFailed", { name: tab.name })}
        </p>
      ) : (
        <p className="text-sm text-fg-sub">{panel.message}</p>
      ),
    );
  }

  const { progress } = panel;
  // 속성을 골랐는데 그 속성의 채보가 이 탭에 하나도 없을 때(칩 숫자 0): 빈 도넛 대신 한 줄 안내. 전체(속성 없음)가 0이면 예전처럼 0% 도넛이다
  if (filtered && progress.total === 0) {
    return shell(heading, <p className="text-sm text-fg-sub">{t("patternEmpty")}</p>);
  }
  const goal = nextGoal(progress);
  // 가장 비어 있는 구간 안내는 서열표 탭에서만 보여 준다(곡 목록 탭은 레벨 폴더 기준이라 뺐다).
  // 평균을 모르는 신규(기록 부족)에게는 안내를 두지 않는다: 기록이 적어 "어디가 비었는지"가 의미 없다(2026-10-27)
  const weak = !showWeak || average === null ? null : weakestGroupNear(progress.groups, average);
  // 서열표 탭에서 평균을 알면, 맨 위의 기록 없는 먼 높은 구간을 접어 둔다(2026-10-27). 곡 목록 탭은 단위가 레벨 폴더라 접지 않는다
  const foldCount = showWeak && average !== null ? emptyHighCount(progress.groups, average) : 0;
  const threshold = weak && average !== null && skill ? ratingEntryThreshold(skill, weak.group.key) : null;
  // 흐름은 시안 Home4: 링(+머리·범례) → 속성 칩 → 난이도 표. 시안에 없는 `다음 목표`·`가장 비어 있는 구간`은 표 아래에 그대로 둔다
  return shell(
    <ProgressDonut progress={progress} heading={heading} />,
    <>
      {progress.groups.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h3 className="px-0.5 text-[11px] font-bold text-fg-dim">{tab.mapTitle}</h3>
          <ProgressTiles groups={progress.groups} label={tab.mapLabel} foldCount={foldCount} />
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
      {goal ? goalExtra : null}

      {weak && average !== null ? (
        <div className="flex items-center justify-between gap-3 rounded-[10px] border border-weak bg-weak-tint px-3 py-2.5">
          <p className="break-keep text-[13px] leading-snug text-fg">
            {t.rich("nearText", { average: average.toFixed(1), label: weak.group.label, b: (chunks) => <b className="whitespace-nowrap font-num">{chunks}</b> })}
            {threshold !== null ? <> {t.rich("nearThreshold", { rate: threshold, b: (chunks) => <b className="whitespace-nowrap font-num">{chunks}</b> })}</> : null}
            <AverageLevelHelp />
          </p>
          <Link
            href={weak.group.href}
            className="flex min-h-11 shrink-0 items-center rounded-[10px] border border-ctl px-3 text-[13px] text-fg hover:bg-table-head"
          >
            {t("viewRange")}
          </Link>
        </div>
      ) : null}
    </>,
    true,
  );
}
