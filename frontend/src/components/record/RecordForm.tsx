"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useForm, useWatch } from "react-hook-form";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useRecordDelete } from "@/components/RecordDeleteProvider";
import { useToast } from "@/components/Toast";
import { RateField } from "@/components/record/RateBox";
import { RecordList } from "@/components/record/RecordList";
import { ApiError } from "@/lib/api";
import { makeRecordSchema, type RecordFormValues } from "@/lib/record-schema";
import {
  AFFECTED_QUERY_KEYS,
  bestRecordOf,
  createRecord,
  isMaxRate,
  ratingChangeText,
  recordToFormValues,
  toRecordRequest,
  todaySeoul,
  updateRecord,
  type RecordResponse,
} from "@/lib/records";
import { chartTierAttrs, previewScore } from "@/lib/chart-tier";
import { buildRatingSheet } from "@/lib/rating-sheet";
import type { SaveOutcome } from "@/components/record/SaveResultCard";
import { SeasonRecordPreview } from "@/components/season/SeasonRecordPreview";
import { RatingPreviewLine } from "@/components/record/RatingPreviewLine";
import { EMPTY_MARK, formatRate, formatScore, rateFromInput } from "@/lib/format";
import { achievementStage } from "@/lib/stage";
import type { SkillResponse } from "@/lib/api-types";
import { entryGroupOf } from "@/lib/rating-preview";
import { fetchMySkill, skillKeys } from "@/lib/rating";
import { cachedSeasonState, loadSeasonState, type SeasonState } from "@/lib/season-change";
import { useSeasonMode } from "@/lib/season-mode";
import { useSeasonCharts, useSeasonRating } from "@/lib/use-season-rating";
import type { DifficultyType, InstrumentPart } from "@/lib/types";
import { useTranslations } from "next-intl";

/** 기록을 입력할 채보 정보 (서열표 줄에서 넘어온다). */
export interface RecordChart {
  songDifficultyId: number;
  /** 곡 id. 있으면 창 머리에 재킷을 그린다(D54). 서열표 줄처럼 songId를 가진 값을 그대로 넘겨도 된다 */
  songId?: number;
  title: string;
  part: InstrumentPart;
  difficulty: DifficultyType;
  level: number;
  /** 서열표의 레이팅 상수 난이도. 있으면 달성률을 입력하는 동안 점수를 바로 계산해 보여 준다. 미정이거나 모르면 null/생략 */
  tier?: number | null;
  /** 서열표의 속성(단일/복합…/레이팅 제외). 입력 중 "예상 레이팅"의 구역을 정하는 데 쓴다. 모르면 생략 */
  pattern?: string | null;
  /** 서열표 줄의 레이팅 반영 스위치. false면 예상 레이팅을 보이지 않는다. 생략하면 켜진 것으로 본다 */
  ratingEnabled?: boolean;
}

/**
 * 저장 후 레이팅(SkillResponse). 저장 전 값이 없으면 시트를 못 만드니 받지 않는다. 캐시의 합계가 서버가 알려 준 저장 후 합계(ratingChange.totalAfter)와 같으면 그대로 쓰고,
 * 다르면(무효화가 아직 다시 받지 못한 경우) 한 번 새로 받는다. 실패하면 undefined라 시트 없이 기존 결과 카드만 보인다.
 */
async function loadSkillAfter(
  queryClient: QueryClient,
  userId: number | undefined,
  before: SkillResponse | undefined,
  expectedTotal: number | undefined,
): Promise<SkillResponse | undefined> {
  if (userId === undefined || !before || expectedTotal === undefined) {
    return undefined;
  }
  const cached = queryClient.getQueryData<SkillResponse>(skillKeys.me(userId));
  if (cached && Math.abs(cached.totalScore - expectedTotal) <= 0.011) {
    return cached;
  }
  try {
    return await queryClient.fetchQuery({ queryKey: skillKeys.me(userId), queryFn: ({ signal }) => fetchMySkill(signal), staleTime: 0 });
  } catch {
    return undefined;
  }
}

const FIELD_NAMES = ["achievementRate", "fullCombo", "playedDate", "memo"] as const;
type FieldName = (typeof FIELD_NAMES)[number];

