"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { NextSeasonTableForm } from "@/components/season/NextSeasonTableForm";
import { useToast } from "@/components/Toast";
import { ChartBadge } from "@/components/table/Badges";
import { ApiError } from "@/lib/api";
import type { TableEntryResponse } from "@/lib/api-types";
import {
  PATTERN_CHOICES,
  RECOMMEND_CHOICES,
  saveTableEntry,
  TABLE_ENTRY_AFFECTED_KEYS,
  makeTableEntrySchema,
  tableEntryToFormValues,
  toTableEntryBody,
  type TableEntryFormValues,
} from "@/lib/table-entry-admin";
import type { DifficultyType, InstrumentPart } from "@/lib/types";
import { useTranslations } from "next-intl";
import { useHistoryClose } from "@/lib/use-history-close";
import { useExitPresence, useHeldWhileOpen, ownEvent } from "@/lib/use-exit-presence";

/** 수정할 서열표 줄. entry가 null이면 표에 아직 없는 채보라서 저장하면 새 줄로 추가된다. */
export interface TableEntryTarget {
  tableId: number;
  songDifficultyId: number;
  songId: number;
  title: string;
  part: InstrumentPart;
  difficulty: DifficultyType;
  level: number;
  tier: number | null;
  entry: TableEntryResponse | null;
}

const FIELD = "rounded-[10px] border border-line bg-card px-3 py-2 text-fg";

/**
 * 서열표 값 수정 창(ROOT·ADMIN). RecordDialog와 같이 브라우저 기본 <dialog>를 쓴다
 * 표에 있는 채보면 위에 `지금 시즌 | 다음 시즌` 전환이 있고, 다음 시즌 쪽은 다음 시즌 변경(D135)의 폼을 쓴다.
 * (바깥 클릭 차단, 포커스 가두기, Esc 닫기를 브라우저가 처리한다). 모바일은 아래에서 올라오는 시트, md 이상은 가운데 창이다.
 */
export function TableEntryEditDialog({
  target,
  viewerId,
  seasonOn = false,
  onClose,
}: {
  target: TableEntryTarget | null;
  viewerId: number;
  /** 다음 시즌 모드(D133)면 `다음 시즌`이 먼저 열린다 */
  seasonOn?: boolean;
  onClose: () => void;
}) {
  const t = useTranslations();
  const ref = useRef<HTMLDialogElement>(null);
  // 뒤로 가기를 누르면 이 창만 닫힌다(lib/history-layers.ts)
  useHistoryClose(target !== null, onClose);
  // 닫힘 모션(D82, 모션 PR 4): open이 false가 된 뒤에도 나가는 모션이 끝날 때까지 창을 남긴다. history·포커스 판단은 계속 open 기준이다
  const exit = useExitPresence(target !== null, { onRequestClose: onClose });
  const shown = useHeldWhileOpen(target !== null, { target }).target;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) {
      return;
    }
    if (exit.present && !dialog.open) {
      // 일부 환경(테스트용 가짜 브라우저)에는 showModal이 없어서 open 속성으로 대신한다
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
    } else if (!exit.present && dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [exit.present]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="table-entry-dialog-title"
      onClose={ownEvent(onClose)}
      {...exit.dialogProps}
      // 창 바깥(::backdrop)을 눌렀을 때만 닫는다. 창 안쪽 여백을 눌러도 target이 dialog 자신이라서 좌표로 구분한다
      // (입력 중에 여백을 잘못 눌러 내용이 사라지지 않게).
      onClick={(event) => {
        if (event.target !== ref.current) {
          return;
        }
        const rect = ref.current.getBoundingClientRect();
        const inside =
          event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
        if (!inside) {
          onClose();
        }
      }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90vh] w-full max-w-none overflow-y-auto rounded-t-[20px] border border-line bg-card px-5 pb-5 pt-2.5 text-fg backdrop:bg-black/60 md:inset-0 md:m-auto md:max-w-md md:rounded-xl"
    >
      {exit.present && shown ? (
        <>
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-chip-line md:hidden" aria-hidden="true" />
          <h2 id="table-entry-dialog-title" className="mb-3 text-lg font-extrabold">
            {shown.entry ? t("Song.editTableEntry") : t("Song.addToTable")}
          </h2>
          {/* key: 다른 채보로 열면 폼을 새로 만들어 초기값이 맞게 한다 */}
          <SeasonForms key={shown.songDifficultyId} target={shown} viewerId={viewerId} seasonOn={seasonOn} onDone={onClose} />
        </>
      ) : null}
    </dialog>
  );
}

