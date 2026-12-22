"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { patternLabel } from "@/lib/chart-labels";
import {
  LIST_BASES,
  LIST_DIFFICULTIES,
  LIST_PARTS,
  LIST_PATTERNS,
  LIST_TIERS,
  matchRange,
  rangeEnd,
  type ListState,
  type RangeOption,
} from "@/lib/chart-stats-list";

/**
 * 곡 목록 필터 패널(D122, 시안 ②). 칩을 누르는 즉시 조건이 바뀌고(적용 버튼 없음) 아래에 결과 개수와 `초기화`가 있다.
 * 조건은 모두 주소 쿼리가 저장소이므로 이 컴포넌트는 값을 들고 있지 않고 바뀐 상태를 위로 알리기만 한다.
 * 기준 난이도 구간은 `전체 ▾` 선택 상자다(시안 ②, D125): 선택지는 서열표 폴더(0.5 단위 묶음)에서 만들어 받고, 고르면 기존 tierMin/tierMax(구간의 시작~끝)로 바뀐다.
 * `layout="row"`(PC, 시안 ⑧)는 같은 선택을 패널 없이 가로 줄로 펼친다. 값은 같고 즉시 반영된다. 결과 개수·초기화는 줄 밖(목록 쪽)이 맡는다.
 */

const CHIP = "min-h-8 rounded-full border px-3 text-xs";
const CHIP_ON = "border-chip-on-bg bg-chip-on-bg font-semibold text-chip-on-fg";
const CHIP_OFF = "border-ctl bg-table-head text-fg";

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}>
      {children}
    </button>
  );
}

function Section({ title, children, row = false, showTitle = false }: { title: string; children: ReactNode; row?: boolean; showTitle?: boolean }) {
  if (row) {
    // PC 가로 줄(시안 ⑧): 칩 묶음은 제목 없이(스크린리더에는 묶음 이름으로), 선택 상자·스위치·비교 기준은 짧은 제목을 앞에 둔다
    return (
      <div role="group" aria-label={title} className="flex items-center gap-1.5">
        {showTitle ? <span className="whitespace-nowrap text-xs text-fg-dim">{title}</span> : null}
        {children}
      </div>
    );
  }
  return (
    <div className="mt-2.5 first:mt-0">
      <h3 className="mb-1.5 text-xs font-semibold text-fg-dim">{title}</h3>
      {children}
    </div>
  );
}

/** 결과 개수와 초기화(시안 ② 아래·시안 ⑧ 오른쪽). 패널과 PC 줄이 같이 쓴다. */
export function ResultCount({ total, onReset }: { total: number | null; onReset: () => void }) {
  const t = useTranslations("ChartStats");
  return (
    <>
      {total === null ? null : (
        <b data-testid="result-count" className="font-semibold text-fg">
          {t("resultCount", { n: total })}
        </b>
      )}
      <span aria-hidden="true">·</span>
      <button type="button" onClick={onReset} className="relative text-fg underline after:absolute after:-inset-3 after:content-['']">
        {t("resetFilters")}
      </button>
    </>
  );
}

/** 기준 난이도 구간 선택 상자. 옛 주소의 임의 구간(선택지와 다름)이면 그 구간을 마지막 선택지로 보여 준다(고르기 전까지 유지). */
function RangeSelect({ state, options, onChange, label }: { state: ListState; options: readonly RangeOption[]; onChange: (next: ListState) => void; label: string }) {
  const t = useTranslations("ChartStats");
  const matched = matchRange(state, options);
  const hasRange = state.tierMin !== null || state.tierMax !== null;
  const custom = hasRange && matched === null;
  const value = custom ? "custom" : matched === null ? "all" : matched.toFixed(1);
  const customText =
    state.tierMin !== null && state.tierMax !== null
      ? t("rangeLabel", { from: state.tierMin.toFixed(1), to: state.tierMax.toFixed(1) })
      : state.tierMin !== null
        ? t("rangeFrom", { from: state.tierMin.toFixed(1) })
        : t("rangeTo", { to: (state.tierMax ?? 0).toFixed(1) });

  return (
    <span className="relative block min-w-28">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => {
          const picked = event.target.value;
          if (picked === "custom") {
            return;
          }
          const option = options.find((o) => o.start.toFixed(1) === picked);
          onChange(option ? { ...state, tierMin: option.start, tierMax: rangeEnd(option.start) } : { ...state, tierMin: null, tierMax: null });
        }}
        className="h-9 w-full min-w-0 appearance-none rounded-[9px] border border-ctl bg-card px-2.5 pr-7 text-[13px] text-fg"
      >
        <option value="all">{t("rangeOptionAll")}</option>
        {options.map((option) => (
          <option key={option.start} value={option.start.toFixed(1)}>
            {option.label}
          </option>
        ))}
        {custom ? <option value="custom">{customText}</option> : null}
      </select>
      <span aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-fg-dim">
        ▾
      </span>
    </span>
  );
}

