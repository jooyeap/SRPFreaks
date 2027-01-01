"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Collapse } from "@/components/Collapse";
import { EntryCard } from "@/components/table/EntryCard";
import { EntryRow, TableHeadRow } from "@/components/table/EntryRow";
import { FolderSummaryBar } from "@/components/table/FolderSummaryBar";
import { groupAverage } from "@/lib/difficulty-table";
import { visiblePatternParts, type PatternPart } from "@/lib/folder-pattern-stats";
import { patternLabel } from "@/lib/chart-labels";
import { DEFAULT_SORT, sortEntries, type TableSort } from "@/lib/table-sort";
import { EMPTY_MARK, formatTier } from "@/lib/format";
import type { TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import type { AchievementStage } from "@/lib/types";
import { useTranslations } from "next-intl";

/** 칩과 묶음 단계 판정에 필요한 개수. 서열표 묶음과 곡 목록의 레벨 폴더가 같은 모양이라 함께 쓴다. */
export type StageCounts = Pick<TierGroupResponse, "total" | "exc" | "fc" | "ss" | "sPlus" | "s" | "belowS">;

export interface ChipSpec {
  key: string;
  label: string;
  count: number;
  /** 단계 색(글자)을 쓸 단계. "S 미만"은 A/B/C를 합친 것이라 색을 따로 두지 않는다. */
  stage: AchievementStage | null;
}

/** 묶음 머리의 달성 현황 칩: EXC / FC / SS / S+ / S / S 미만, 6개 (DESIGN-UI 3장, D24, D83). */
export function chipsOf(group: StageCounts): ChipSpec[] {
  return [
    { key: "EXC", label: "EXC", count: group.exc, stage: "EXC" },
    { key: "FC", label: "FC", count: group.fc, stage: "FC" },
    { key: "SS", label: "SS", count: group.ss, stage: "SS" },
    { key: "S_PLUS", label: "S+", count: group.sPlus, stage: "S+" },
    { key: "S", label: "S", count: group.s, stage: "S" },
    { key: "BELOW_S", label: "S 미만", count: group.belowS, stage: null },
  ];
}

/**
 * 머리 줄·폴더·통계에 보여 줄 칩: 0이 아닌 단계만, 순서는 그대로(2026-10-27). 0 칩이 다섯 개씩 붙어 화면이 복잡했다.
 * 기록이 하나도 없으면 빈 목록이라 칩 자리가 비고, 옆의 `기록 0/n`이 그 사실을 알려 준다.
 */
export function visibleChipsOf(group: StageCounts): ChipSpec[] {
  return chipsOf(group).filter((chip) => chip.count > 0);
}

/**
 * 묶음 전체가 도달한 단계. 묶음 안 모든 채보가 같은 단계 "이상"일 때만 그 단계를 돌려준다.
 * 서버가 준 칩 개수(exc/fc/ss/sPlus/s)로 판정하므로 화면에서 채보를 다시 세지 않는다.
 * 예) 48개 중 EXC 3 + FC 10 + SS 35 = 48 → "SS"(모두 SS 이상). 한 곡이라도 S 미만이면 null.
 * S 미만은 A/B/C가 합쳐진 값이라 단계를 정할 수 없으므로 효과를 주지 않는다.
 */
export function groupStage(group: StageCounts): AchievementStage | null {
  if (group.total === 0) return null;
  const steps: Array<[AchievementStage, number]> = [
    ["EXC", group.exc],
    ["FC", group.fc],
    ["SS", group.ss],
    ["S+", group.sPlus],
    ["S", group.s],
  ];
  // 위(EXC)에서 아래로 누적한다. 누적이 처음 전체와 같아지는 단계가 "모두가 이상인 가장 낮은 단계"다.
  // (이후 단계는 개수가 0이라 누적이 그대로여서, 계속 돌면 낮은 단계로 잘못 덮어쓴다 → 바로 반환)
  let cumulative = 0;
  for (const [stage, count] of steps) {
    cumulative += count;
    if (cumulative === group.total) return stage;
  }
  return null;
}

/** 평균 표기. 소수 둘째 자리 + %. 기록이 없어 평균이 없으면 `–`. */
function formatAverage(value: number | null): string {
  return value === null ? EMPTY_MARK : `${value.toFixed(2)}%`;
}

/**
 * 기준 난이도 하나의 묶음. 제목 `5.8  48개`, 달성 현황 칩, `기록 43/48`, 평균을 머리에 두고 아래에 채보 목록을 둔다.
 * 0개인 칩은 흐리게 하되 글자는 그대로 둔다(색만으로 의미를 전달하지 않는다).
 * 칩과 평균은 서버가 계산한 값을 그대로 보여 준다. 화면에서 다시 세지 않는다.
 */
export function TierGroupSection({
  group,
  includeZero,
  sort = DEFAULT_SORT,
  onRecord,
  collapsible = false,
  open: controlledOpen,
  onOpenChange,
  recentChanges = 0,
  showRecord = true,
  patternGroups = false,
  patternFilter = [],
  progressHeader = false,
}: {
  /**
   * true면 머리를 진행도 요약(FolderSummaryBar)으로 바꾼다. 폴더 화면(TierFolderView)만 쓴다(D113 개정).
   * 기본(false)은 `5.8 48개` + 단계 칩 + 기록·평균 머리 그대로라 다른 화면은 바뀌지 않는다.
   * 접고 펼치는 묶음(collapsible)에는 쓰지 않는다: 이 머리에는 펼치기 버튼이 없다.
   */
  progressHeader?: boolean;
  /**
   * true면 채보를 속성별 그룹(단일 → 복합(단일) → 복합 → 이중 → 삼중 → 기타)으로 나눠 그룹 머리글을 둔다(폴더 `목록` 탭, D114). 정렬(sort)은 그룹 안에서만 적용된다.
   * 0곡인 그룹은 흐리게 하고 곡 줄 없이 머리글만 둔다. 서열표 첫 화면(펼치는 묶음)은 false라 예전 그대로다.
   */
  patternGroups?: boolean;
  /** 걸려 있는 속성 필터. 비어 있지 않으면 그 속성의 그룹만 남긴다 */
  patternFilter?: readonly string[];
  group: TierGroupResponse;
  /** false면 줄의 내 기록 칸(랭크·달성률 알약, 점수, 기록 버튼)을 그리지 않는다. 로그인하지 않은 서열표 폴더에서 쓴다(칸이 전부 `– –`로 비어 보이던 것) */
  showRecord?: boolean;
  /**
   * true면 머리의 제목 줄을 눌러 채보 목록을 펼치고 접는다(처음에는 접힘, 곡 목록의 레벨 폴더와 같다).
   * 서열표 본문처럼 묶음이 여럿 이어지는 화면에서 쓴다. 묶음 하나만 보는 묶음 화면은 false(항상 펼침).
   */
  collapsible?: boolean;
  /**
   * 펼침 상태를 부모가 쥘 때(서열표의 `모두 펼치기/접기`) 쓴다. 없으면 이 묶음이 스스로 갖는다(처음에는 접힘).
   * 둘은 함께 넘긴다: open만 주고 onOpenChange를 빼면 눌러도 바뀌지 않는다.
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  includeZero: boolean;
  /** 묶음 안 채보의 정렬 기준. 기본은 서버 순서(레벨 높은 순) */
  sort?: TableSort;
  /** 기록 입력 버튼을 눌렀을 때. 묶음의 레이팅 상수 난이도(미정이면 null)를 함께 넘겨 입력창이 점수를 바로 계산하게 한다 */
  onRecord?: (entry: TableEntryResponse, tier: number | null) => void;
  /** 이 묶음의 최근 서열표 변경 수(2026-11-01). 0이면 칩이 없다. 칩을 누르면 공지 화면의 `서열표 변경` 탭으로 간다 */
  recentChanges?: number;
}) {
  const t = useTranslations();
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = (next: boolean) => (onOpenChange ? onOpenChange(next) : setInnerOpen(next));
  const bodyId = useId();
  const expanded = !collapsible || open; // 접을 수 없는 묶음은 항상 펼쳐 있다
  const entries = sortEntries(group.entries, sort);
  const title = formatTier(group.tier, t);
  const reached = groupStage(group);
  // 모바일은 접힌 묶음에서 칩과 `기록 n/전체`를 숨기고(제목·n개·평균만 한 줄), 펼치면 보인다. 데스크톱(md 이상)은 접혀 있어도 모두 보인다.
  // 곡 목록의 레벨 폴더(FolderSection)와 같은 규칙이다. 접을 수 없는 묶음 화면은 항상 펼쳐 있으므로 늘 보인다.
  const detailClass = expanded ? "flex" : "hidden md:flex";
  // 묶음 안 내용(머리 행 + 줄). animate가 true일 때만 처음 8줄이 차례로 나타난다
  const renderRows = (list: readonly TableEntryResponse[], animate: boolean) => (
    <ul>
      {list.map((entry, i) => (
        <EntryCard key={`card-${entry.entryId}`} index={animate ? i : undefined} entry={entry} tier={group.tier} showRecord={showRecord} onRecord={onRecord && ((e) => onRecord(e, group.tier))} />
      ))}
      {list.map((entry, i) => (
        <EntryRow key={`row-${entry.entryId}`} index={animate ? i : undefined} entry={entry} tier={group.tier} showRecord={showRecord} onRecord={onRecord && ((e) => onRecord(e, group.tier))} />
      ))}
    </ul>
  );
  // 속성 그룹 목록(D114): 데스크톱 표의 열 머리 행(TableHeadRow)은 맨 위에 한 번만 두고, 그룹마다 머리글 줄 + 곡 줄을 둔다
  const renderGrouped = () => (
    <>
      <TableHeadRow showRecord={showRecord} />
      {visiblePatternParts(group, patternFilter).map((part) => (
        <PatternGroup key={part.key} part={part} sort={sort} includeZero={includeZero} renderRows={renderRows} />
      ))}
    </>
  );
  const renderBody = (animate: boolean) => patternGroups ? renderGrouped() : (
    <>
      <TableHeadRow showRecord={showRecord} />
      {/* 모바일: 한 줄 행(EntryCard) / 데스크톱: 표(EntryRow). 각 항목이 md 기준으로 서로를 숨긴다 */}
      <ul>
        {entries.map((entry, i) => (
          <EntryCard key={`card-${entry.entryId}`} index={animate ? i : undefined} entry={entry} tier={group.tier} showRecord={showRecord} onRecord={onRecord && ((e) => onRecord(e, group.tier))} />
        ))}
        {entries.map((entry, i) => (
          <EntryRow key={`row-${entry.entryId}`} index={animate ? i : undefined} entry={entry} tier={group.tier} showRecord={showRecord} onRecord={onRecord && ((e) => onRecord(e, group.tier))} />
        ))}
      </ul>
    </>
  );
  return (
    <section aria-label={t("Chart.tierAria", { tier: title })} className="overflow-hidden rounded-2xl border border-line bg-card">
      {/* 묶음 전체가 한 단계 이상이면 곡 카드와 같은 왼쪽 막대와 배경을 머리에 준다. 단계 글자는 칩이 이미 보여 준다 */}
      {progressHeader ? (
        <header
          data-stage={reached ?? undefined}
          data-group-stage={reached ?? undefined}
          className={`relative p-3 ${reached ? "stage-tint" : ""}`}
        >
          {reached && <span className="stage-bar absolute inset-y-0 left-0 w-1" aria-hidden="true" />}
          <FolderSummaryBar group={group} includeZero={includeZero} />
        </header>
      ) : (
      <header
        data-stage={reached ?? undefined}
        data-group-stage={reached ?? undefined}
        className={`relative flex flex-wrap items-center gap-x-3 gap-y-2 py-3 pl-4 pr-3 ${reached ? "stage-tint" : ""}`}
      >
        {reached && <span className="stage-bar absolute inset-y-0 left-0 w-1" aria-hidden="true" />}
        <h2 className="font-num text-lg font-semibold text-fg">
          {collapsible ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={() => setOpen(!open)}
              // 버튼의 ::after를 머리(relative) 전체로 늘려 칩·기록 수·평균을 눌러도 접고 펼친다(곡 목록 폴더와 같은 클릭 범위).
              // active:scale-none: 누를 때 줄어드는 공통 효과가 걸리면 ::after의 기준이 머리가 아니라 버튼이 되어 글자 밖의 클릭이 사라진다.
              // 칩 목록(ul)과 평균(p)은 그대로 둬서 화면 읽기 프로그램의 목록 구조를 지킨다.
              className="flex items-center gap-1 text-left active:scale-none after:absolute after:inset-0 after:content-[''] focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2"
            >
              <span aria-hidden="true" className="w-4 text-sm text-fg-dim">
                {open ? "▾" : "▸"}
              </span>
              <span>
                {title} <span className="ml-1 text-sm font-normal text-fg-sub">{t("Chart.groupTotal", { count: group.total })}</span>
              </span>
            </button>
          ) : (
            <>
              {title} <span className="ml-1 text-sm font-normal text-fg-sub">{t("Chart.groupTotal", { count: group.total })}</span>
            </>
          )}
        </h2>
        {recentChanges > 0 ? (
          // 머리 전체를 덮는 펼치기 버튼(::after)보다 위(z-10)에 둬서 칩을 누르면 펼치지 않고 변경 탭으로 간다
          <Link
            href="/notices#tier-changes"
            aria-label={t("Table.recentChangesAria", { count: recentChanges })}
            className="relative z-10 rounded-full border border-[var(--check-line)] bg-[var(--check-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--check-fg)] hover:brightness-110"
          >
            {t("Table.recentChanges", { count: recentChanges })}
          </Link>
        ) : null}
        <ul className={`${detailClass} flex-wrap items-center gap-1.5`} aria-label={t("Table.myProgress")}>
          {visibleChipsOf(group).map((chip) => (
            <li
              key={chip.key}
              data-stage={chip.stage ?? undefined}
              className={`rounded-lg border border-ctl px-2 py-0.5 text-xs ${
                chip.count === 0 ? "text-fg-faint" : chip.stage ? "stage-text" : "text-fg-sub"
              }`}
            >
              {chip.stage ? chip.label : t("Progress.belowS")} <span className="font-num">{chip.count}</span>
            </li>
          ))}
        </ul>
        <p className="ml-auto flex items-baseline gap-2 text-sm text-fg-sub">
          <span className={`${detailClass} text-xs text-fg-dim`}>
            {t("Chart.recordedOf", { recorded: group.recorded, total: group.total })}
          </span>
          <span>
            {t("Chart.average")} <span className="font-num font-semibold text-fg">{formatAverage(groupAverage(group, includeZero))}</span>
          </span>
        </p>
      </header>
      )}

      {collapsible ? (
        // 펼치고 접을 때 높이가 부드럽게 바뀌고 줄이 차례로 나타난다(D82 모션 PR 3, components/Collapse.tsx). 접을 수 없는 묶음(항상 펼침)은 처음부터 있으므로 움직이지 않는다
        <Collapse open={open} id={bodyId}>
          {() => renderBody(true)}
        </Collapse>
      ) : (
        <div id={bodyId}>{renderBody(false)}</div>
      )}
    </section>
  );
}

