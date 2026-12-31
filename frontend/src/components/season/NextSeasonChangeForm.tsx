"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslations } from "next-intl";
import type { z } from "zod";
import { ChartBadge } from "@/components/table/Badges";
import { useToast } from "@/components/Toast";
import { ApiError } from "@/lib/api";
import { patternLabel } from "@/lib/chart-labels";
import { formatTier } from "@/lib/format";
import { nextSeasonKeys } from "@/lib/next-season";
import { asMergedChange, cancelNextSeasonChange, saveNextSeasonChange, type NextSeasonTarget } from "@/lib/next-season-changes";
import { makeTableEntrySchema, PATTERN_CHOICES } from "@/lib/table-entry-admin";
import { newsChangeTexts } from "@/lib/tier-change-texts";

const FIELD = "w-full rounded-[10px] border border-line bg-card px-3 py-2 text-fg";

const makeSchema = (t: Parameters<typeof makeTableEntrySchema>[0]) => makeTableEntrySchema(t).pick({ tier: true, pattern: true });
type FormValues = z.infer<ReturnType<typeof makeSchema>>;

/**
 * 채보 하나의 다음 시즌 값(D135, ADMIN 이상, 시안 최종-2의 3번). 변경 목록의 창과 곡 상세의 `다음 시즌` 쪽이 같이 쓴다.
 * 검증은 지금 서열표 수정과 같은 규칙(makeTableEntrySchema)이고, 저장해도 지금 시즌은 바뀌지 않는다.
 * onDone은 저장하거나 지금 값으로 되돌린 뒤 불린다(changed = 바뀐 값이 남아 있는지).
 */
export function NextSeasonChangeForm({
  viewerId,
  target,
  submitLabel,
  onDone,
}: {
  viewerId: number;
  target: NextSeasonTarget;
  submitLabel: string;
  onDone: (changed: boolean) => void;
}) {
  const t = useTranslations();
  const ids = useId();
  const toast = useToast();
  const queryClient = useQueryClient();
  const schema = useMemo(() => makeSchema(t), [t]);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: {
      tier: target.nextTier === null ? "" : target.nextTier.toFixed(1),
      pattern: PATTERN_CHOICES.find((value) => value === target.nextPattern) ?? "",
    },
  });
  const parsed = schema.safeParse({ tier: useWatch({ control, name: "tier" }), pattern: useWatch({ control, name: "pattern" }) });
  const entered = parsed.success ? toBody(parsed.data) : null;
  const same = entered !== null && entered.tierLabel === target.tier && entered.pattern === target.pattern;

  // 다음 시즌의 점수·목록·개수를 모두 새로 받는다. 지금 시즌의 값은 바뀌지 않으므로 건드리지 않는다
  const refresh = () => queryClient.invalidateQueries({ queryKey: nextSeasonKeys.preview(viewerId) });
  const save = useMutation({
    mutationFn: (values: FormValues) => saveNextSeasonChange(target.songDifficultyId, toBody(values)),
    onSuccess: (chart) => {
      toast(chart.changed ? t("NextSeasonChanges.saved") : t("NextSeasonChanges.resetDone"));
      void refresh();
      onDone(chart.changed);
    },
    onError: (error) => {
      if (!(error instanceof ApiError) || !error.fieldErrors) return;
      if (error.fieldErrors.tierLabel) setError("tier", { message: error.fieldErrors.tierLabel });
      if (error.fieldErrors.pattern) setError("pattern", { message: error.fieldErrors.pattern });
    },
  });
  const reset = useMutation({
    mutationFn: () => cancelNextSeasonChange(target.songDifficultyId),
    onSuccess: () => {
      toast(t("NextSeasonChanges.resetDone"));
      void refresh();
      onDone(false);
    },
  });
  const pending = save.isPending || reset.isPending;
  const failure = save.error ?? reset.error;
  const failureText = failure === null || (failure instanceof ApiError && failure.fieldErrors) ? null : failure instanceof ApiError ? failure.message : t("Song.saveFailed");

  return (
    <form
      onSubmit={handleSubmit((values) => {
        reset.reset();
        save.mutate(values);
      })}
      noValidate
      className="flex flex-col gap-4"
    >
      <div className="min-w-0">
        <p className="truncate text-[15px] font-bold text-fg">{target.title}</p>
        <p className="mt-1">
          <ChartBadge part={target.part} difficulty={target.difficulty} level={target.level} />
        </p>
      </div>
      <Field id={`${ids}-tier`} label={t("Song.ratingConstant")} now={formatTier(target.tier, t)} error={errors.tier?.message}>
        <input
          id={`${ids}-tier`}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder={t("Song.emptyIsUndecided")}
          aria-invalid={errors.tier ? true : undefined}
          aria-describedby={`${ids}-tier-now`}
          className={`${FIELD} font-num`}
          {...register("tier")}
        />
      </Field>
      <Field id={`${ids}-pattern`} label={t("Song.pattern")} now={target.pattern === null ? t("Song.none") : patternLabel(target.pattern, t)} error={errors.pattern?.message}>
        <select id={`${ids}-pattern`} aria-describedby={`${ids}-pattern-now`} className={FIELD} {...register("pattern")}>
          <option value="">{t("Song.none")}</option>
          {PATTERN_CHOICES.map((value) => (
            <option key={value} value={value}>
              {patternLabel(value, t)}
            </option>
          ))}
        </select>
      </Field>
      {entered ? (
        <div role="status" className="break-keep rounded-xl bg-table-head px-3 py-2.5 text-[13px] leading-6 text-fg">
          {same ? <p>{t("NextSeasonChanges.same")}</p> : changeLines(target, entered, t).map((line) => <p key={line}>{line}</p>)}
        </div>
      ) : null}
      <p className="break-keep text-xs text-fg-dim">{t("NextSeasonChanges.valueNote")}</p>
      {failureText ? (
        <p role="alert" className="text-sm text-fg">
          {failureText}
        </p>
      ) : null}
      <div className="flex gap-2.5">
        {target.changed ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              save.reset();
              reset.mutate();
            }}
            className="h-12 min-w-28 rounded-xl border border-ctl px-3 text-sm font-bold text-fg-sub hover:text-fg disabled:opacity-60"
          >
            {reset.isPending ? t("NextSeasonChanges.resetting") : t("NextSeasonChanges.reset")}
          </button>
        ) : null}
        {/* 바꾼 것이 없고 넣어 둔 변경도 없으면 저장할 것이 없다 */}
        <button
          type="submit"
          disabled={pending || (same && !target.changed)}
          className="h-12 min-w-0 flex-1 rounded-xl bg-chip-on-bg px-2 text-sm font-extrabold text-chip-on-fg disabled:opacity-40"
        >
          {save.isPending ? t("Song.saving") : submitLabel}
        </button>
      </div>
    </form>
  );
}

