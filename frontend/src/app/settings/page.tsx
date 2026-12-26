"use client";

import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { LoginLink } from "@/components/LoginLink";
import { LocaleSegments, ThemeSegments } from "@/components/DisplaySegments";
import { ProfileCard } from "@/components/settings/ProfileCard";
import { ProfileVisibilityForm } from "@/components/settings/ProfileVisibilityForm";
import { RivalNotifyForm } from "@/components/settings/RivalNotifyForm";
import { TierNotifyForm } from "@/components/settings/TierNotifyForm";
import { JacketDisplayForm } from "@/components/settings/JacketDisplayForm";
import { useTranslations } from "next-intl";

/**
 * 설정 화면: 프로필 카드, 공개·알림 스위치, 테마·언어, 재킷, 로그아웃과 탈퇴 링크.
 * 내 정보이므로 로그인이 필요하다.
 * 가져오기와 관리로 가는 길은 메뉴(헤더·더보기)와 홈·마이페이지에 있어 여기에는 두지 않는다.
 */
export default function SettingsPage() {
  const t = useTranslations();
  const { status, user, logout } = useAuth();

  if (status === "loading") {
    return <p className="text-sm text-fg-sub">{t("Common.loading")}</p>;
  }
  if (status === "anonymous" || !user) {
    return (
      <section className="flex min-h-[40svh] flex-col items-start justify-center gap-3">
        <h1 className="text-xl font-semibold text-fg">{t("Nav.settings")}</h1>
        <p className="text-sm text-fg-sub">{t("SettingsPage.lead")}</p>
        <LoginLink className="min-h-11 rounded-lg border border-ctl px-4 py-1.5 text-sm text-fg hover:bg-table-head">
          {t("Nav.login")}
        </LoginLink>
      </section>
    );
  }
  return (
    // 모바일은 폭 448px(max-w-md) 한 열, 데스크톱(md 이상)은 시안대로 760px까지 넓힌다
    <section className="mx-auto flex w-full max-w-md flex-col gap-3 md:max-w-[760px]">
      <h1 className="text-xl font-semibold text-fg">{t("Nav.settings")}</h1>
      <ProfileCard user={user} />
      <p className="-mt-1 break-keep px-1 text-xs leading-relaxed text-fg-dim">{t("SettingsPage.noPassword")}</p>
      {/* 서버에 저장되는 스위치는 카드 하나에 선으로 나눠 모은다 */}
      <div data-testid="settings-switches" className="divide-y divide-row-line rounded-2xl border border-line bg-card px-4">
        <ProfileVisibilityForm user={user} />
        <RivalNotifyForm user={user} />
        <TierNotifyForm user={user} />
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <ThemeSegments variant="card" />
        <LocaleSegments variant="card" />
      </div>
      {/* 운영 설정이 꺼져 있으면 재킷 칸이 그려지지 않으므로, 빈 테두리가 남지 않게 카드째 숨긴다 */}
      <div data-testid="settings-jacket" className="rounded-2xl border border-line bg-card px-4 empty:hidden">
        <JacketDisplayForm />
      </div>
      {/* 로그아웃하려다 탈퇴를 누르지 않게 둘 사이를 띄운다.
          탈퇴하면 되돌릴 수 없다는 안내와 확인은 다음 화면(/settings/withdraw)에 있다. */}
      <div className="flex justify-center gap-6">
        <button type="button" onClick={() => void logout()} className="min-h-11 px-3 text-sm text-fg-sub hover:text-fg">
          {t("Nav.logout")}
        </button>
        <Link
          href="/settings/withdraw"
          className="inline-flex min-h-11 items-center px-3 text-sm text-danger hover:underline"
        >
          {t("Pages.withdrawTitle")}
        </Link>
      </div>
    </section>
  );
}
