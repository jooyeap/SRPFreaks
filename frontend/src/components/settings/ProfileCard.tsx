"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { NicknameForm } from "@/components/settings/NicknameForm";
import { canSeeAdminMenu } from "@/lib/admin";
import type { UserResponse } from "@/lib/api-types";

/**
 * 이메일 · Google · 역할처럼 가운뎃점으로 잇는 조각.
 * 점을 조각 왼쪽에 그리고 바깥 상자가 왼쪽 12px을 가린다.
 * 그래서 자리가 모자라 다음 줄로 내려간 조각 앞에는 점이 남지 않는다.
 */
const META_ITEM = "relative max-w-full pl-3 before:absolute before:left-1 before:content-['·']";

/**
 * 설정 맨 위의 프로필 카드: 닉네임, 이메일 · Google, `닉네임 수정`.
 * 닉네임이 없으면 헤더와 같은 규칙으로 이메일이 이름 자리에 오고, 아랫줄에는 다시 쓰지 않는다.
 * 역할은 관리 권한이 있는 사람(ADMIN·ROOT)에게만 보인다.
 */
export function ProfileCard({ user }: { user: UserResponse }) {
  const t = useTranslations();
  const [editing, setEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);

  // 폼이 사라지면 초점이 갈 곳을 잃으므로, 폼을 연 버튼으로 돌려보낸다
  function close() {
    setEditing(false);
    editButton.current?.focus();
  }

  return (
    <section
      aria-label={t("SettingsPage.account")}
      className="rounded-2xl border border-line bg-card px-4 py-3.5"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-table-head text-fg-sub"
        >
          <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c0-5 3.5-7 8-7s8 2 8 7" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          {user.nickname ? (
            <p className="text-lg font-bold leading-6 text-fg [overflow-wrap:anywhere]">{user.nickname}</p>
          ) : (
            <p title={user.email} className="truncate text-[15px] font-bold leading-6 text-fg">
              {user.email}
            </p>
          )}
          <div className="mt-0.5 overflow-hidden text-xs leading-[18px] text-fg-sub">
            <div className="-ml-3 flex flex-wrap">
              {user.nickname ? (
                <span title={user.email} className={`${META_ITEM} truncate`}>
                  {user.email}
                </span>
              ) : null}
              <span className={META_ITEM}>Google</span>
              {canSeeAdminMenu(user.role) ? (
                <span className={`${META_ITEM} whitespace-nowrap`}>
                  <span>{t("SettingsPage.role")}</span> <span>{user.role}</span>
                </span>
              ) : null}
            </div>
          </div>
        </div>
        {/* 일본어는 글자가 길어 번역 문구의 줄바꿈으로 두 줄이 된다(이메일 자리를 남기려고) */}
        <button
          ref={editButton}
          type="button"
          aria-expanded={editing}
          onClick={() => (editing ? close() : setEditing(true))}
          className="min-h-11 shrink-0 whitespace-pre-line rounded-[10px] border border-ctl px-3 text-center text-[13px] font-bold leading-4 text-fg hover:bg-table-head [&:lang(ja)]:text-xs [&:lang(ja)]:leading-4"
        >
          {t("SettingsPage.nicknameEdit")}
        </button>
      </div>
      {editing ? (
        <div role="group" aria-label={t("SettingsPage.nicknameAria")} className="mt-3.5 border-t border-row-line pt-3.5">
          <NicknameForm initialNickname={user.nickname} onSaved={close} onCancel={close} />
        </div>
      ) : null}
    </section>
  );
}
