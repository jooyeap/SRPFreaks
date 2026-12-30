"use client";

import Link from "next/link";
import { useId, useMemo } from "react";
import { StageBar } from "@/components/table/StageBar";
import { isDone } from "@/components/home/ProgressTiles";
import type { TierGroupResponse } from "@/lib/api-types";
import { patternLabel, splitPatternLabel } from "@/lib/chart-labels";
import { folderHref, type TableFilters } from "@/lib/difficulty-table";
import { buildPatternGrid, GRID_PATTERNS, patternFolderHref, type GridCell } from "@/lib/pattern-grid";
import { lowestFullStage } from "@/lib/progress";
import { layoutTiles, type TileOrder } from "@/lib/table-tiles";
import { rememberTableReturn } from "@/lib/table-view-state";
import { useTranslations } from "next-intl";

/**
 * 서열표 `속성별` 화면(폴더 × 속성, D93, 시안 Tier35). 행 = 기준 난이도 폴더, 열 = 속성(단일/복합(단일)/복합/이중/삼중, 머리에 채보 수, D134).
 * - 난이도는 왼쪽 열이 아니라 타일 줄 위의 얇은 줄(숫자 + 가는 선)이다. 360px에서 다섯 칸이 다 들어가게 하려고 왼쪽 열을 없앴다.
 *   난이도마다 `<tbody>` 하나이고 난이도 줄은 `<th scope="rowgroup">`이다. 칸의 `headers`가 난이도 줄과 속성 이름을 가리켜 화면 낭독기가 둘 다 읽는다.
 * - 속성 이름 줄은 아래로 내려도 화면 위에 붙어 있다(sticky). 칸 사이 간격은 border-spacing이 아니라 칸 안쪽 여백으로 낸다: 그래야 붙은 줄의 바탕색이 끊기지 않아 타일이 비치지 않는다.
 * 칸에는 `기록/전체`와 아래 3px 단계 분포 막대가 있고, 누르면 그 폴더 상세에 그 속성 필터가 걸린 채로 열린다(`?pattern=복합`).
 * - 기록이 없는 칸은 점선 칸(`기록 없음`은 읽는 글자만), 채보가 없는 칸은 `–`(누를 수 없음).
 * - 칸의 모든 채보에 기록이 있고 S 이상이면(홈·폴더 타일과 같은 isDone·lowestFullStage) 우측 상단 ✓ 동그라미(가장 낮은 단계 색 배경) + 옅은 배경(그 단계 색, --st-tile) + 단계 색 테두리·글자.
 *   ✓는 장식이고 읽는 글자(`모든 채보가 S 이상입니다.`)와 `n/n`이 같이 있어 색만으로 전달하지 않는다. S 미만이 섞이면 색 없이 `n/n`과 읽는 글자 `완료`만 남는다(2026-12-25).
 * - 내 평균 폴더는 난이도 줄의 숫자가 조금 크고 옆에 `내 평균`이 붙는다.
 * 집계는 서열표 묶음 응답을 화면에서 다시 센 값이다(lib/pattern-grid.ts, 새 API 없음).
 */
export function PatternGridView({
  groups,
  filters,
  average,
  order,
  returnQuery,
}: {
  groups: readonly TierGroupResponse[];
  filters: TableFilters;
  average: number | null;
  order: TileOrder;
  /** 지금 서열표의 보기 상태 쿼리(viewStateToQuery). 폴더로 갈 때 기억해 `←`·`속성별로 돌아가기`가 같은 화면으로 돌아오게 한다 */
  returnQuery: string;
}) {
  const t = useTranslations("Table");
  const idBase = useId();
  const tRoot = useTranslations(); // patternLabel은 전체 문구 사전을 받는다
  const grid = useMemo(() => buildPatternGrid(groups, filters), [groups, filters]);
  const { ordered, averageTier } = useMemo(() => layoutTiles(grid.rows, average, order), [grid.rows, average, order]);

  const headId = (key: string | number) => `${idBase}-${key}`;

  return (
    <section aria-labelledby="pattern-grid-title" className="flex flex-col">
      {/* 노치가 있는 화면: 속성 이름 줄은 상태 표시줄 아래에 붙으므로, 그 위(상태 표시줄 자리)로 타일이 비치지 않게 막는 판(표와 같은 폭). 자리를 차지하지 않고 노치가 없으면 높이가 0이다 */}
      <div aria-hidden="true" className="sticky top-[var(--top-banner-h,0px)] z-[19] -mx-0.5 -mb-[env(safe-area-inset-top)] h-[env(safe-area-inset-top)] bg-page sm:-mx-[3px]" />
      <div className="relative z-20 flex items-baseline justify-between gap-2">
        <h2 id="pattern-grid-title" className="text-base font-bold text-fg">
          {t("gridTitle")}
        </h2>
        <p className="break-keep text-right text-xs text-fg-dim">{t("gridHint")}</p>
      </div>
      {/* 표를 칸 안쪽 여백(2px, 640px부터 3px)만큼만 넓혀 타일의 양 끝이 위쪽 카드와 같은 줄(화면 끝에서 16px)에 온다 */}
      <table aria-labelledby="pattern-grid-title" className="-mx-0.5 w-[calc(100%+4px)] table-fixed border-separate border-spacing-0 sm:-mx-[3px] sm:w-[calc(100%+6px)]">
        <thead>
          <tr>
            {GRID_PATTERNS.map((p) => (
              <th
                key={p}
                id={headId(p)}
                scope="col"
                className="sticky top-[calc(var(--top-banner-h,0px)+env(safe-area-inset-top))] z-20 break-keep bg-page pb-1 pt-2 text-center align-bottom text-xs font-semibold leading-tight text-fg-sub"
              >
                <PatternHead label={patternLabel(p, tRoot)} />
                <span className="block font-num text-[10px] font-normal text-fg-dim">{grid.columnTotals[p]}</span>
              </th>
            ))}
          </tr>
        </thead>
        {ordered.map((row) => {
          const isAverage = row.tier === averageTier;
          const tier = row.tier.toFixed(1);
          return (
            <tbody key={row.tier} data-average={isAverage ? "true" : undefined}>
              <tr>
                <th id={headId(tier)} scope="rowgroup" colSpan={GRID_PATTERNS.length} className="px-0.5 pb-[3px] pt-1 text-left sm:px-[3px]">
                  <span className={`flex h-3 items-center gap-[7px] font-num font-bold leading-3 ${isAverage ? "text-[15px] text-fg" : "text-[13px] text-fg-sub"}`}>
                    <span>
                      <span className="sr-only">{t("gridRowHeader")}</span>{" "}
                      {tier}
                    </span>
                    {isAverage ? <span className="whitespace-nowrap font-sans text-[10.5px] font-semibold text-fg-dim">{t("folderMyAverage")}</span> : null}
                    <span aria-hidden="true" className="h-px flex-1 bg-line" />
                  </span>
                </th>
              </tr>
              <tr>
                {GRID_PATTERNS.map((p) => (
                  <td key={p} headers={`${headId(tier)} ${headId(p)}`} className="px-0.5 py-0 align-top sm:px-[3px]">
                    <Cell cell={row.cells[p]} href={patternFolderHref(folderHref(row.tier), p)} label={t("gridCellLabel", { tier, pattern: patternLabel(p, tRoot) })} returnQuery={returnQuery} />
                  </td>
                ))}
              </tr>
            </tbody>
          );
        })}
      </table>
    </section>
  );
}

