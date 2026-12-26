"use client";

import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/Toast";
import { ApiError } from "@/lib/api";
import type { UserResponse } from "@/lib/api-types";
import { HIT_SWITCH } from "@/lib/hit-area";
import { updateMyRivalNotify } from "@/lib/users";
import { useTranslations } from "next-intl";

/**
 * `라이벌 알림`(D56). 누르는 즉시 저장된다(공개 설정과 같은 스위치). 끄면 나에게 오는 역전 알림만 멈춘다.
 * 상태는 스위치 옆 글자(받음 / 받지 않음)로도 보인다.
 */
export function RivalNotifyForm({ user }: { user: UserResponse }) {
  const t = useTranslations("Settings");
  const tc = useTranslations("Common");
  const { updateUser } = useAuth();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: (next: boolean) => updateMyRivalNotify(next),
    onSuccess: (updated) => {
      updateUser(updated);
      toast(t("rivalNotifySaved"));
    },
  });
  const checked = user.rivalNotify;
  const failure = mutation.error;
  const message = failure instanceof ApiError ? failure.message : failure ? tc("saveFailed") : null;

  return (
    <div className="flex min-h-[50px] flex-col justify-center gap-2 py-2">
      <div className="flex items-center justify-between gap-3">
        <h2 id="rival-notify-label" className="min-w-0 break-keep text-[15px] text-fg">
          {t("rivalNotifyLabel")}
        </h2>
        <span className="flex shrink-0 items-center gap-2">
          <span aria-hidden="true" className="text-xs text-fg-sub">
            {checked ? t("rivalNotifyOn") : t("rivalNotifyOff")}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-labelledby="rival-notify-label"
            aria-describedby="rival-notify-help"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate(!checked)}
            className={`${HIT_SWITCH} h-6 w-11 shrink-0 rounded-lg border border-ctl motion-switch-track disabled:opacity-50 ${
              checked ? "bg-chip-on-bg" : "bg-table-head"
            }`}
          >
            <span
              aria-hidden="true"
              className={`absolute top-0.5 h-4.5 w-4.5 left-0.5 rounded-full motion-switch-thumb ${checked ? "translate-x-5 bg-chip-on-fg" : "bg-fg-dim"}`}
            />
          </button>
        </span>
      </div>
      {/* 줄을 낮추려고 설명은 화면에서 뺐다. 화면 읽기 프로그램에는 스위치 설명으로 그대로 읽힌다 */}
      <p id="rival-notify-help" className="sr-only">
        {t("rivalNotifyHelp")}
      </p>
      {/* 오류가 났을 때만 자리를 차지한다. role="alert"는 나타나는 순간 화면 읽기가 읽는다 */}
      {message ? (
        <p role="alert" className="text-xs text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}
