"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { LOGIN_PATH, loginHref } from "@/lib/login-return";

interface LoginLinkProps {
  className?: string;
  onClick?: () => void;
  children: ReactNode;
}

function LoginLinkWithReturn(props: LoginLinkProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  return <Link href={loginHref(pathname, searchParams?.toString() ?? "")} {...props} />;
}

/**
 * 로그인 화면으로 가는 링크. 로그인한 뒤 지금 화면(경로와 쿼리)으로 돌아온다.
 * 새 로그인 링크는 `<Link href="/login">` 대신 이것을 쓴다.
 *
 * Suspense로 감싼 이유: useSearchParams는 정적 빌드에서 쿼리를 알 수 없어 경계가 필요하다(Next.js 규칙).
 * 그동안은 돌아갈 곳이 없는 `/login` 링크를 보여 줘서 자리가 비지 않는다.
 */
export function LoginLink(props: LoginLinkProps) {
  return (
    <Suspense fallback={<Link href={LOGIN_PATH} {...props} />}>
      <LoginLinkWithReturn {...props} />
    </Suspense>
  );
}