/** 지금 시즌과 다음 시즌 가운데 고른 쪽의 폼. 표에 없는 채보는 다음 시즌 값을 넣을 수 없어 전환을 두지 않는다. */
function SeasonForms({ target, viewerId, seasonOn, onDone }: { target: TableEntryTarget; viewerId: number; seasonOn: boolean; onDone: () => void }) {
  const t = useTranslations("NextSeasonChanges");
  const [next, setNext] = useState(seasonOn && target.entry !== null);
  if (target.entry === null) return <TableEntryForm target={target} onDone={onDone} />;
  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label={t("seasonAria")} className="flex gap-0.5 rounded-xl border border-line bg-table-head p-1">
        {[false, true].map((value) => (
          <button
            key={String(value)}
            type="button"
            aria-pressed={next === value}
            onClick={() => setNext(value)}
            className={`min-h-11 flex-1 rounded-lg px-1 text-[13px] compact:min-h-9 ${next === value ? "bg-chip-on-bg font-bold text-chip-on-fg" : "text-fg-sub hover:text-fg"}`}
          >
            {value ? t("seasonNext") : t("seasonNow")}
          </button>
        ))}
      </div>
      {next ? <NextSeasonTableForm viewerId={viewerId} songId={target.songId} target={target} pattern={target.entry.pattern} onDone={onDone} /> : <TableEntryForm target={target} onDone={onDone} />}
    </div>
  );
}