/**
 * 속성 그룹 하나(D114): 머리글 `단일 22곡 · 평균 88.10%`(기존 `bg-table-head`·`text-fg-dim`, 새 색 없음) + 곡 줄.
 * 곡이 0개인 그룹은 흐리게(opacity 45%) 하고 곡 줄 없이 머리글만 둔다. 글자(`0곡`)는 그대로라 색·흐림만으로 의미를 전달하지 않는다.
 * 평균은 서버가 준 묶음 값이 아니라 이 그룹의 채보로 다시 센 값이고(regroupEntries, 필터와 같은 계산), `0% 포함/미포함` 토글을 따른다(groupAverage).
 * 그룹 안 정렬은 sortEntries 그대로다. 기호+숫자(`22곡`, `평균 88.10%`)는 줄 끝에서 쪼개지지 않게 묶는다.
 */
function PatternGroup({
  part,
  sort,
  includeZero,
  renderRows,
}: {
  part: PatternPart;
  sort: TableSort;
  includeZero: boolean;
  renderRows: (list: readonly TableEntryResponse[], animate: boolean) => React.ReactNode;
}) {
  const t = useTranslations();
  const empty = part.group.total === 0;
  const label = part.key === "other" ? t("Table.patternOther") : patternLabel(part.key, t);
  return (
    <div data-pattern-group={part.key} data-empty={empty ? "true" : undefined} className={empty ? "opacity-45" : undefined}>
      <h3 className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-row-line bg-table-head px-4 py-2 text-xs font-normal text-fg-dim">
        <span>
          <span className="font-bold">{label}</span>{" "}
          <span className="whitespace-nowrap font-num">
            {part.group.total}
            {t("Progress.songsUnit")}
          </span>
        </span>{" "}
        <span className="whitespace-nowrap">
          {t("Chart.average")} <span className="font-num font-semibold">{formatAverage(empty ? null : groupAverage(part.group, includeZero))}</span>
        </span>
      </h3>
      {empty ? null : renderRows(sortEntries(part.group.entries, sort), false)}
    </div>
  );
}
