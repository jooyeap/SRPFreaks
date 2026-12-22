"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { patternLabel } from "@/lib/chart-labels";
import {
  LIST_BASES,
  LIST_DIFFICULTIES,
  LIST_PARTS,
  LIST_PATTERNS,
  LIST_TIERS,
  parseTierBound,
  type ListState,
} from "@/lib/chart-stats-list";

/**
 * 곡 목록 필터 패널(D122, 시안 ②). 칩을 누르는 즉시 조건이 바뀌고(적용 버튼 없음) 아래에 결과 개수와 `초기화`가 있다.
 * 조건은 모두 주소 쿼리가 저장소이므로 이 컴포넌트는 값을 들고 있지 않고 바뀐 상태를 위로 알리기만 한다.
 * 기준 난이도 구간의 숫자 입력만 글자를 치는 동안의 값을 따로 들고, 칸을 벗어나거나 Enter를 누르면 반영한다(치는 도중의 값으로 요청을 보내지 않으려고).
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-2.5 first:mt-0">
      <h3 className="mb-1.5 text-xs font-semibold text-fg-dim">{title}</h3>
      {children}
    </div>
  );
}

/** 기준 난이도 한쪽 값. 반영할 수 없는 값(0.1 단위가 아님, 최소가 최대보다 큼)이면 원래 값으로 되돌린다. */
function BoundInput({ label, value, onCommit }: { label: string; value: number | null; onCommit: (next: number | null) => boolean }) {
  const initial = value === null ? "" : value.toFixed(1);
  const [text, setText] = useState(initial);

  function commit() {
    const trimmed = text.trim();
    const parsed = trimmed === "" ? null : parseTierBound(trimmed);
    if ((trimmed !== "" && parsed === null) || !onCommit(parsed)) {
      setText(initial);
    }
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      placeholder={label}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          commit();
        }
      }}
      className="h-9 w-24 min-w-0 rounded-[9px] border border-ctl bg-card px-2.5 text-[13px] text-fg placeholder:text-fg-dim"
    />
  );
}

export function ChartStatsListFilters({
  id,
  state,
  onChange,
  onReset,
  total,
  minPlayers,
}: {
  id: string;
  state: ListState;
  onChange: (next: ListState) => void;
  onReset: () => void;
  /** 결과 개수. 아직 모르면 null */
  total: number | null;
  minPlayers: number;
}) {
  const t = useTranslations("ChartStats");
  const root = useTranslations();
  const tierText = { all: t("tierAll"), set: t("tierSet"), undecided: t("tierUndecided") };
  const basisText = { all: t("basisAll"), pattern: t("basisPattern"), part: t("basisPart") };

  function toggle<T extends string>(list: readonly T[], value: T, order: readonly T[]): T[] {
    const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
    return order.filter((v) => next.includes(v));
  }

  function commitBound(which: "tierMin" | "tierMax", next: number | null): boolean {
    const other = which === "tierMin" ? state.tierMax : state.tierMin;
    if (next !== null && other !== null && (which === "tierMin" ? next > other : next < other)) {
      return false;
    }
    onChange({ ...state, [which]: next });
    return true;
  }

  return (
    <div id={id} className="my-2 rounded-xl border border-line bg-card p-3">
      <Section title={t("filterPart")}>
        <div className="flex flex-wrap gap-1.5">
          {LIST_PARTS.map((part) => (
            <Chip key={part} on={state.part === part} onClick={() => onChange({ ...state, part: state.part === part ? null : part })}>
              {part === "guitar" ? "Guitar" : "Bass"}
            </Chip>
          ))}
        </div>
      </Section>
      <Section title={t("filterDifficulty")}>
        <div className="flex flex-wrap gap-1.5">
          {LIST_DIFFICULTIES.map((value) => (
            <Chip key={value} on={state.difficulty.includes(value)} onClick={() => onChange({ ...state, difficulty: toggle(state.difficulty, value, LIST_DIFFICULTIES) })}>
              {value}
            </Chip>
          ))}
        </div>
      </Section>
      <Section title={t("filterPattern")}>
        <div className="flex flex-wrap gap-1.5">
          {LIST_PATTERNS.map((value) => (
            <Chip key={value} on={state.pattern.includes(value)} onClick={() => onChange({ ...state, pattern: toggle(state.pattern, value, LIST_PATTERNS) })}>
              {patternLabel(value, root)}
            </Chip>
          ))}
        </div>
      </Section>
      <Section title={t("filterTier")}>
        <div className="flex flex-wrap gap-1.5">
          {LIST_TIERS.map((value) => (
            <Chip key={value} on={state.tier === value} onClick={() => onChange({ ...state, tier: value })}>
              {tierText[value]}
            </Chip>
          ))}
        </div>
      </Section>
      <Section title={t("filterRange")}>
        <div className="flex items-center gap-2 text-fg-dim">
          <BoundInput key={`min-${state.tierMin ?? "none"}`} label={t("rangeMin")} value={state.tierMin} onCommit={(next) => commitBound("tierMin", next)} />
          <span aria-hidden="true">~</span>
          <BoundInput key={`max-${state.tierMax ?? "none"}`} label={t("rangeMax")} value={state.tierMax} onCommit={(next) => commitBound("tierMax", next)} />
        </div>
      </Section>
      <Section title={t("filterSample")}>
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
      <Section title={t("filterBasis")}>
        <div className="flex flex-wrap gap-1.5">
          {LIST_BASES.map((value) => (
            <Chip key={value} on={state.basis === value} onClick={() => onChange({ ...state, basis: value })}>
              {basisText[value]}
            </Chip>
          ))}
        </div>
      </Section>
      <div className="mt-3 flex items-center gap-1.5 border-t border-line pt-2 text-xs text-fg-dim">
        {total === null ? null : (
          <b data-testid="result-count" className="font-semibold text-fg">
            {t("resultCount", { n: total })}
          </b>
        )}
        <span aria-hidden="true">·</span>
        <button type="button" onClick={onReset} className="relative text-fg underline after:absolute after:-inset-3 after:content-['']">
          {t("resetFilters")}
        </button>
      </div>
    </div>
  );
}