function isFieldName(name: string): name is FieldName {
  return (FIELD_NAMES as readonly string[]).includes(name);
}

/**
 * 버튼을 눌러도 초점이 입력칸에 그대로 있게 한다.
 * 초점이 버튼으로 옮겨 가면 휴대폰 키보드가 닫히고, 그 바람에 버튼이 움직여 누르기가 빗나간다.
 * 키보드(Tab)로 옮겨 가는 것은 막지 않는다.
 */
function keepFocus(event: MouseEvent<HTMLElement>) {
  event.preventDefault();
}

/** 한 줄짜리 항목(이름 왼쪽, 값 오른쪽). 줄 순서는 키보드가 떠도 바뀌지 않는다 */
const ROW = "border-b border-row-line";
const ROW_LINE = "flex min-h-[46px] items-center justify-between gap-3 text-sm text-fg";

/**
 * 기록 등록/수정 폼. record가 있으면 수정(같은 화면, 저장은 PUT, "이 기록 삭제"가 붙는다), 없으면 등록이다 (DESIGN-UI 10장).
 * 수정에서는 채보를 바꿀 수 없다. 잘못 골랐으면 삭제 후 다시 입력한다 (서버 규칙). React Hook Form이 입력 상태를, Zod가 검사를 맡는다.
 * 달성 단계 미리보기는 입력값에서 계산해서 보여 줄 뿐이고, 단계는 저장하지 않는다 (D9, D24).
 */
