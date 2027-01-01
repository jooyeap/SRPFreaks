"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslations } from "next-intl";
import { ChartBadge } from "@/components/table/Badges";
import { useToast } from "@/components/Toast";
import { ApiError } from "@/lib/api";
import { patternLabel, recommendLabel } from "@/lib/chart-labels";
import { formatTier } from "@/lib/format";
import { nextSeasonKeys } from "@/lib/next-season";
import { asMergedChange, cancelNextSeasonChange, saveNextSeasonChange, type NextSeasonChange, type NextSeasonTarget } from "@/lib/next-season-changes";
import {
  makeTableEntrySchema,
  PATTERN_CHOICES,
  RECOMMEND_CHOICES,
  toTableEntryBody,
  type TableEntryFormValues,
  type TableEntryUpdateBody,
} from "@/lib/table-entry-admin";
import { newsChangeTexts } from "@/lib/tier-change-texts";
import type { MergedTierChange } from "@/lib/tier-changes";

const FIELD = "w-full rounded-[10px] border border-line bg-card px-3 py-2 text-fg";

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
  const schema = useMemo(() => makeTableEntrySchema(t), [t]);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors },
  } = useForm<TableEntryFormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: {
      tier: target.nextTier === null ? "" : target.nextTier.toFixed(1),
      recommend: RECOMMEND_CHOICES.find((value) => value === target.nextRecommend) ?? "",
      pattern: PATTERN_CHOICES.find((value) => value === target.nextPattern) ?? "",
      ratingEnabled: target.nextRatingEnabled ?? false,
    },
  });
  const ratingEnabled = useWatch({ control, name: "ratingEnabled" });
  const parsed = schema.safeParse({
    tier: useWatch({ control, name: "tier" }),
    recommend: useWatch({ control, name: "recommend" }),
    pattern: useWatch({ control, name: "pattern" }),
    ratingEnabled,
  });
  const entered = parsed.success ? toTableEntryBody(parsed.data) : null;
  const same =
    entered !== null &&
    entered.tierLabel === target.tier &&
    entered.pattern === target.pattern &&
    entered.recommend === target.recommend &&
    entered.ratingEnabled === (target.ratingEnabled ?? false);

  // 다음 시즌의 점수·목록·개수를 모두 새로 받는다. 지금 시즌의 값은 바뀌지 않으므로 건드리지 않는다
  const refresh = () => queryClient.invalidateQueries({ queryKey: nextSeasonKeys.preview(viewerId) });
  const save = useMutation({
    mutationFn: (values: TableEntryFormValues) => saveNextSeasonChange(target.songDifficultyId, toTableEntryBody(values)),
    onSuccess: (chart) => {
      toast(chart.changed ? t("NextSeasonChanges.saved") : t("NextSeasonChanges.resetDone"));
      void refresh();
      onDone(chart.changed);
    },
    onError: (error) => {
      if (!(error instanceof ApiError) || !error.fieldErrors) return;
      if (error.fieldErrors.tierLabel) setError("tier", { message: error.fieldErrors.tierLabel });
      if (error.fieldErrors.recommend) setError("recommend", { message: error.fieldErrors.recommend });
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
      <div className="grid grid-cols-2 items-end gap-3">
        <Field id={`${ids}-recommend`} label={t("Song.recommendLevel")} now={target.recommend === null ? t("Song.none") : recommendLabel(target.recommend, t)} error={errors.recommend?.message}>
          <select id={`${ids}-recommend`} aria-describedby={`${ids}-recommend-now`} className={FIELD} {...register("recommend")}>
            <option value="">{t("Song.none")}</option>
            {RECOMMEND_CHOICES.map((value) => (
              <option key={value} value={value}>
                {recommendLabel(value, t)}
              </option>
            ))}
          </select>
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
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 text-sm text-fg-sub">
          <span id={`${ids}-rating`}>{t("Song.ratingEnabled")}</span>
          <Now id={`${ids}-rating-now`} value={target.ratingEnabled ? t("Song.on") : t("Song.off")} />
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span aria-hidden="true" className="text-xs font-semibold text-fg">{ratingEnabled ? t("Song.on") : t("Song.off")}</span>
          {/* 모양은 지금 시즌 폼의 스위치와 같고, 누르는 영역만 위아래로 넓혀 44px이다 */}
          <button
            type="button"
            role="switch"
            aria-checked={ratingEnabled}
            aria-labelledby={`${ids}-rating`}
            aria-describedby={`${ids}-rating-now`}
            onClick={() => setValue("ratingEnabled", !ratingEnabled, { shouldDirty: true })}
            className={`relative h-6 w-11 shrink-0 rounded-lg border border-ctl motion-switch-track after:absolute after:-inset-x-2 after:-inset-y-[11px] after:content-[''] ${ratingEnabled ? "bg-chip-on-bg" : "bg-table-head"}`}
          >
            <span
              aria-hidden="true"
              className={`absolute left-0.5 top-0.5 h-4.5 w-4.5 rounded-full motion-switch-thumb ${ratingEnabled ? "translate-x-5 bg-chip-on-fg" : "bg-fg-dim"}`}
            />
          </button>
        </span>
      </div>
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

/** 저장하면 무엇이 바뀌는지. 기준과 상수가 한 줄, 속성과 추천이 한 줄, 레이팅 반영이 한 줄이다. 글자는 변경 목록과 같은 곳(newsChangeTexts)에서 만든다. */
function changeLines(target: NextSeasonTarget, next: TableEntryUpdateBody, t: Parameters<typeof newsChangeTexts>[1]): string[] {
  const row: NextSeasonChange = {
    changedAt: "", created: false, songId: 0, title: target.title, songDifficultyId: target.songDifficultyId, part: target.part, difficulty: target.difficulty, level: target.level,
    beforeTier: target.tier, afterTier: next.tierLabel, beforePattern: target.pattern, afterPattern: next.pattern, beforeRecommend: target.recommend, afterRecommend: next.recommend,
    beforeRatingEnabled: target.ratingEnabled ?? false, afterRatingEnabled: next.ratingEnabled,
  };
  const change = asMergedChange(row);
  const line = (part: Partial<MergedTierChange>) => newsChangeTexts({ latest: row, created: false, tiers: [], patterns: [], recommends: [], ...part }, t).join(" · ");
  return [
    line({ tiers: change.tiers }),
    line({ patterns: change.patterns, recommends: change.recommends }),
    line({ ratings: change.ratings }),
  ].filter((text) => text !== "");
}

function Field({ id, label, now, error, children }: { id: string; label: string; now: string; error?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {/* 두 칸으로 나뉜 좁은 폭에서 값이 길면(`레이팅 제외`) 지금 값이 아래로 내려간다 */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm text-fg-sub">
        <label htmlFor={id}>{label}</label>
        <Now id={`${id}-now`} value={now} />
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

/** `지금 5.8`: 지금 시즌의 값 */
function Now({ id, value }: { id: string; value: string }) {
  const t = useTranslations("NextSeasonChanges");
  return (
    <span id={id} className="ml-auto shrink-0 text-xs text-fg-dim">
      {t.rich("now", { value, n: (chunks) => <b className="font-num text-fg-sub">{chunks}</b> })}
    </span>
  );
}
