"use client";

import { useQuery } from "@tanstack/react-query";
import { ErrorRetry } from "@/components/ErrorRetry";
import { PatternRadarView } from "@/components/mypage/PatternRadarCard";
import { TierAverageCard } from "@/components/mypage/TierAverageCard";
import { Skeleton } from "@/components/Skeleton";
import { allGroupsKey, fetchAllTierGroups, fetchDifficultyTables, pickRatingTable, tableKeys } from "@/lib/difficulty-table";
import { patternStats } from "@/lib/pattern-radar";
import { tierAverages } from "@/lib/tier-averages";
import { useSkeletonFade } from "@/lib/use-skeleton-fade";
import { useTranslations } from "next-intl";

/**
 * 서열표 전체 채보로 그리는 카드 둘: 난이도별 내 평균과 속성별 달성률.
 * 둘 다 같은 응답을 쓰므로 한 번만 받고, 불러오는 중·오류도 한 번만 보인다.
 * 곡 상세·레이팅·서열표 화면과 같은 쿼리 키라 캐시를 함께 쓴다(새 API 없음).
 */
export function TableStatsCards({ userId }: { userId: number }) {
  const t = useTranslations("MyPage");
  const tables = useQuery({
    queryKey: tableKeys.list,
    queryFn: ({ signal }) => fetchDifficultyTables(signal),
    select: pickRatingTable,
  });
  const tableId = tables.data?.id ?? null;
  const groups = useQuery({
    queryKey: allGroupsKey(userId, tableId ?? 0),
    queryFn: ({ signal }) => fetchAllTierGroups(tableId ?? 0, signal),
    enabled: tableId !== null,
  });
  const fade = useSkeletonFade(groups.isPending && tableId !== null);

  if (tables.isSuccess && tableId === null) return null; // 서열표가 없으면 이 카드도 없다(아래 목록이 안내한다)
  if (tables.isError || groups.isError) {
    return (
      <ErrorRetry
        onRetry={() => void (tables.isError ? tables.refetch() : groups.refetch())}
        retrying={tables.isFetching || groups.isFetching}
      >
        {t("tableStatsFailed")}
      </ErrorRetry>
    );
  }
  // 불러온 뒤 아래 내용이 덜컥 움직이지 않게 카드 높이에 맞춘다(넓은 화면은 두 카드가 나란하다)
  if (!groups.data) return <Skeleton label={t("tableStatsLoading")} className="h-[24.5rem] lg:h-[13rem]" />;
  return (
    <div className={`grid grid-cols-1 gap-3 lg:grid-cols-2 ${fade}`}>
      <TierAverageCard items={tierAverages(groups.data)} />
      <PatternRadarView stats={patternStats(groups.data)} />
    </div>
  );
}
