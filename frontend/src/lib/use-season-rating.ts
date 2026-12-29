import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { ApiError } from "@/lib/api";
import { fetchNextSeasonRating, nextSeasonKeys } from "@/lib/next-season";
import { leaveSeasonMode } from "@/lib/season-mode";

/**
 * 모드에서 쓰는 다음 시즌 레이팅(내 것). 미리보기 화면과 쿼리 키가 같아 캐시를 함께 쓴다.
 * 서버가 403이면 그 사이 테스터가 해제된 것이라 모드를 끈다(화면이 지금 시즌으로 돌아간다).
 */
export function useSeasonRating(userId: number, enabled: boolean) {
  const query = useQuery({
    queryKey: nextSeasonKeys.preview(userId),
    queryFn: ({ signal }) => fetchNextSeasonRating(signal),
    enabled,
  });
  const forbidden = enabled && query.error instanceof ApiError && query.error.status === 403;
  useEffect(() => {
    if (forbidden) leaveSeasonMode();
  }, [forbidden]);
  return query;
}