function TableEntryForm({ target, onDone }: { target: TableEntryTarget; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const defaultValues = useMemo(() => tableEntryToFormValues(target.tier, target.entry), [target]);
  const schema = useMemo(() => makeTableEntrySchema(t), [t]);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors },
  } = useForm<TableEntryFormValues>({ resolver: zodResolver(schema), defaultValues, mode: "onTouched" });

  // 레이팅 반영 스위치는 입력칸이 아니라 켜짐/꺼짐 버튼이라 register 대신 useWatch/setValue로 다룬다
  // (watch 대신 useWatch: React Compiler 린트가 watch를 허용하지 않는다)
  const ratingEnabled = useWatch({ control, name: "ratingEnabled" });
  const tierValue = useWatch({ control, name: "tier" }).trim();
  const patternValue = useWatch({ control, name: "pattern" });
  // 스위치를 켜도 기준 난이도·속성이 없거나 속성이 '레이팅 제외'이면 계산에 들어가지 않는다 (서버 규칙과 같다)
  const switchIneffective = ratingEnabled && (tierValue === "" || patternValue === "" || patternValue === "레이팅 제외");

  const toast = useToast();
  const mutation = useMutation({
    mutationFn: (values: TableEntryFormValues) =>
      saveTableEntry(target.tableId, target.songDifficultyId, toTableEntryBody(values)),
    onSuccess: async () => {
      toast(t("Song.entrySaved"));
      await Promise.all(TABLE_ENTRY_AFFECTED_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      onDone();
    },
    onError: (error) => {
      // 서버가 필드별 오류를 주면 해당 입력칸 아래에 보여 준다 (서버의 필드 이름은 tierLabel)
      if (error instanceof ApiError && error.fieldErrors) {
        for (const [field, message] of Object.entries(error.fieldErrors)) {
          if (field === "tierLabel") {
            setError("tier", { message });
          } else if (field === "recommend" || field === "pattern") {
            setError(field, { message });
          }
        }
      }
    },
  });

  const failure = mutation.error;
  const serverMessage =
    failure instanceof ApiError && !failure.fieldErrors
      ? failure.message
      : failure && !(failure instanceof ApiError)
        ? t("Song.saveFailed")
        : null;

  return (
    <form onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate className="flex flex-col gap-4">
      <div className="min-w-0">
        <p className="truncate text-[15px] font-bold text-fg">{target.title}</p>
        <p className="mt-1 flex items-center gap-2 text-xs text-fg-sub">
          <ChartBadge part={target.part} difficulty={target.difficulty} level={target.level} />
        </p>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="entry-tier" className="text-sm text-fg-sub">
          {t("Song.ratingConstant")}
        </label>
        <input
          id="entry-tier"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder={t("Song.emptyIsUndecided")}
          aria-invalid={errors.tier ? true : undefined}
          aria-describedby="entry-tier-hint"
          className={`${FIELD} w-40 font-num`}
          {...register("tier")}
        />
        <p id="entry-tier-hint" className="break-keep text-[11px] text-fg-faint">
          {t("Song.tierHint")}
        </p>
        {errors.tier ? (
          <p role="alert" className="text-sm text-fg">
            {errors.tier.message}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="entry-recommend" className="text-sm text-fg-sub">
            {t("Song.recommendLevel")}
          </label>
          <select id="entry-recommend" className={FIELD} {...register("recommend")}>
            <option value="">{t("Song.none")}</option>
            {RECOMMEND_CHOICES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          {errors.recommend ? (
            <p role="alert" className="text-sm text-fg">
              {errors.recommend.message}
            </p>
          ) : null}
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="entry-pattern" className="text-sm text-fg-sub">
            {t("Song.pattern")}
          </label>
          <select id="entry-pattern" className={FIELD} {...register("pattern")}>
            <option value="">{t("Song.none")}</option>
            {PATTERN_CHOICES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          {errors.pattern ? (
            <p role="alert" className="text-sm text-fg">
              {errors.pattern.message}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <span id="entry-rating-label" className="text-sm text-fg-sub">
            {t("Song.ratingEnabled")}
          </span>
          <span className="flex items-center gap-2">
            {/* 색만으로 구분하지 않도록 켜짐/꺼짐 글자를 같이 보여 준다 */}
            <span className="font-num text-xs font-semibold text-fg">{ratingEnabled ? t("Song.on") : t("Song.off")}</span>
            <button
              type="button"
              role="switch"
              aria-checked={ratingEnabled}
              aria-labelledby="entry-rating-label"
              aria-describedby="entry-rating-hint"
              onClick={() => setValue("ratingEnabled", !ratingEnabled, { shouldDirty: true })}
              className={`relative h-6 w-11 shrink-0 rounded-lg border border-ctl motion-switch-track ${
                ratingEnabled ? "bg-chip-on-bg" : "bg-table-head"
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-0.5 left-0.5 h-4.5 w-4.5 rounded-full motion-switch-thumb ${
                  ratingEnabled ? "translate-x-5 bg-chip-on-fg" : "bg-fg-dim"
                }`}
              />
            </button>
          </span>
        </div>
        <p id="entry-rating-hint" className="break-keep text-[11px] text-fg-faint">
          {t("Song.offNote")}
        </p>
        {switchIneffective ? (
          <p role="status" className="break-keep text-sm text-fg">
            {t("Song.notCounted")}
          </p>
        ) : null}
      </div>

      <p className="break-keep text-xs text-fg-dim">
        {t("Song.entryNote")}
      </p>

      {serverMessage ? (
        <p role="alert" className="text-sm text-fg">
          {serverMessage}
        </p>
      ) : null}

      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={onDone}
          className="h-12 w-24 rounded-xl border border-ctl text-sm font-bold text-fg-sub hover:text-fg"
        >
          {t("Common.cancel")}
        </button>
        <button
          type="submit"
          disabled={mutation.isPending}
          className="h-12 flex-1 rounded-xl bg-chip-on-bg text-sm font-extrabold text-chip-on-fg disabled:opacity-60"
        >
          {mutation.isPending ? t("Song.saving") : target.entry ? t("Song.save") : t("Song.add")}
        </button>
      </div>
    </form>
  );
}