export function RecordForm({
  chart,
  record,
  userId,
  myRecords,
  onEditRecord,
  onSaved,
  onDeleted,
  onDirtyChange,
}: {
  chart: RecordChart;
  record?: RecordResponse;
  /** 로그인한 사용자 id. 있으면 입력 중 "예상 레이팅"을 보인다(내 레이팅 목록을 받아 계산) */
  userId?: number;
  /** 이 채보의 내 기록. 아직 모르면(비로그인·불러오기 실패) 생략한다: `첫 기록`이라고 단정하지 않는다 */
  myRecords?: readonly RecordResponse[];
  /** 내 기록 줄에서 고칠 기록을 골랐을 때 */
  onEditRecord?: (record: RecordResponse) => void;
  onSaved: (saved: RecordResponse, outcome: SaveOutcome) => void;
  onDeleted?: () => void;
  /** 입력값이 처음과 달라졌는지 알린다. 창이 확인 없이 닫혀 입력이 사라지는 일을 막는 데 쓴다 */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const toast = useToast();
  // 스키마와 기본값은 한 번만 만든다 ("오늘"은 폼을 연 시점 기준)
  const schema = useMemo(() => makeRecordSchema(t, todaySeoul), [t]);
  const defaultValues = useMemo<RecordFormValues>(
    () =>
      record
        ? recordToFormValues(record)
        : { achievementRate: "", fullCombo: false, playedDate: todaySeoul(), memo: "" },
    [record],
  );
  // 다음 시즌 모드(D133): 저장 요청은 같고, 미리보기와 결과만 다음 시즌 값으로 바꾼다.
  // 저장하기 전 값은 폼이 열릴 때 미리 받아 둔다(저장 버튼을 누른 뒤에 받으면 저장이 늦어진다)
  const seasonOn = useSeasonMode();
  const chartTier = chart.tier ?? null;
  useSeasonRating(userId ?? 0, seasonOn && userId !== undefined);
  useSeasonCharts(userId, chartTier, seasonOn);
  const seasonBeforeRef = useRef<SeasonState | null>(null);
  const { requestDelete } = useRecordDelete();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // 메모는 접어 두고, 적힌 메모가 있으면 처음부터 펼친다
  const [memoOpen, setMemoOpen] = useState(defaultValues.memo !== "");
  const [memoAsked, setMemoAsked] = useState(false);
  // 저장 요청이 떠 있는 동안 true. isPending은 다음 렌더에야 바뀌어서, 빠르게 두 번 누르면 두 번 저장될 수 있다
  const savingRef = useRef(false);
  // 저장이 끝나기 전에 창을 닫거나 다른 기록으로 옮겼으면 결과 화면을 띄우지 않는다
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const {
    register,
    handleSubmit,
    control,
    setError,
    setFocus,
    setValue,
    formState: { errors, isDirty },
  } = useForm<RecordFormValues>({ resolver: zodResolver(schema), defaultValues, mode: "onTouched" });

  // 폼이 열리면(수정 대상이 바뀌어 다시 만들어질 때도) 달성률 칸으로 바로 커서를 둔다: 기록 입력의 첫 동작이 달성률이다
  useEffect(() => {
    setFocus("achievementRate");
  }, [setFocus]);
  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false); // 폼이 사라지면 더 이상 지킬 입력이 없다
  }, [isDirty, onDirtyChange]);

  // useWatch: 입력이 바뀔 때마다 이 컴포넌트를 다시 그려서 미리보기를 갱신한다 (watch는 React 컴파일러와 맞지 않는다)
  const rate = useWatch({ control, name: "achievementRate" });
  const fullComboChecked = useWatch({ control, name: "fullCombo" });
  const maxRate = isMaxRate(rate);
  const fullCombo = maxRate || fullComboChecked; // 100.00이면 풀콤보를 자동으로 켠다 (DESIGN-UI 10장)
  // 입력칸은 소수점 없는 정수(9971)이고 ÷100이 실제 달성률(99.71)이다. 범위 밖이면 null
  const rateNumber = rateFromInput(rate);
  const stage = rateNumber === null ? null : achievementStage(rateNumber, fullCombo);
  // 입력한 달성률로 곡 점수를 바로 계산한다(저장하지 않는 미리보기). 레이팅 상수 난이도가 없거나 달성률이 범위 밖이면 null
  const preview =
    chart.tier === undefined || chart.tier === null || rateNumber === null ? null : previewScore(chart.tier, rateNumber);

  const playedDate = useWatch({ control, name: "playedDate" });
  // 범위를 넘은 값은 칸을 벗어나기 전에 바로 알린다. 나머지 검사는 저장을 누르거나 칸을 벗어날 때 한다
  const rateError = errors.achievementRate?.message ?? (rate !== "" && rateNumber === null ? t("Validation.rateRange") : null);

  // 저장하기 전의 최고 기록. 저장하면 목록이 새 기록까지 포함해 바뀌므로 보내기 직전에 적어 둔다
  const bestBeforeRef = useRef<SaveOutcome["previousBest"]>(undefined);

  const mutation = useMutation({
    mutationFn: (values: RecordFormValues) => {
      const body = toRecordRequest(chart.songDifficultyId, values, record);
      return record ? updateRecord(record.id, body) : createRecord(body);
    },
    onMutate: () => {
      const best = myRecords ? bestRecordOf(myRecords) : undefined;
      seasonBeforeRef.current = seasonOn && userId !== undefined ? cachedSeasonState(queryClient, userId, chart.songDifficultyId, chartTier) : null;
      bestBeforeRef.current = best ? { rate: best.achievementRate, fullCombo: best.fullCombo } : best;
    },
    onSuccess: async (saved) => {
      // 진입 안내(단일 15 / 그 외 25)용 설정 개수. 무효화하면 목록이 다시 받아지므로 그 전에 캐시에서 읽는다(없으면 안내는 기존 문구)
      const skill = userId === undefined || seasonOn ? undefined : queryClient.getQueryData<SkillResponse>(skillKeys.me(userId));
      // 서열표(내 기록, 칩, 평균)와 기록 목록이 바로 바뀌도록 관련 캐시를 무효화한다
      await Promise.all(AFFECTED_QUERY_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      // 레이팅 변화 결과 시트(D119)용 저장 후 레이팅: 위 무효화가 화면에 있는 레이팅 쿼리를 이미 다시 받았으면 그 값을 쓰고,
      // 아니면(쿼리가 비활성이었다면) 한 번 받아 온다. 저장 전 값(skill)이 없거나 받기에 실패하면 시트 없이 기존 결과 카드만 보인다.
      const skillAfter = await loadSkillAfter(queryClient, userId, skill, saved.ratingChange?.totalAfter);
      const seasonAfter = seasonOn && userId !== undefined ? await loadSeasonState(queryClient, userId, chart.songDifficultyId, chartTier) : null;
      // 창이 바로 닫히므로 저장됐다는 확인을 남긴다. 수정이면 달성률이 어떻게 바뀌었는지도 같이 알려 준다
      const savedText = record
        ? record.achievementRate === saved.achievementRate
          ? t("Record.edited")
          : t("Record.editedRateChange", { before: formatRate(record.achievementRate), after: formatRate(saved.achievementRate) })
        : t("Record.registered");
      // 레이팅이 어떻게 바뀌었는지(새로 들어갔으면 NEW)를 같이 보여 준다. 서버가 못 주면 저장 문구만 보인다
      const ratingText = seasonOn ? null : ratingChangeText(saved.ratingChange, t, saved.achievementRate);
      toast(ratingText ? `${savedText} ${ratingText}` : savedText);
      // 결과 카드용 값: 달성률/FC 전후(수정일 때만 이전 값을 안다)와 레이팅 변화. 단계·점수는 카드가 계산한다
      if (!mountedRef.current) {
        return;
      }
      onSaved(saved, {
        before: record ? { rate: record.achievementRate, fullCombo: record.fullCombo } : null,
        previousBest: bestBeforeRef.current,
        after: { rate: saved.achievementRate, fullCombo: saved.fullCombo },
        tier: chart.tier ?? null,
        ratingChange: saved.ratingChange ?? null,
        entry: entryGroupOf(skill, chart.pattern),
        season: seasonAfter ? { before: seasonBeforeRef.current, after: seasonAfter } : null,
        ratingSheet: buildRatingSheet({
          before: skill,
          after: skillAfter,
          change: saved.ratingChange,
          saved: { songDifficultyId: chart.songDifficultyId, songId: chart.songId ?? 0, title: chart.title, part: chart.part, rate: saved.achievementRate },
        }),
      });
    },
    onSettled: () => {
      savingRef.current = false;
    },
    onError: (error) => {
      // 서버가 필드별 오류를 주면 해당 입력칸 아래에 보여 준다
      if (error instanceof ApiError && error.fieldErrors) {
        for (const [field, message] of Object.entries(error.fieldErrors)) {
          if (isFieldName(field)) {
            setError(field, { message });
          }
        }
      }
    },
  });

  const save = (values: RecordFormValues) => {
    if (savingRef.current) {
      return;
    }
    savingRef.current = true;
    mutation.mutate(values);
  };

  // 삭제는 확인 창으로 한 번 묻고(같은 줄의 버튼을 잘못 누르는 일을 줄인다), 확정하면 바로 예약한다: 목록에서 사라지고 5초 안에 `되돌리기`를 누를 수 있다(RecordDeleteProvider).
  // 서버 요청은 5초 뒤에 나가므로 여기서는 오류를 기다리지 않고 창을 닫는다(실패하면 Provider가 오류 토스트로 알린다).
  const deleteThis = () => {
    setConfirmingDelete(false);
    if (record && requestDelete(record)) {
      onDeleted?.();
    }
  };

  const failure = mutation.error;
  // 저장이 실패한 경우만 [다시 시도]를 준다(입력값은 그대로이고 같은 값으로 다시 보낸다). 칸별 검증 오류는 값을 고쳐야 하므로 제외
  const retryable =
    mutation.isError && mutation.variables !== undefined && !(mutation.error instanceof ApiError && mutation.error.fieldErrors);
  const serverMessage =
    failure instanceof ApiError && !failure.fieldErrors
      ? failure.message
      : failure
        ? t("Song.saveFailed")
        : null;

  const note = record || !myRecords ? null : myRecords.length > 0 ? t("Record.newKeepsOld") : t("Record.firstRecord");
  const playedDateField = register("playedDate");

  return (
    // 검사에 걸리면 React Hook Form이 첫 번째로 틀린 칸에 초점을 옮긴다(저장 버튼은 잠그지 않는다)
    <form onSubmit={(event) => void handleSubmit(save)(event)} noValidate className="flex flex-col gap-[11px]">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="achievementRate" className="sr-only">
          {t("Songs.colRate")}
        </label>
        <RateField
          field={register("achievementRate")}
          text={rate}
          rate={rateNumber}
          stage={stage}
          invalid={rateError !== null}
          describedBy={rateError !== null ? "achievementRate-error" : "achievementRate-hint"}
        />
        <p id="achievementRate-hint" className="sr-only">
          {t("Record.rateHint")}
        </p>
        {rateError !== null ? <FieldError id="achievementRate-error" message={rateError} /> : null}
      </div>

      {seasonOn && userId !== undefined && chartTier !== null ? (
        <SeasonRecordPreview userId={userId} chart={chart} rate={rateNumber} fullCombo={fullCombo} record={record} />
      ) : null}
      {!seasonOn && chart.tier !== undefined && chart.tier !== null ? (
        <div aria-live="polite" className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-[13px] text-fg-sub">{t("Record.expected")}</span>
          {preview !== null ? (
            <span {...chartTierAttrs(preview)} className="tier-score font-num text-2xl font-extrabold leading-none">
              {formatScore(preview)}
            </span>
          ) : (
            <span className="text-fg-faint">{EMPTY_MARK}</span>
          )}
          {userId !== undefined ? <RatingPreviewLine userId={userId} chart={chart} score={preview} record={record} /> : null}
        </div>
      ) : null}

      <div>
        {myRecords && onEditRecord ? (
          <RecordList records={myRecords} editingId={record?.id ?? null} rate={rateNumber} onEdit={onEditRecord} />
        ) : null}

        <div className={ROW}>
          {/* 줄 전체를 누를 수 있는 스위치. 체크박스로 만들면 누를 때 초점이 옮겨 가 키보드가 닫힌다 */}
          <button
            type="button"
            role="switch"
            aria-checked={fullCombo}
            aria-label={t("Record.fullComboLabel")}
            aria-describedby={maxRate ? "fullCombo-note" : undefined}
            disabled={maxRate}
            onMouseDown={keepFocus}
            onClick={() => setValue("fullCombo", !fullComboChecked, { shouldDirty: true })}
            className={`${ROW_LINE} w-full text-left`}
          >
            {t("Record.fullComboLabel")}
            <span
              aria-hidden="true"
              className={`relative h-6 w-[42px] shrink-0 rounded-full border motion-switch-track ${
                fullCombo ? "border-chip-on-bg bg-chip-on-bg" : "border-ctl"
              } ${maxRate ? "opacity-60" : ""}`}
            >
              <span
                className={`absolute left-[3px] top-[3px] size-4 rounded-full motion-switch-thumb ${
                  fullCombo ? "translate-x-[18px] bg-chip-on-fg" : "bg-fg-dim"
                }`}
              />
            </span>
          </button>
          {maxRate ? (
            <p id="fullCombo-note" className="-mt-1.5 mb-2.5 text-xs text-fg-dim">
              {t("Record.fullComboNote")}
            </p>
          ) : null}
        </div>

        <div className={ROW}>
          <div className={ROW_LINE}>
            <label htmlFor="playedDate" className="flex min-h-[46px] flex-1 items-center">
              {t("Record.playedDate")}
            </label>
            {/*
              평소에는 `오늘 2026-12-25 ›` 글자를 보이고, 브라우저의 날짜 칸은 투명하게 겹쳐 둔다.
              초점이 가면 진짜 날짜 칸이 나타나서 키보드로 연·월·일을 고치는 모습이 보인다.
            */}
            <span className="relative flex min-h-[46px] min-w-40 items-center justify-end">
              <input
                id="playedDate"
                type="date"
                max={todaySeoul()}
                aria-invalid={errors.playedDate ? true : undefined}
                aria-describedby={errors.playedDate ? "playedDate-error" : undefined}
                {...playedDateField}
                onClick={(event) => {
                  try {
                    event.currentTarget.showPicker?.();
                  } catch {
                    // 달력을 열 수 없는 환경이면 칸에 직접 입력한다
                  }
                }}
                className="peer absolute inset-y-1 right-0 w-40 cursor-pointer rounded-lg bg-card text-right font-num text-base text-fg opacity-0 focus:opacity-100"
              />
              <span aria-hidden="true" className="pointer-events-none text-[13px] text-fg-sub peer-focus:invisible">
                {playedDate === todaySeoul() ? `${t("Record.today")} ` : null}
                <span className="font-num">{playedDate || EMPTY_MARK}</span> ›
              </span>
            </span>
          </div>
          {errors.playedDate ? <FieldError id="playedDate-error" message={errors.playedDate.message} className="mb-2.5" /> : null}
        </div>

        {memoOpen ? (
          <div className="flex flex-col">
            <label htmlFor="memo" className={ROW_LINE}>
              {t("Record.memo")}
            </label>
            <textarea
              id="memo"
              rows={2}
              // 방금 `추가`를 눌러 펼쳤을 때만 바로 적을 수 있게 초점을 준다
              autoFocus={memoAsked}
              aria-label={t("Record.memoOptional")}
              aria-invalid={errors.memo ? true : undefined}
              aria-describedby={errors.memo ? "memo-error" : undefined}
              className="-mt-1 min-h-16 rounded-xl border border-ctl bg-card px-3 py-2.5 text-base text-fg md:text-sm"
              {...register("memo")}
            />
            {errors.memo ? <FieldError id="memo-error" message={errors.memo.message} className="mt-1.5" /> : null}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setMemoAsked(true);
              setMemoOpen(true);
            }}
            className={`${ROW_LINE} w-full text-left`}
          >
            {t("Record.memo")}
            <span className="text-[13px] text-fg-dim">
              {t("Record.memoAdd")} <span aria-hidden="true">›</span>
            </span>
          </button>
        )}
      </div>

      {note ? <p className="break-keep text-xs text-fg-dim">{note}</p> : null}

      {/* 저장 버튼(과 저장 실패 안내)은 창 아래에 붙어 있다. 키보드가 뜨면 창 바닥이 키보드 바로 위라 버튼도 그 위에 온다.
          1px 그림자는 화면 배율이 1.5배 같은 소수일 때 가장자리에 비치는 가는 선을 덮는다 */}
      <div className="sticky bottom-0 z-10 -mx-4 flex flex-col gap-2 bg-card px-4 py-1.5 shadow-[0_0_0_1px_var(--card)] md:-mx-5 md:px-5">
        {serverMessage ? (
          // 빨강 ! 는 장식이고 글자가 오류를 전한다 (토스트의 오류 표시와 같은 규칙, DESIGN-UI 35장)
          <div role="alert" className="flex items-center gap-2 text-sm text-fg">
            <span aria-hidden="true" className="font-extrabold text-danger">
              !
            </span>
            <p className="min-w-0 flex-1">{serverMessage}</p>
            {retryable ? (
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => {
                  const values = mutation.variables;
                  if (values) {
                    save(values);
                  }
                }}
                className="min-h-11 shrink-0 rounded-lg border border-ctl px-3 text-sm font-semibold text-fg"
              >
                {t("Common.retry")}
              </button>
            ) : null}
          </div>
        ) : null}
        <button
          type="submit"
          disabled={mutation.isPending}
          onMouseDown={keepFocus}
          className="h-12 w-full rounded-xl bg-chip-on-bg text-[15px] font-extrabold text-chip-on-fg disabled:opacity-60"
        >
          {mutation.isPending ? t("Song.saving") : record ? t("Record.saveEdit") : t("Record.registerNew")}
        </button>
      </div>

      {record ? (
        <button type="button" onClick={() => setConfirmingDelete(true)} className="-my-1.5 min-h-11 text-sm text-danger">
          {t("Record.deleteThis")}
        </button>
      ) : null}
      <ConfirmDialog
        open={confirmingDelete}
        title={t("Record.deleteTitle")}
        message={t("Record.deleteMessage")}
        confirmLabel={t("Song.delete")}
        onConfirm={deleteThis}
        onCancel={() => setConfirmingDelete(false)}
      />
    </form>
  );
}

/** 칸 아래 오류 한 줄. 빨강 `!`는 장식이고 글자가 오류를 전한다 */
function FieldError({ id, message, className = "" }: { id: string; message?: string; className?: string }) {
  return (
    <p id={id} role="alert" className={`break-keep text-[13px] text-fg ${className}`}>
      <span aria-hidden="true" className="mr-1 font-extrabold text-danger">
        !
      </span>
      <span>{message}</span>
    </p>
  );
}
