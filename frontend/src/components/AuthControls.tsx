"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useAuth } from "@/components/AuthProvider";
import { LoginLink } from "@/components/LoginLink";

/** 헤더 오른쪽: 로그인 여부에 따라 로그인 링크 / 닉네임(또는 이메일)과 로그아웃 버튼. */
export function AuthControls() {
  const t = useTranslations("Nav");
  const { status, user, logout } = useAuth();

  if (status === "loading") {
    return null; // 복구 중에 "로그인" 버튼이 잠깐 보였다 사라지는 깜빡임을 막는다
  }
  if (status === "anonymous" || !user) {
    return (
      <LoginLink className="rounded-lg border border-ctl px-3 py-1 text-sm text-fg-sub hover:text-fg">
        {t("login")}
      </LoginLink>
    );
  }
  return (
    <div className="flex items-center gap-2">
      {/* 이름(닉네임 또는 이메일)은 설정 화면 링크다. 좁은 화면(모바일)에서는 이름 대신 "설정"만 보여 헤더가 한 줄에 들어가게 한다.
          1024~1279px은 메뉴와 검색칸까지 한 줄에 있어 이름을 6rem에서 줄인다(전체 이름은 설정 화면에 있다) */}
      <Link href="/settings" className="max-w-[10rem] truncate text-sm text-fg-sub hover:text-fg lg:max-w-[6rem] xl:max-w-[10rem]">
        <span className="sm:hidden">{t("settings")}</span>
        <span className="hidden sm:inline">{user.nickname ?? user.email}</span>
      </Link>
      {/* shrink-0: 줄어들면 글자가 칸 밖으로 나가 옆의 검색칸과 겹친다. 자리가 모자라면 검색칸과 이름이 줄어든다 */}
      <button
        type="button"
        onClick={() => void logout()}
        className="shrink-0 rounded-lg border border-ctl px-3 py-1 text-sm text-fg-sub hover:text-fg"
      >
        {t("logout")}
      </button>
    </div>
  );
}