/** 열 이름. `복합(단일)`처럼 괄호가 있는 이름은 조금 작게 써서 한 줄에 넣고, 폭이 모자라면 괄호 앞에서만 줄을 바꾼다. */
function PatternHead({ label }: { label: string }) {
  const [head, tail] = splitPatternLabel(label);
  if (tail === null) return label;
  return (
    <span className="text-[11.5px] tracking-[-0.4px] sm:text-xs sm:tracking-normal">
      {head}
      <wbr />
      {tail}
    </span>
  );
}

function Cell({ cell, href, label, returnQuery }: { cell: GridCell; href: string; label: string; returnQuery: string }) {
  const t = useTranslations("Table");
  const p = useTranslations("Progress");
  if (cell.total === 0) {
    // 채보가 없는 칸: 누를 수 없는 `–`(읽는 글자는 `곡 없음`)
    return (
      <div className="flex h-14 items-center justify-center text-sm text-fg-faint">
        <span aria-hidden="true">–</span>
        <span className="sr-only">{label} {t("gridNoSongs")}</span>
      </div>
    );
  }
  const done = isDone(cell.recorded, cell.total);
  const stage = lowestFullStage(cell);
  return (
    <Link
      href={href}
      onClick={() => rememberTableReturn({ query: returnQuery, scrollY: window.scrollY, unfolded: false })}
      data-stage={stage ?? undefined}
      data-done={done ? "true" : undefined}
      // 전곡 S 이상인 칸: 그 단계 색의 옅은 배경 + 테두리. 칸 높이는 모두 56px이다(막대가 아래 가장자리를 차지한다).
      // scroll-mt: 키보드로 위쪽 칸으로 옮길 때 붙어 있는 속성 이름 줄에 가려지지 않게 한다
      className={`relative flex h-14 scroll-mt-[calc(var(--top-banner-h,0px)+env(safe-area-inset-top)+4rem)] flex-col items-center justify-center overflow-hidden rounded-lg border hover:opacity-90 ${
        stage
          ? "[background:var(--st-tile),var(--card)] [border-color:color-mix(in_srgb,var(--st-text)_50%,var(--line))]"
          : "bg-card border-line"
      } ${cell.recorded === 0 ? "border-dashed" : ""}`}
    >
      <span className="sr-only">{label} </span>
      {stage ? (
        <span
          aria-hidden="true"
          data-full-check=""
          className="stage-bar absolute right-[3px] top-[3px] flex h-[13px] w-[13px] items-center justify-center rounded-full text-[8.5px] font-bold leading-none text-[color:var(--stage-chip-fg)]"
        >
          ✓
        </span>
      ) : null}
      {/* 최대 19px(폭 388px부터). 좁은 화면은 두 자리/두 자리 숫자가 칸에 꽉 차지 않게 폭에 맞춰 줄인다(360px에서 약 17.6px, 15px 아래로는 내려가지 않는다) */}
      <span className={`whitespace-nowrap font-num text-[clamp(15px,4.9vw,19px)] font-bold leading-5 ${stage ? "stage-text" : cell.recorded === 0 ? "text-fg-dim" : "text-fg"}`}>
        {cell.recorded}/{cell.total}
      </span>
      {cell.recorded === 0 ? <span className="sr-only"> {t("gridNoRecord")}</span> : null}
      {stage ? <span className="sr-only"> {stage === "EXC" ? p("allExc") : p("allAtLeast", { stage })}</span> : null}
      {done ? <span className="sr-only"> {t("tilesDone")}</span> : null}
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 block">
        <StageBar counts={cell} total={cell.total} className="h-[3px]" />
      </span>
    </Link>
  );
}
