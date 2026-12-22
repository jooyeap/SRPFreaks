"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { ApiError } from "@/lib/api";
import { difficultyLabel, partLabel } from "@/lib/format";
import {
  DIFFICULTY_CHOICES,
  emptyChart,
  emptySongCreate,
  MAX_CHARTS,
  newProgress,
  PART_CHOICES,
  registerSong,
  SONG_CREATE_AFFECTED_KEYS,
  makeSongCreateSchema,
  type SongCreateInitial,
  type SongCreateValues,
} from "@/lib/song-admin";
import { PATTERN_CHOICES, RECOMMEND_CHOICES } from "@/lib/table-entry-admin";
import { useTranslations } from "next-intl";
import { TitleDuplicateNotice } from "@/components/song/TitleDuplicateNotice";
import { patternLabel, recommendLabel } from "@/lib/chart-labels";
import { useHistoryClose } from "@/lib/use-history-close";
import { useExitPresence, useHeldWhileOpen, ownEvent } from "@/lib/use-exit-presence";

const FIELD = "rounded-[10px] border border-line bg-card px-3 py-2 text-fg";

/**
 * 곡 등록 창(ROOT·ADMIN). TableEntryEditDialog와 같이 브라우저 기본 <dialog>를 쓴다
 * (포커스 가두기, Esc 닫기를 브라우저가 처리하고, 바깥 클릭으로는 닫히지 않는다). 모바일은 아래 시트, md 이상은 가운데 창이다.
 * tableId가 있으면 서열표 화면에서 연 것이라 채보마다 서열표 값(기준 난이도·추천도·속성)을 같이 받고 서열표에도 추가한다.
 * 닫으면 안의 폼을 지워서(언마운트) 다시 열 때 빈 폼으로 시작한다.
 */
export function SongCreateDialog({
  open,
  tableId,
  initial = null,
  onClose,
}: {
  open: boolean;
  tableId: number | null;
  /** 건의에서 열 때 미리 채울 값(곡명과 요청 채보). 레벨·기준 난이도 등은 관리자가 직접 넣는다. */
  initial?: SongCreateInitial | null;
  onClose: () => void;
}) {
  const t = useTranslations();
  const ref = useRef<HTMLDialogElement>(null);
  // 뒤로 가기를 누르면 이 창만 닫힌다(lib/history-layers.ts)
  useHistoryClose(open, onClose);
  // 닫힘 모션(D82): open이 false가 된 뒤에도 나가는 모션이 끝날 때까지 창을 남긴다. history·포커스 판단은 계속 open 기준이다
  const exit = useExitPresence(open, { onRequestClose: onClose });
  const shown = useHeldWhileOpen(open, { tableId, initial });
  const titleId = useId();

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
      aria-labelledby={titleId}
      onClose={ownEvent(onClose)}
      {...exit.dialogProps}
      className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90vh] w-full max-w-none overflow-y-auto rounded-t-[20px] border border-line bg-card px-5 pb-5 pt-2.5 text-fg backdrop:bg-black/60 md:inset-0 md:m-auto md:max-w-xl md:rounded-xl"
    >
      {exit.present ? (
        <>
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-chip-line md:hidden" aria-hidden="true" />
          <h2 id={titleId} className="mb-3 text-lg font-extrabold">
            {t("Songs.create")}
          </h2>
          <SongCreateForm tableId={shown.tableId} initial={shown.initial} onDone={onClose} />
        </>
      ) : null}
    </dialog>
  );
}

