"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useToast } from "@/components/Toast";
import { useAuth } from "@/components/AuthProvider";
import { ApiError } from "@/lib/api";
import { NICKNAME_MAX_LENGTH, NICKNAME_MIN_LENGTH, makeNicknameSchema } from "@/lib/nickname";
import { updateMyNickname } from "@/lib/users";
import { useTranslations } from "next-intl";
import type { Translator } from "@/i18n/translator";

// 입력은 문자열 그대로, 결과는 정규화된 값(빈 값이면 null)이다. 그래서 입력/출력 타입이 다르다.
const makeFormSchema = (t: Translator) => z.object({ nickname: makeNicknameSchema(t) });
type FormSchema = ReturnType<typeof makeFormSchema>;
type FormInput = z.input<FormSchema>;
type FormOutput = z.output<FormSchema>;

/** 닉네임 설정 폼. 서버와 같은 규칙으로 먼저 검사하고(lib/nickname.ts), 저장하면 헤더의 이름도 바로 바뀐다.
 *
 * 설정 화면에서는 `닉네임 수정`을 눌렀을 때만 펼쳐진다.
 * 그때는 onCancel이 있어 입력칸에 바로 초점을 두고 `취소`를 보이며,
 * 저장이 끝나면 onSaved로 알려 접게 한다.
 */
export function NicknameForm({
  initialNickname,
  onSaved,
  onCancel,
}: {
  initialNickname: string | null;
  onSaved?: () => void;
  onCancel?: () => void;
}) {
  const t = useTranslations();
  const { updateUser } = useAuth();
  const {
    register,
    handleSubmit,
    reset,
    setFocus,
    formState: { errors },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(makeFormSchema(t)),
    defaultValues: { nickname: initialNickname ?? "" },
    mode: "onTouched",
  });

  const toast = useToast();
  const mutation = useMutation({
    mutationFn: (values: FormOutput) => updateMyNickname(values.nickname),
    onSuccess: (user) => {
      updateUser(user);
      toast(t("Settings.nicknameSaved"));
      reset({ nickname: user.nickname ?? "" }); // 서버가 정규화한 값으로 입력칸도 맞춘다
      onSaved?.();
    },
  });

  const expandable = onCancel !== undefined;
  useEffect(() => {
    if (expandable) setFocus("nickname");
  }, [expandable, setFocus]);

  const failure = mutation.error;
  const serverMessage =
    failure instanceof ApiError ? failure.message : failure ? t("Common.saveFailed") : null;
  const nicknameError = errors.nickname?.message;

  return (
    <form
      onSubmit={handleSubmit((values) => {
        mutation.reset();
        mutation.mutate(values);
      })}
      noValidate
      className="flex flex-col gap-3"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="nickname" className="text-sm font-semibold text-fg">
          {t("Settings.nicknameLabel")}
        </label>
        <input
          id="nickname"
          type="text"
          autoComplete="off"
          aria-invalid={nicknameError ? true : undefined}
          aria-describedby="nickname-help nickname-error"
          className="min-h-11 w-full rounded-xl border border-ctl bg-page px-3 py-2 text-base text-fg"
          {...register("nickname")}
        />
        <p id="nickname-help" className="break-keep text-xs text-fg-dim">
          {t("Settings.nicknameHelp", { min: NICKNAME_MIN_LENGTH, max: NICKNAME_MAX_LENGTH })}
        </p>
        <p id="nickname-error" role="alert" className="min-h-4 text-xs text-danger">
          {nicknameError ?? serverMessage}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={mutation.isPending}
          className="h-11 rounded-xl bg-chip-on-bg px-6 text-sm font-extrabold text-chip-on-fg disabled:opacity-60"
        >
          {t("Common.save")}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="h-11 rounded-xl border border-ctl px-5 text-sm font-bold text-fg-sub hover:text-fg"
          >
            {t("Common.cancel")}
          </button>
        ) : null}
        {mutation.isSuccess ? (
          <p role="status" className="text-sm text-fg-sub">
            {t("Settings.savedInline")}
          </p>
        ) : null}
      </div>
    </form>
  );
}
