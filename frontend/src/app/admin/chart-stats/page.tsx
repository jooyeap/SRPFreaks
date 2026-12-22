"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback } from "react";
import { useTranslations } from "next-intl";
import { AdminGate } from "@/components/admin/AdminGate";
import { ChartStatsView } from "@/components/admin/ChartStatsView";

/**
 * 곡 목록의 조건(검색·필터·정렬·방향·비교 기준)은 주소 쿼리에 둔다(D122): 새로고침·뒤로 가기·링크 공유가 같은 화면을 만든다.
 * 조건을 바꿀 때마다 기록(history)이 쌓이지 않게 replace를 쓰고 스크롤은 그대로 둔다. 값을 읽고 거르는 일은 lib/chart-stats-list.ts가 한다.
 * useSearchParams는 Suspense 안에서 써야 해서(Next.js 정적 빌드 규칙) 본문을 따로 나눴다.
 */
function ChartStatsContent({ viewerId }: { viewerId: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const onQueryChange = useCallback(
    (query: string) => {
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname],
  );
  return <ChartStatsView viewerId={viewerId} query={searchParams.toString()} onQueryChange={onQueryChange} />;
}

/** 서열표 분석 화면 (D77, ADMIN·ROOT). 읽기 전용 숫자 도구다. */
export default function ChartStatsPage() {
  const t = useTranslations();
  return (
    <AdminGate title={t("ChartStats.title")} minRole="ADMIN">
      {(viewerId) => (
        <Suspense fallback={<p className="text-sm text-fg-sub">{t("Common.loading")}</p>}>
          <ChartStatsContent viewerId={viewerId} />
        </Suspense>
      )}
    </AdminGate>
  );
}