function SongCreateForm({
  tableId,
  initial,
  onDone,
}: {
  tableId: number | null;
  initial: SongCreateInitial | null;
  onDone: () => void;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  // 등록 진행 상태(곡/채보 id). 렌더가 바뀌어도 유지돼야 해서 ref에 둔다. 실패 후 다시 시도할 때 이미 만든 것을 건너뛴다.
  const progress = useRef(newProgress());
  const [locked, setLocked] = useState(false); // 곡은 만들어졌는데 채보 저장이 실패한 상태: 값을 바꾸지 못하게 잠근다
  const [createdSongId, setCreatedSongId] = useState<number | null>(null);

  const schema = useMemo(() => makeSongCreateSchema(t), [t]);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<SongCreateValues>({ resolver: zodResolver(schema), defaultValues: emptySongCreate(initial ?? undefined), mode: "onTouched" });
  const { fields, append, remove } = useFieldArray({ control, name: "charts" });
  const titleValue = useWatch({ control, name: "title" });

  const mutation = useMutation({
    mutationFn: (values: SongCreateValues) => registerSong(values, tableId, progress.current),
    onSuccess: async (songId) => {
      await Promise.all(SONG_CREATE_AFFECTED_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      setCreatedSongId(songId);
    },
    onError: async () => {
      if (progress.current.songId !== null) {
        // 곡은 이미 생겼으니 목록은 새로 받는다
        setLocked(true);
        await Promise.all(SONG_CREATE_AFFECTED_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      }
    },
  });

  if (createdSongId !== null) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="text-sm text-fg">
          {t("SongCreate.created")}
        </p>
        <div className="flex gap-2.5">
          <Link
            href={`/songs/${createdSongId}?from=songs`}
            className="flex h-12 flex-1 items-center justify-center rounded-xl border border-ctl text-sm font-bold text-fg hover:bg-table-head"
          >
            {t("SongCreate.viewSong")}
          </Link>
          <button type="button" onClick={onDone} className="h-12 flex-1 rounded-xl bg-chip-on-bg text-sm font-extrabold text-chip-on-fg">
            {t("SongCreate.close")}
          </button>
        </div>
      </div>
    );
  }

  const failure = mutation.error;
  const fieldLines = failure instanceof ApiError && failure.fieldErrors ? Object.values(failure.fieldErrors) : [];
  const serverMessage =
    failure instanceof ApiError ? failure.message : failure ? t("Song.saveFailed") : null;
  const chartsError = errors.charts?.root?.message ?? errors.charts?.message;

  return (
    <form onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate className="flex flex-col gap-4">
      <fieldset disabled={locked} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="song-title" className="text-sm text-fg-sub">
            {t("Songs.colTitle")}
          </label>
          <input
            id="song-title"
            type="text"
            autoComplete="off"
            aria-invalid={errors.title ? true : undefined}
            className={FIELD}
            {...register("title")}
          />
          {errors.title ? (
            <p role="alert" className="text-sm text-fg">
              {errors.title.message}
            </p>
          ) : null}
          <TitleDuplicateNotice title={titleValue ?? ""} />
        </div>

        <div className="flex flex-wrap gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <label htmlFor="song-artist" className="text-sm text-fg-sub">
              {t("Song.fieldArtist")}
            </label>
            <input id="song-artist" type="text" autoComplete="off" className={FIELD} {...register("artist")} />
            {errors.artist ? (
              <p role="alert" className="text-sm text-fg">
                {errors.artist.message}
              </p>
            ) : null}
          </div>
          <div className="flex w-40 flex-col gap-1">
            <label htmlFor="song-version" className="text-sm text-fg-sub">
              {t("Songs.version")}
            </label>
            <input id="song-version" type="text" autoComplete="off" className={FIELD} {...register("addedVersion")} />
            {errors.addedVersion ? (
              <p role="alert" className="text-sm text-fg">
                {errors.addedVersion.message}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-sm text-fg-sub">{t("Songs.colChart")}</p>
          {fields.map((field, index) => {
            const chartErrors = errors.charts?.[index];
            const n = index + 1;
            return (
              <div key={field.id} className="flex flex-col gap-2 rounded-xl border border-line p-3">
                {/* items-stretch: 선택 상자·입력칸·삭제 버튼의 높이를 한 줄에서 같게 맞춘다(버튼은 글자가 작아 혼자 낮아 보였다) */}
                <div className="flex flex-wrap items-stretch gap-2">
                  <select aria-label={t("SongCreate.chartPart", { n })} className={FIELD} {...register(`charts.${index}.part`)}>
                    {PART_CHOICES.map((part) => (
                      <option key={part} value={part}>
                        {partLabel(part)}
                      </option>
                    ))}
                  </select>
                  <select aria-label={t("SongCreate.chartDifficulty", { n })} className={FIELD} {...register(`charts.${index}.difficulty`)}>
                    {DIFFICULTY_CHOICES.map((difficulty) => (
                      <option key={difficulty} value={difficulty}>
                        {difficultyLabel(difficulty)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder={t("SongCreate.levelPlaceholder")}
                    aria-label={t("SongCreate.chartLevel", { n })}
                    aria-invalid={chartErrors?.level ? true : undefined}
                    // font-num을 쓰지 않는다: 옆 선택 상자(본문 글꼴)와 글꼴이 다르면 글자 위치가 어긋나고, 한글 placeholder는 숫자 글꼴에 글자가 없어 대체 글꼴로 그려진다
                    className={`${FIELD} w-28`}
                    {...register(`charts.${index}.level`)}
                  />
                  <button
                    type="button"
                    onClick={() => remove(index)}
                    disabled={fields.length === 1}
                    aria-label={t("SongCreate.chartRemove", { n })}
                    className="ml-auto inline-flex items-center rounded-lg border border-ctl px-4 text-sm text-fg-sub enabled:hover:text-fg disabled:opacity-40"
                  >
                    {t("Song.delete")}
                  </button>
                </div>
                {chartErrors?.difficulty ? (
                  <p role="alert" className="text-sm text-fg">
                    {chartErrors.difficulty.message}
                  </p>
                ) : null}
                {chartErrors?.level ? (
                  <p role="alert" className="text-sm text-fg">
                    {chartErrors.level.message}
                  </p>
                ) : null}

                {tableId !== null ? (
                  <div className="flex flex-wrap items-start gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder={t("SongCreate.tierPlaceholder")}
                      aria-label={t("SongCreate.chartTier", { n })}
                      aria-invalid={chartErrors?.tier ? true : undefined}
                      className={`${FIELD} w-52`}
                      {...register(`charts.${index}.tier`)}
                    />
                    <select aria-label={t("SongCreate.chartRecommend", { n })} className={FIELD} {...register(`charts.${index}.recommend`)}>
                      <option value="">{t("SongCreate.noRecommend")}</option>
                      {RECOMMEND_CHOICES.map((value) => (
                        <option key={value} value={value}>
                          {recommendLabel(value, t)}
                        </option>
                      ))}
                    </select>
                    <select aria-label={t("SongCreate.chartPattern", { n })} className={FIELD} {...register(`charts.${index}.pattern`)}>
                      <option value="">{t("SongCreate.noPattern")}</option>
                      {PATTERN_CHOICES.map((value) => (
                        <option key={patternLabel(value, t)} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                {tableId !== null ? (
                  <label className="flex min-h-9 items-center gap-2 text-sm text-fg-sub">
                    <input type="checkbox" aria-label={t("SongCreate.chartRating", { n })} className="size-4" {...register(`charts.${index}.ratingEnabled`)} />
                    {t("Song.ratingEnabled")}
                  </label>
                ) : null}
                {chartErrors?.tier ? (
                  <p role="alert" className="text-sm text-fg">
                    {chartErrors.tier.message}
                  </p>
                ) : null}
              </div>
            );
          })}
          {chartsError ? (
            <p role="alert" className="text-sm text-fg">
              {chartsError}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => append(emptyChart())}
            disabled={fields.length >= MAX_CHARTS}
            className="self-start min-h-11 rounded-lg border border-ctl px-3 py-1.5 text-sm text-fg-sub enabled:hover:text-fg disabled:opacity-40"
          >
            {t("SongCreate.addChart")}
          </button>
        </div>
      </fieldset>

      {tableId !== null ? <p className="text-xs text-fg-dim">{t("Song.offNote")}</p> : null}
      <p className="text-xs text-fg-dim">
        {tableId !== null
          ? t("SongCreate.noteTable")
          : t("SongCreate.noteListOnly")}
        {t("SongCreate.noteCommon")}
      </p>

      {locked ? (
        <p role="alert" className="text-sm text-fg">
          {t("SongCreate.partialFail")}
        </p>
      ) : null}
      {serverMessage ? (
        <div role="alert" className="text-sm text-fg">
          <p>{serverMessage}</p>
          {fieldLines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      ) : null}

      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={onDone}
          className="h-12 w-24 rounded-xl border border-ctl text-sm font-bold text-fg-sub hover:text-fg"
        >
          {locked ? t("SongCreate.close") : t("Common.cancel")}
        </button>
        <button
          type="submit"
          disabled={mutation.isPending}
          className="h-12 flex-1 rounded-xl bg-chip-on-bg text-sm font-extrabold text-chip-on-fg disabled:opacity-60"
        >
          {mutation.isPending ? t("SongCreate.registering") : locked ? t("SongCreate.retryRest") : t("SongCreate.register")}
        </button>
      </div>
    </form>
  );
}
