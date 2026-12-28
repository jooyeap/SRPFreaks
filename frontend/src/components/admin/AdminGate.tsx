"use client";

import type { ReactNode } from "react";
import { useAuth } from "@/components/AuthProvider";
import { LoginLink } from "@/components/LoginLink";
import { hasRoleAtLeast } from "@/lib/admin";
import type { Role, UserResponse } from "@/lib/api-types";
import { useTranslations } from "next-intl";

/**
 * 관리 화면 공통 문지기: 불러오는 중 / 로그인 안 함 / 역할 부족을 걸러 내고, 통과하면 보는 사람의 id와 역할을 넘긴다.
 * minRole은 이 화면을 볼 수 있는 최소 역할(기본 ROOT). 역할만으로 정할 수 없는 화면(시험 기능, D132)은 allow로 조건을 넘긴다. 이 검사는 화면을 숨기는 용도일 뿐이고,
 * 실제 권한은 서버가 API마다 다시 검사한다(권한이 모자라면 403).
 */
export function AdminGate({
  title,
  minRole = "ROOT",
  allow = (user) => hasRoleAtLeast(user.role, minRole),
  loginLead,
  children,
}: {
  title: string;
  minRole?: Role;
  /** 이 화면을 볼 수 있는 사람인지. 넘기면 minRole 대신 쓴다. */
  allow?: (user: UserResponse) => boolean;
  /** 로그인 안내 문장. 없으면 관리 화면용 문장이다. */
  loginLead?: string;
  children: (viewerId: number, role: Role) => ReactNode;
}) {
  const t = useTranslations();
  const { status, user } = useAuth();

  if (status === "loading") {
    return <p className="text-sm text-fg-sub">{t("Common.loading")}</p>;
  }
  if (status === "anonymous" || !user) {
    return (
      <section className="flex min-h-[40svh] flex-col items-start justify-center gap-3">
        <h1 className="text-xl font-semibold text-fg">{title}</h1>
        <p className="text-sm text-fg-sub">{loginLead ?? t("Admin.loginLead")}</p>
        <LoginLink className="min-h-11 rounded-lg border border-ctl px-4 py-1.5 text-sm text-fg hover:bg-table-head">
          {t("Nav.login")}
        </LoginLink>
      </section>
    );
  }
  if (!allow(user)) {
    return (
      <section className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold text-fg">{title}</h1>
        <p role="alert" className="text-sm text-fg">
          {t("Admin.noPermission")}
        </p>
      </section>
    );
  }
  return <>{children(user.id, user.role)}</>;
}
