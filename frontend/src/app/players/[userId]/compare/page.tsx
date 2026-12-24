"use client";

import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useAuth } from "@/components/AuthProvider";
import { LoginLink } from "@/components/LoginLink";
import { RivalCompareView } from "@/components/rivals/RivalCompareView";
import { DEFAULT_COMPARE_VIEW, parseChart, parseCompareView, type CompareView, type DashChart } from "@/lib/rival-dashboard";
import { parseId } from "@/lib/songs";
import { useTranslations } from "next-intl";

/**
 * 라이벌 비교: /players/{유저 id}/compare (D56). 공개 유저의 곡별 기록을 보므로 로그인이 필요하다(서버도 401).
 * 아래쪽에서 고른 칸은 주소(`?view=rating|charts`)에 남아 곡을 보고 돌아와도 그대로다(기본 `달성률 격차`는 쓰지 않는다).
 * 알림은 `?view=charts`로 들어와 곡별 승패부터 연다.
 * 대시보드(D67)의 차트는 주소(`?chart=dot`)에 남아 새로고침·뒤로가기에서도 그대로다.
 * 옛 주소의 `?tab=`(우세·열세·접전)은 화면에서 빠져 읽지 않는다(2026-12-24).
 * useSearchParams는 Suspense 안에서 쓴다(Next.js 정적 빌드 규칙).
 */
function CompareContent() {
  const t = useTranslations();
  const params = useParams<{ userId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { status, user } = useAuth();

  if (status === "loading") {
    return <p className="text-sm text-fg-sub">{t("Common.loading")}</p>;
  }
  if (status === "anonymous" || !user) {
    return (
      <section className="flex min-h-[40svh] flex-col items-start justify-center gap-3">
        <h1 className="text-xl font-semibold text-fg">{t("Rival.compareTitle")}</h1>
        <p className="text-sm text-fg-sub">{t("Rival.loginLead")}</p>
        <LoginLink className="min-h-11 rounded-lg border border-ctl px-4 py-1.5 text-sm text-fg hover:bg-table-head">
          {t("Nav.login")}
        </LoginLink>
      </section>
    );
  }
  const targetId = parseId(params.userId);
  if (targetId === null || targetId === user.id) {
    return <p role="alert" className="text-sm text-fg">{t("Players.notFound")}</p>;
  }
  /** 주소의 값 하나만 바꾼다(다른 값은 그대로, null이면 지운다). 기록이 쌓이지 않게 replace로 바꾸고 스크롤은 그대로 둔다. */
  function replaceQuery(key: string, value: string | null) {
    const query = new URLSearchParams(searchParams.toString());
    if (value === null) query.delete(key);
    else query.set(key, value);
    const text = query.toString();
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false });
  }
  const updateChart = (value: DashChart) => replaceQuery("chart", value);
  const updateView = (value: CompareView) => replaceQuery("view", value === DEFAULT_COMPARE_VIEW ? null : value);

  return (
    <RivalCompareView viewerId={user.id} targetId={targetId}
                      view={parseCompareView(searchParams.get("view"))} onViewChange={updateView}
                      chart={parseChart(searchParams.get("chart"))} onChartChange={updateChart} />
  );
}

export default function ComparePage() {
  return (
    <Suspense fallback={null}>
      <CompareContent />
    </Suspense>
  );
}
