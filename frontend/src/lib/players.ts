import { apiFetch } from "@/lib/api";
import type { MyPlayerRankResponse, PageResponse, PlayerDetailResponse, PlayerSummaryResponse } from "@/lib/api-types";

/**
 * 유저 목록·상세 쿼리 키 (D26). 앞부분 "players"로 한꺼번에 무효화할 수 있다(내 공개 설정을 바꾸면 목록이 달라진다).
 * 보는 사람(viewerId)을 키에 넣는 이유: 계정이 바뀌어도 이전 계정이 받은 캐시가 보이지 않게 하려는 것이다(다른 화면과 같은 규칙).
 */
export const playerKeys = {
  all: ["players"] as const,
  list: (viewerId: number, page: number, size: number) => ["players", "list", viewerId, page, size] as const,
  /** 내 순위(본인 전용). 공개 설정을 바꾸면 `all`과 함께 무효화된다 */
  myRank: (viewerId: number) => ["players", "my-rank", viewerId] as const,
  detail: (viewerId: number, playerId: number) => ["players", "detail", viewerId, playerId] as const,
};

export const PLAYERS_PAGE_SIZE = 20;

export function fetchPlayers(page: number, size: number, signal?: AbortSignal): Promise<PageResponse<PlayerSummaryResponse>> {
  return apiFetch<PageResponse<PlayerSummaryResponse>>("/players", { query: { page, size }, signal });
}

/** 공개 목록에서의 내 줄. 로그인이 필요하고 서버가 토큰의 본인 기준으로 찾는다. 비공개면 player가 null이다. */
export function fetchMyPlayerRank(signal?: AbortSignal): Promise<MyPlayerRankResponse> {
  return apiFetch<MyPlayerRankResponse>("/players/me", { signal });
}

/** 순위(1부터)가 있는 쪽 번호(0부터). 고른 페이지 크기에 맞춰 계산한다. */
export function pageOfRank(rank: number, size: number): number {
  return Math.floor((rank - 1) / size);
}

/** 공개한 유저의 상세. 비공개·차단·없는 유저는 서버가 모두 404로 답한다. */
export function fetchPlayer(playerId: number, signal?: AbortSignal): Promise<PlayerDetailResponse> {
  return apiFetch<PlayerDetailResponse>(`/players/${playerId}`, { signal });
}

/**
 * 관리자(ADMIN·ROOT)가 그 유저의 한 채보 기록을 모두 지운다 (D29). 권한은 서버가 검사하고, 화면은 버튼을 보일지만 정한다.
 * 성공하면 204(본문 없음)다.
 */
export function deletePlayerChartRecords(playerId: number, songDifficultyId: number): Promise<void> {
  return apiFetch<void>(`/admin/players/${playerId}/charts/${songDifficultyId}/records`, { method: "DELETE" });
}
