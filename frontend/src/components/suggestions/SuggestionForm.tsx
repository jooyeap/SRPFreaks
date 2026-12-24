"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import {
  CATEGORY_LABELS,
  describeChartRequest,
  SUGGESTION_CATEGORIES,
  SUGGESTION_CONTENT_MAX,
  SUGGESTION_TITLE_MAX,
  makeSuggestionSchema,
  type SuggestionValues,
} from "@/lib/suggestions";
import { useTranslations } from "next-intl";

// 구분선 색(border-line)은 카드 위에서 거의 안 보여서, 입력칸은 컨트롤 윤곽 색(border-ctl, 대비 3:1 이상)을 쓴다.
// 높이는 손가락으로 누르기 쉬운 44px 이상이다.
// 마우스 데스크톱에서는 globals.css의 공통 규칙이 36px로 줄인다.
const FIELD = "min-h-11 rounded-xl border border-ctl bg-card px-3 py-2 text-fg";

/**
 * 건의 보내기 폼. 종류·제목·내용(글자만)을 받는다. 서버가 거절한 문구(하루 제한 등)는 error로 넘겨 받아 보여 준다.
 * 보내기에 성공하면 입력을 비운다. 실패하면 입력한 내용을 그대로 둔다.
 */
export function SuggestionForm({
  initial,
  pending,
  error,
  onSubmit,
}: {
  initial: SuggestionValues;
  pending: boolean;
  error: string | null;
  onSubmit: (values: SuggestionValues) => Promise<unknown>;
}) {
  const t = useTranslations();
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SuggestionValues>({ resolver: zodResolver(makeSuggestionSchema(t)), defaultValues: initial });
  const category = useWatch({ control, name: "category" });
  const requestedPart = useWatch({ control, name: "requestedPart" });
  const requestedDifficulty = useWatch({ control, name: "requestedDifficulty" });

  return (
    <form
      aria-label={t("Suggestions.sendAria")}
      noValidate
      onSubmit={handleSubmit(async (values) => {
        try {
          await onSubmit(values);
          reset({ category: values.category, title: "", content: "", requestedPart: null, requestedDifficulty: null });
        } catch {
          // 실패 문구는 부모가 error로 넘겨 준다. 입력한 내용은 지우지 않는다.
        }
      })}
      className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4"
    >
      <label className="flex flex-col gap-1 text-sm text-fg-sub">
        {t("Suggestions.fieldCategory")}
        <select className={FIELD} {...register("category")}>
          {SUGGESTION_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {t(CATEGORY_LABELS[category])}
            </option>
          ))}
        </select>
      </label>
      {category === "SONG_REQUEST" && requestedPart && requestedDifficulty ? (
        // 가져오기 결과에서 넘어온 요청 채보. 고르는 칸이 아니라 알려 주기만 한다(관리자가 이 채보로 등록 창을 연다).
        <p className="text-sm text-fg-sub">
          {t("Suggestions.requestedChart")}{" "}
          <span className="font-bold text-fg">{describeChartRequest(requestedPart, requestedDifficulty)}</span>
        </p>
      ) : null}
      <label className="flex flex-col gap-1 text-sm text-fg-sub">
        {t("Common.fieldTitle")}
        <input type="text" maxLength={SUGGESTION_TITLE_MAX + 50} className={FIELD} {...register("title")} />
      </label>
      {errors.title ? (
        <p role="alert" className="text-sm text-fg">
          {errors.title.message}
        </p>
      ) : null}
      <label className="flex flex-col gap-1 text-sm text-fg-sub">
        {t("Common.fieldContent")}
        <textarea rows={6} maxLength={SUGGESTION_CONTENT_MAX + 200} className={FIELD} {...register("content")} />
      </label>
      {errors.content ? (
        <p role="alert" className="text-sm text-fg">
          {errors.content.message}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-fg">
          {error}
        </p>
      ) : null}
      {/* 이 화면의 주 버튼이라 기록 등록 버튼과 같은 모양이다.
          모바일은 카드 폭을 채우고, md 이상은 지나치게 길어지지 않게 240px로 둔다. */}
      <button
        type="submit"
        disabled={pending}
        className="mt-1 h-11 w-full rounded-xl bg-chip-on-bg text-sm font-extrabold text-chip-on-fg disabled:opacity-60 md:w-60"
      >
        {pending ? t("Suggestions.sending") : t("Suggestions.sendAria")}
      </button>
    </form>
  );
}
