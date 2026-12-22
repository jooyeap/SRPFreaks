"use client";

import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback } from "react";
import { useTranslations } from "next-intl";
import { AdminGate } from "@/components/admin/AdminGate";
import { ChartStatsDetailView } from "@/components/admin/ChartStatsDetailView";
import type { BandKey, DeviationBasis } from "@/lib/chart-stats";
import { bandQuery, parseBand } from "@/lib/chart-stats-bands";
import { parseBasis } from "@/lib/chart-stats-detail";
import { parseId } from "@/lib/songs";

/**
 * 비교 기준(basis)은 주소 쿼리에 둔다(D123): 새로고침·뒤로 가기·링크 공유가 같은 화면을 만든다. 곡 목록의 `basis`가 이 주소에 실려 온다.
 * 값은 화이트리스트(all|pattern|part)만 읽고 이상한 값은 all로 본다. all은 주소에 쓰지 않는다. 바꿀 때 기록이 쌓이지 않게 replace를 쓴다.
 * 플레이어 구간(band, D124)도 같다: 화이트리스트(low|mid|high)만 읽고 이상한 값은 무시(전체)하며, 전체는 주소에 쓰지 않고 basis 등 다른 쿼리는 그대로 둔다.
 * useSearchParams는 Suspense 안에서 써야 해서(Next.js 정적 빌드 규칙) 본문을 따로 나눴다.
 */
function ChartStatsDetailContent({ viewerId, chartId }: { viewerId: number; chartId: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const basis = parseBasis(searchParams.get("basis"));
  const onBasisChange = useCallback(
    (next: DeviationBasis) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === "all") {
        params.delete("basis");
      } else {
        params.set("basis", next);
      }
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams],
  );
  const band = parseBand(searchParams.get("band"));
  const onBandChange = useCallback(
    (next: BandKey | null) => {
      const query = bandQuery(searchParams.toString(), next);
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams],
  );
  return <ChartStatsDetailView viewerId={viewerId} chartId={chartId} basis={basis} onBasisChange={onBasisChange} band={band} onBandChange={onBandChange} />;
}

/** 서열표 분석의 곡 하나 상세: /admin/chart-stats/{채보 id} (D77, ADMIN·ROOT). 주소의 값은 검사해서 쓴다(올바른 숫자가 아니면 안내만). */
export default function ChartStatsDetailPage() {
  const t = useTranslations();
  const params = useParams<{ chartId: string }>();
  const chartId = parseId(params.chartId);
  return (
    <AdminGate title={t("ChartStats.title")} minRole="ADMIN">
      {(viewerId) =>
        chartId === null ? (
          <p role="alert" className="text-sm text-fg">
            {t("ChartStats.loadFailed")}
          </p>
        ) : (
          <Suspense fallback={<p className="text-sm text-fg-sub">{t("Common.loading")}</p>}>
            <ChartStatsDetailContent viewerId={viewerId} chartId={chartId} />
          </Suspense>
        )
      }
    </AdminGate>
  );
}
