"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useTranslations } from "next-intl";
import { AdminGate } from "@/components/admin/AdminGate";
import { NextSeasonView } from "@/components/admin/NextSeasonView";
import { groupFromParam, NEXT_SEASON_GROUPS } from "@/lib/next-season";

/**
 * 고른 그룹은 주소 쿼리(`?group=`)에 둔다. 곡 상세를 보고 뒤로 와도 같은 그룹이 보이게 하려는 것이다.
 * 그룹을 바꿀 때마다 기록이 쌓이지 않게 replace를 쓴다.
 * useSearchParams는 Suspense 안에서 써야 해서 본문을 따로 나눴다.
 */
function NextSeasonContent({ viewerId }: { viewerId: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const group = groupFromParam(useSearchParams().get("group"));
  return (
    <NextSeasonView
      viewerId={viewerId}
      group={group}
      onGroupChange={(next) => {
        const param = NEXT_SEASON_GROUPS.find((g) => g.key === next)?.param;
        router.replace(`${pathname}?group=${param}`, { scroll: false });
      }}
    />
  );
}

/** 다음 시즌 레이팅 미리보기 (D131, ADMIN·ROOT). 본인 기록만 계산하는 읽기 전용 화면이다. */
export default function NextSeasonPage() {
  const t = useTranslations();
  return (
    <AdminGate title={t("NextSeason.title")} minRole="ADMIN">
      {(viewerId) => (
        <Suspense fallback={<p className="text-sm text-fg-sub">{t("Common.loading")}</p>}>
          <NextSeasonContent viewerId={viewerId} />
        </Suspense>
      )}
    </AdminGate>
  );
}
