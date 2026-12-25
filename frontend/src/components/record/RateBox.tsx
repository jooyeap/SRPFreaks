"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { useTranslations } from "next-intl";
import { HelpTip } from "@/components/HelpTip";
import { StageProgress } from "@/components/song/MyRecordCard";
import { StageBadge } from "@/components/table/StageBadge";
import { formatRate } from "@/lib/format";
import { cleanRateTyping, rateDisplayCaret, rateInputDisplay } from "@/lib/rate-input";
import { stageGap } from "@/lib/stage";
import type { AchievementStage } from "@/lib/types";

/**
 * 단계 색 상자: 큰 달성률 + 단계 칩 + 오른쪽 두 줄 + 막대.
 * 기록 입력칸(RateField)과 저장 결과 카드(SaveResultCard)가 같은 모양을 쓴다.
 * 색은 곡 상세 내 기록과 같은 클래스(`stage-box`·`stage-bar`)만 쓴다.
 */
export function RateBox({
  stage,
  value,
  after,
  right,
  invalid = false,
  progress,
  className = "",
  children,
}: {
  stage: AchievementStage | null;
  /** 큰 글자 */
  value: ReactNode;
  /** 단계 칩 바로 뒤(S+ 설명 버튼) */
  after?: ReactNode;
  right: ReactNode;
  invalid?: boolean;
  /** 아래 막대 */
  progress: ReactNode;
  className?: string;
  /** 상자 위에 겹치는 입력칸 */
  children?: ReactNode;
}) {
  return (
    <div
      data-stage={stage ?? undefined}
      data-testid="rate-box"
      className={`relative rounded-[14px] border pb-2 pl-[18px] pr-3.5 pt-2.5 ${stage ? "stage-box" : invalid ? "border-danger" : "border-ctl"} ${className}`}
    >
      {/* 왼쪽 색 막대만 모서리에 맞춰 자른다. 상자째 자르면(overflow-hidden) `?` 설명 상자까지 잘린다 */}
      {stage ? (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[13px]">
          <span className="stage-bar absolute inset-y-0 left-0 w-1" />
        </span>
      ) : null}
      {children}
      <div className="flex min-h-[42px] items-center gap-2">
        <span
          className={`whitespace-nowrap font-num text-4xl font-bold leading-none ${
            stage === "FC" || stage === "EXC" ? "stage-grad-text" : "text-fg"
          }`}
        >
          {value}
        </span>
        {stage ? <StageBadge stage={stage} size="xl" /> : null}
        {after}
        <span className="ml-auto flex shrink-0 flex-col items-end whitespace-nowrap text-xs leading-[1.45] text-fg-sub">{right}</span>
      </div>
      {progress}
    </div>
  );
}

/** 설명 상자가 열려 있을 때의 Esc는 설명만 닫는다. 막지 않으면 바깥 기록 창까지 닫기 확인이 뜬다 */
function keepEscInside(event: KeyboardEvent<HTMLElement>) {
  if (event.key === "Escape" && event.currentTarget.querySelector('[aria-expanded="true"]')) {
    event.preventDefault();
  }
}

/**
 * 달성률 입력칸.
 *
 * 치는 방식은 그대로다: 진짜 `<input>`(정수, 숫자 키패드)이 상자 전체를 덮고 있고 글자만 투명하다.
 * 그 아래에 소수점이 찍힌 값을 크게 그리고, 진짜 커서·선택 위치를 읽어 같은 자리에 커서를 그린다.
 * 투명한 칸을 쓰는 이유: 칸의 글자를 `96.50`으로 바꿔 쓰면 치는 도중 커서가 튀고 지우기가 어긋난다.
 */