function toBody(values: FormValues): { tierLabel: number | null; pattern: string | null } {
  return { tierLabel: values.tier === "" ? null : Number(values.tier), pattern: values.pattern === "" ? null : values.pattern };
}

/** 저장하면 무엇이 바뀌는지. 기준과 상수는 한 줄, 속성은 다음 줄이다. 글자는 변경 목록과 같은 곳(newsChangeTexts)에서 만든다. */
function changeLines(target: NextSeasonTarget, next: { tierLabel: number | null; pattern: string | null }, t: Parameters<typeof newsChangeTexts>[1]): string[] {
  const row = {
    changedAt: "", created: false, songId: 0, title: target.title, songDifficultyId: target.songDifficultyId, part: target.part, difficulty: target.difficulty, level: target.level,
    beforeTier: target.tier, afterTier: next.tierLabel, beforePattern: target.pattern, afterPattern: next.pattern, beforeRecommend: null, afterRecommend: null,
  };
  const texts = newsChangeTexts(asMergedChange(row), t);
  return target.tier === next.tierLabel ? texts : [texts.slice(0, 2).join(" · "), ...texts.slice(2)];
}

function Field({ id, label, now, error, children }: { id: string; label: string; now: string; error?: string; children: ReactNode }) {
  const t = useTranslations("NextSeasonChanges");
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2 text-sm text-fg-sub">
        <label htmlFor={id}>{label}</label>
        <span id={`${id}-now`} className="shrink-0 text-xs text-fg-dim">
          {t.rich("now", { value: now, n: (chunks) => <b className="font-num text-fg-sub">{chunks}</b> })}
        </span>
      </div>
      {children}
      {error ? (
        <p role="alert" className="text-sm text-fg">
          {error}
        </p>
      ) : null}
    </div>
  );
}
