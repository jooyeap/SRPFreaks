import { apiFetch } from "@/lib/api";
import { nextSeasonKeys } from "@/lib/next-season";

/** 다음 시즌 변경을 지금 서열표에 적용하고 되돌리기(D135, ROOT 전용). 서버가 권한과 내용을 다시 검사한다. */
export interface NextSeasonApplyStatus {
  all: number;
  tier: number;
  pattern: number;
  recommend: number;
  ratingEnabled: number;
  /** 화면이 본 변경 내용의 지문. 적용할 때 그대로 보내고, 그사이 내용이 달라졌으면 서버가 409로 거절한다 */
  version: string;
  /** 되돌릴 수 있는 마지막 적용. 없거나 이미 되돌렸으면 null */
  lastApply: { id: number; chartCount: number; appliedAt: string } | null;
}

/** 다음 시즌 키 아래라 변경을 입력·취소하면 개수도 새로 받는다. */
export const nextSeasonApplyKey = (viewerId: number) => [...nextSeasonKeys.preview(viewerId), "apply-status"] as const;

export function fetchNextSeasonApplyStatus(signal?: AbortSignal): Promise<NextSeasonApplyStatus> {
  return apiFetch("/admin/next-season-applies/status", { signal });
}

export function applyNextSeason(version: string): Promise<{ chartCount: number }> {
  return apiFetch("/admin/next-season-applies", { method: "POST", body: { version } });
}

export function revertNextSeason(applyId: number): Promise<{ restored: number; skipped: number }> {
  return apiFetch(`/admin/next-season-applies/${applyId}/revert`, { method: "POST" });
}