export function ChartStatsListFilters({
  id,
  state,
  onChange,
  onReset,
  total,
  minPlayers,
  rangeChoices,
  layout = "panel",
}: {
  id: string;
  state: ListState;
  onChange: (next: ListState) => void;
  onReset: () => void;
  /** 결과 개수. 아직 모르면 null */
  total: number | null;
  minPlayers: number;
  /** 기준 난이도 구간 선택지(서열표 폴더에서 만든 것). 아직 못 받았으면 빈 목록 */
  rangeChoices: readonly RangeOption[];
  /** panel = 모바일 패널(시안 ②), row = PC 가로 줄(시안 ⑧) */
  layout?: "panel" | "row";
}) {
  const t = useTranslations("ChartStats");
  const root = useTranslations();
  const tierText = { all: t("tierAll"), set: t("tierSet"), undecided: t("tierUndecided") };
  const basisText = { all: t("basisAll"), pattern: t("basisPattern"), part: t("basisPart") };

  function toggle<T extends string>(list: readonly T[], value: T, order: readonly T[]): T[] {
    const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
    return order.filter((v) => next.includes(v));
  }

  const row = layout === "row";
  return (
    <div id={id} className={row ? "contents" : "my-2 rounded-xl border border-line bg-card p-3"}>
      <Section title={t("filterPart")} row={row}>
        <div className="flex flex-wrap gap-1.5">
          {LIST_PARTS.map((part) => (
            <Chip key={part} on={state.part === part} onClick={() => onChange({ ...state, part: state.part === part ? null : part })}>
              {part === "guitar" ? "Guitar" : "Bass"}
            </Chip>
          ))}
        </div>
      </Section>
      <Section title={t("filterDifficulty")} row={row}>
        <div className="flex flex-wrap gap-1.5">
          {LIST_DIFFICULTIES.map((value) => (
            <Chip key={value} on={state.difficulty.includes(value)} onClick={() => onChange({ ...state, difficulty: toggle(state.difficulty, value, LIST_DIFFICULTIES) })}>
              {value}
            </Chip>
          ))}
        </div>
      </Section>
      <Section title={t("filterPattern")} row={row}>
        <div className="flex flex-wrap gap-1.5">
          {LIST_PATTERNS.map((value) => (
            <Chip key={value} on={state.pattern.includes(value)} onClick={() => onChange({ ...state, pattern: toggle(state.pattern, value, LIST_PATTERNS) })}>
              {patternLabel(value, root)}
            </Chip>
          ))}
        </div>
      </Section>
      <Section title={t("filterTier")} row={row}>
        <div className="flex flex-wrap gap-1.5">
          {LIST_TIERS.map((value) => (
            <Chip key={value} on={state.tier === value} onClick={() => onChange({ ...state, tier: value })}>
              {tierText[value]}
            </Chip>
          ))}
        </div>
      </Section>
      <Section title={t("filterRange")} row={row} showTitle>
        <RangeSelect state={state} options={rangeChoices} onChange={onChange} label={t("filterRange")} />
      </Section>
      <Section title={t("filterSample")} row={row}>
        <div className="flex items-center justify-between gap-3 text-[13px] text-fg">
          <span id={`${id}-sample`}>{t("sampleToggle", { n: minPlayers })}</span>
          <button
            type="button"
            role="switch"
            aria-checked={!state.minPlayersOff}
            aria-labelledby={`${id}-sample`}
            onClick={() => onChange({ ...state, minPlayersOff: !state.minPlayersOff })}
            className={`relative h-5 w-[34px] shrink-0 rounded-full after:absolute after:-inset-3 after:content-[''] ${state.minPlayersOff ? "bg-line" : "bg-chip-on-bg"}`}
          >
            <span
              aria-hidden="true"
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-page transition-[left] ${state.minPlayersOff ? "left-0.5" : "left-[16px]"}`}
            />
          </button>
        </div>
      </Section>
      <Section title={t("filterBasis")} row={row} showTitle>
        <div className="flex flex-wrap gap-1.5">
          {LIST_BASES.map((value) => (
            <Chip key={value} on={state.basis === value} onClick={() => onChange({ ...state, basis: value })}>
              {basisText[value]}
            </Chip>
          ))}
        </div>
      </Section>
      {row ? null : (
        <div className="mt-3 flex items-center gap-1.5 border-t border-line pt-2 text-xs text-fg-dim">
          <ResultCount total={total} onReset={onReset} />
        </div>
      )}
    </div>
  );
}
