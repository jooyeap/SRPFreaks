"use client";

import { HIT_SWITCH } from "@/lib/hit-area";
import { setShowJackets, useJacketsEnabled, useShowJacketsSetting } from "@/lib/jackets";
import { useTranslations } from "next-intl";

/**
 * 개인 설정 `재킷 표시`(D54, 기본 켜짐). 이 기기 브라우저에만 저장한다(서버에 보내지 않는다).
 * 운영 설정 `ui.show_song_images`가 꺼져 있으면 재킷이 아무에게도 보이지 않으므로 이 칸도 그리지 않는다.
 */
export function JacketDisplayForm() {
  const t = useTranslations("Settings");
  const enabled = useJacketsEnabled();
  const checked = useShowJacketsSetting();
  if (!enabled) return null;
  return (
    <div className="flex min-h-[50px] flex-col justify-center py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="jacket-label" className="break-keep text-[15px] text-fg">
            {t("jacketLabel")}
          </h2>
          <p id="jacket-help" className="mt-0.5 break-keep text-xs leading-[18px] text-fg-sub">
            {t("jacketHelp")}
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-2">
          <span aria-hidden="true" className="text-xs text-fg-sub">
            {checked ? t("jacketOn") : t("jacketOff")}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-labelledby="jacket-label"
            aria-describedby="jacket-help"
            onClick={() => setShowJackets(!checked)}
            className={`${HIT_SWITCH} h-6 w-11 shrink-0 rounded-lg border border-ctl motion-switch-track ${checked ? "bg-chip-on-bg" : "bg-table-head"}`}
          >
            <span
              aria-hidden="true"
              className={`absolute top-0.5 h-4.5 w-4.5 left-0.5 rounded-full motion-switch-thumb ${checked ? "translate-x-5 bg-chip-on-fg" : "bg-fg-dim"}`}
            />
          </button>
        </span>
      </div>
    </div>
  );
}
