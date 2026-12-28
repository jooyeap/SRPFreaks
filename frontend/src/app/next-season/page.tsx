"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useTranslations } from "next-intl";
import { AdminGate } from "@/components/admin/AdminGate";
import { NextSeasonView } from "@/components/admin/NextSeasonView";
import { canSeeAdminMenu, canUseTestFeatures } from "@/lib/admin";
import { tabFromParam } from "@/lib/next-season";

/**
 * 고른 탭은 주소 쿼리(`?group=`)에 둔다. 곡 상세를 보고 뒤로 와도 같은 탭이 보이게 하려는 것이다.
 * 탭을 바꿀 때마다 기록이 쌓이지 않게 replace를 쓴다.
 * useSearchParams는 Suspense 안에서 써야 해서 본문을 따로 나눴다.
 */
function NextSeasonContent({ viewerId, isAdmin }: { viewerId: number; isAdmin: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const tab = tabFromParam(useSearchParams().get("group"));
  return (
    <NextSeasonView
      viewerId={viewerId}
      isAdmin={isAdmin}
      tab={tab}
      onTabChange={(next) => router.replace(`${pathname}?group=${next}`, { scroll: false })}
    />
  );
}

/** 다음 시즌 레이팅 미리보기 (D131, 테스터와 ADMIN 이상, D132). 본인 기록만 계산하는 읽기 전용 화면이다. */
export default function NextSeasonPage() {
  const t = useTranslations();
  return (
    <AdminGate title={t("NextSeason.title")} allow={canUseTestFeatures} loginLead={t("NextSeason.loginLead")}>
      {(viewerId, role) => (
        <Suspense fallback={<p className="text-sm text-fg-sub">{t("Common.loading")}</p>}>
          <NextSeasonContent viewerId={viewerId} isAdmin={canSeeAdminMenu(role)} />
        </Suspense>
      )}
    </AdminGate>
  );
}
