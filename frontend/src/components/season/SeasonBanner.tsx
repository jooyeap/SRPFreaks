"use client";

import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/components/AuthProvider";
import { canUseTestFeatures } from "@/lib/admin";
import { SEASON_PENDING_ATTR } from "@/lib/season-init";
import { leaveSeasonMode, useSeasonMode } from "@/lib/season-mode";

/**
 * 헤더 바로 아래의 안내 띠(D133). 다음 시즌 모드일 때만 있고, `지금 시즌으로`가 모드에서 나가는 유일한 버튼이다.
 * 미리보기 화면은 들어가면 모드가 켜지는 곳이라, 거기서 나갈 때는 홈으로 보낸다.
 */
export function SeasonBanner() {
  const t = useTranslations("Season");
  const { status, user } = useAuth();
  const on = useSeasonMode();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (status === "loading") return;
    document.documentElement.removeAttribute(SEASON_PENDING_ATTR);
    // 로그인이 풀렸거나 테스터가 아니면 남은 표시도 지운다. 나중에 다시 자격이 생겨도 저절로 켜지지 않는다
    if (!canUseTestFeatures(user)) leaveSeasonMode();
  }, [status, user]);

  if (!on) {
    return null;
  }
  return (
    <section aria-label={t("bannerAria")} className="border-b border-line bg-table-head">
      <div className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-3 px-4 py-1.5">
        <p className="min-w-0 break-keep text-[13px] text-fg-sub">
          <b className="text-fg">{t("banner")}</b> {t("bannerTag")}
        </p>
        <button
          type="button"
          onClick={() => {
            leaveSeasonMode();
            if (pathname === "/next-season") router.push("/");
          }}
          className="motion-press relative min-h-9 shrink-0 whitespace-nowrap rounded-[10px] border border-ctl px-3 text-[13px] text-fg after:absolute after:-inset-y-1 after:inset-x-0 after:content-[''] hover:bg-card"
        >
          {t("leave")}
        </button>
      </div>
    </section>
  );
}
