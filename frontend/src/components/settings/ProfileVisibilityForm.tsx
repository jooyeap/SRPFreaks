"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useToast } from "@/components/Toast";
import { useAuth } from "@/components/AuthProvider";
import { ApiError } from "@/lib/api";
import { HIT_NOTE, HIT_SWITCH } from "@/lib/hit-area";
import { playerKeys } from "@/lib/players";
import type { UserResponse } from "@/lib/api-types";
import { updateMyVisibility } from "@/lib/users";
import { useTranslations } from "next-intl";

/**
 * 유저 목록 공개 설정 (D26). 기본은 비공개이고 본인이 켠다. 켜는 즉시 저장되고(저장 버튼 없음), 끄면 목록에서 바로 사라진다.
 * 닉네임이 없으면 켤 수 없다(서버도 400으로 막는다). 이미 켜져 있는 경우의 끄기는 막지 않는다.
 *
 * 공개 범위 안내 전문은 길어서 `공개 범위 보기`로 접어 둔다.
 * 켜기 전에도 읽을 수 있어야 하므로 공개 여부와 상관없이 펼칠 수 있고,
 * 접혀 있어도 스위치의 설명(aria-describedby)으로는 전문이 그대로 읽힌다.
 */
export function ProfileVisibilityForm({ user }: { user: UserResponse }) {
  const t = useTranslations();
  const { updateUser } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: (next: boolean) => updateMyVisibility(next),
    onSuccess: (updated) => {
      updateUser(updated);
      toast(t("Settings.visibilitySaved"));
      // 공개 여부가 바뀌면 유저 목록 결과도 달라지므로, 받아 둔 목록 캐시를 버린다
      void queryClient.invalidateQueries({ queryKey: playerKeys.all });
    },
  });

  const checked = user.profilePublic;
  const blocked = !checked && user.nickname === null; // 닉네임이 없어서 켤 수 없는 상태
  const failure = mutation.error;
  const message =
    failure instanceof ApiError ? failure.message : failure ? t("Common.saveFailed") : null;

  return (
    <div className="flex min-h-[50px] flex-col justify-center gap-2 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="visibility-label" className="break-keep text-[15px] text-fg">
            {t("Settings.visibilityLabel")}
          </h2>
          <p className="mt-0.5 break-keep text-xs leading-[18px] text-fg-sub">{t("Settings.visibilitySummary")}</p>
          <button
            type="button"
            aria-expanded={open}
            aria-controls="visibility-details"
            onClick={() => setOpen(!open)}
            className={`text-xs leading-[18px] text-fg underline underline-offset-[3px] ${HIT_NOTE}`}
          >
            {t("Settings.visibilityDetails")}
          </button>
        </div>
        {/* 색만으로 상태를 전하지 않도록 오른쪽에 글자(공개 / 비공개)를 함께 둔다 */}
        <span className="flex shrink-0 items-center gap-2">
          <span aria-hidden="true" className="text-xs text-fg-sub">
            {checked ? t("Settings.visibilityOn") : t("Settings.visibilityOff")}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-labelledby="visibility-label"
            aria-describedby={message ? "visibility-help visibility-error" : "visibility-help"}
            disabled={mutation.isPending || blocked}
            onClick={() => mutation.mutate(!checked)}
            className={`${HIT_SWITCH} h-6 w-11 shrink-0 rounded-lg border border-ctl motion-switch-track disabled:opacity-50 ${
              checked ? "bg-chip-on-bg" : "bg-table-head"
            }`}
          >
            <span
              aria-hidden="true"
              className={`absolute top-0.5 left-0.5 h-4.5 w-4.5 rounded-full motion-switch-thumb ${
                checked ? "translate-x-5 bg-chip-on-fg" : "bg-fg-dim"
              }`}
            />
          </button>
        </span>
      </div>
      <div id="visibility-details" hidden={!open} className="space-y-2">
        <p id="visibility-help" className="break-keep text-xs leading-relaxed text-fg-sub">
          {t("Settings.visibilityHelp")} {t("Settings.visibilityRival")}
        </p>
        {/* 라이벌(D56)로 공개 범위가 넓어졌다는 안내. 지금 공개 중인 사람에게만 보인다 */}
        {checked ? (
          <p className="break-keep rounded-lg border border-check-line bg-check-bg px-3 py-2 text-xs leading-relaxed text-check-fg">
            {t("Settings.visibilityChanged")}
          </p>
        ) : null}
      </div>
      {blocked ? <p className="text-xs text-fg-sub">{t("Settings.needNickname")}</p> : null}
      {/* 오류가 났을 때만 자리를 차지한다. role="alert"는 나타나는 순간 화면 읽기가 읽는다 */}
      {message ? (
        <p id="visibility-error" role="alert" className="text-xs text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}