export function RateField({
  field,
  text,
  rate,
  stage,
  invalid,
  describedBy,
}: {
  /** React Hook Form의 register("achievementRate") */
  field: UseFormRegisterReturn;
  /** 칸에 든 정수 글자 */
  text: string;
  /** text를 읽은 달성률. 빈칸이거나 범위 밖이면 null */
  rate: number | null;
  stage: AchievementStage | null;
  invalid: boolean;
  describedBy?: string;
}) {
  const t = useTranslations();
  const [focused, setFocused] = useState(false);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const readSelection = (input: HTMLInputElement) => {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    setSelection((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  };

  const shown = rateInputDisplay(text);
  const from = rateDisplayCaret(text, Math.min(selection.start, text.length));
  const to = rateDisplayCaret(text, Math.min(selection.end, text.length));
  const caret = focused && from === to ? <span data-testid="rate-caret" className="rate-caret" /> : null;
  const gap = rate !== null && stage ? stageGap(rate, stage) : null;

  return (
    <RateBox
      stage={stage}
      invalid={invalid}
      className="has-[#achievementRate:focus]:outline-2 has-[#achievementRate:focus]:outline-offset-2 has-[#achievementRate:focus]:outline-check-line"
      value={
        <span aria-hidden="true" data-testid="rate-shown">
          {shown === "" ? (
            <>
              {caret}
              <span className="ml-1.5 text-[22px] font-medium text-fg-faint">0 ~ 10000</span>
            </>
          ) : (
            <>
              {shown.slice(0, from)}
              {caret}
              {focused && to > from ? <span className="bg-check-line/35">{shown.slice(from, to)}</span> : shown.slice(from, to)}
              {shown.slice(to)}
            </>
          )}
        </span>
      }
      after={
        stage === "S+" ? (
          // 투명한 입력칸 위로 올려야 `?`를 누를 수 있다
          <span className="relative z-10" onKeyDown={keepEscInside}>
            <HelpTip title="S+" body={t("Record.stageSPlusNote")} ariaLabel={t("Record.stageSPlusAria")} />
          </span>
        ) : null
      }
      right={
        text === "" ? (
          <>
            <span>{t("Record.digitsOnly")}</span>
            <span className="font-num">{t("Record.digitsExample")}</span>
          </>
        ) : (
          <>
            <span>{t.rich("Record.typed", { value: text, b: (chunks) => <b className="font-num text-[13px] text-fg">{chunks}</b> })}</span>
            {gap ? (
              <span>
                {t.rich("Song.toNextStage", {
                  stage: gap.to,
                  gap: (gap.remainingHundredths / 100).toFixed(2),
                  b: (chunks) => <b className="font-num text-fg">{chunks}</b>,
                })}
              </span>
            ) : null}
          </>
        )
      }
      // 치는 동안(9 → 96 → 965) 막대가 생겼다 사라지면 상자 높이가 흔들려서, 70 미만과 빈칸에도 빈 막대를 둔다
      progress={text !== "" && rate === null ? null : <StageProgress rate={rate} keepEmpty />}
    >
      <input
        id="achievementRate"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="0 ~ 10000"
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        className="absolute inset-0 h-full w-full cursor-text rounded-[13px] bg-transparent pl-[18px] font-num text-4xl font-bold text-transparent caret-transparent outline-none forced-color-adjust-none selection:bg-transparent selection:text-transparent placeholder:text-transparent"
        {...field}
        onFocus={(event) => {
          setFocused(true);
          readSelection(event.currentTarget);
        }}
        onBlur={(event) => {
          setFocused(false);
          return field.onBlur(event);
        }}
        onSelect={(event) => readSelection(event.currentTarget)}
        // 숫자 이외의 글자(소수점 포함)는 칸에 들어가지 못하게 지우고, 5자리(10000)까지만 받는다.
        // RHF의 register(options.onChange)는 값을 읽은 뒤에 불리므로, 읽기 전에 고치려고 onChange를 직접 감싼다
        onChange={(event) => {
          const input = event.target;
          const cleaned = cleanRateTyping(input.value, input.selectionStart ?? input.value.length);
          if (cleaned.value !== input.value) {
            input.value = cleaned.value;
            input.setSelectionRange(cleaned.caret, cleaned.caret);
          }
          readSelection(input);
          return field.onChange(event);
        }}
      />
      {/* 큰 숫자는 장식이라 읽지 않는다. 어떤 값으로 저장되는지는 이 줄이 알린다 */}
      <span aria-live="polite" className="sr-only">
        {rate === null ? "" : t("Record.rateInterpreted", { value: formatRate(rate) })}
      </span>
    </RateBox>
  );
}
