import { z } from "zod";
import { apiFetch } from "@/lib/api";
import type { Translator } from "@/i18n/translator";
import type { ChartRowResponse, PageResponse, SetlistItemResponse, SetlistRecommendationResponse } from "@/lib/api-types";

/** 세트리스트 쿼리 키. 앞부분 "setlist"는 records.ts의 AFFECTED_QUERY_KEYS와 같다: 기록을 저장/수정/삭제하면 무효화되어 완료 표시가 바로 바뀐다. */
export const setlistKeys = {
  all: ["setlist"] as const,
  list: (userId: number) => ["setlist", "list", userId] as const,
  // 검색 결과에는 내 기록이 섞여 있으므로 사용자 id를 넣는다
  search: (userId: number, q: string, page: number) => ["setlist", "search", userId, q, page] as const,
  // 추천은 내 기록·세트리스트에 따라 달라진다. "setlist"로 시작해서 기록 저장·담기·빼기 때 함께 무효화된다
  recommend: (userId: number, ssPage: number, sPage: number) => ["setlist", "recommend", userId, ssPage, sPage] as const,
};

/** 서버(SetlistItem.MAX_ITEMS)와 같은 한도다. 서버도 다시 검사한다. */
export const SETLIST_LIMIT = 30;
/** 세트리스트 탭에서 한 번에 보이는 줄 수. 30곡까지 담을 수 있어 10개씩 나눈다. */
export const SETLIST_PAGE_SIZE = 10;

/** 세트리스트 전체(최대 30줄)를 한 번에 받는다. 담김 표시도 같은 응답으로 정하므로 화면 어디서든 요청은 하나다(같은 쿼리 키). */
export function fetchSetlist(signal?: AbortSignal): Promise<PageResponse<SetlistItemResponse>> {
  return apiFetch<PageResponse<SetlistItemResponse>>("/setlist", { query: { page: 0, size: SETLIST_LIMIT }, signal });
}

/** 세트리스트에 담을 채보를 찾는 검색 한 번에 받는 줄 수. */
export const SETLIST_SEARCH_PAGE_SIZE = 10;

/**
 * 곡명·아티스트로 채보를 찾는다. 곡 목록 화면과 같은 API(GET /songs/charts)를 폴더 조건 없이 검색어만 줘서 쓴다.
 * 그래서 새 백엔드 API가 필요 없고, 검색 규칙(한글·일본어·로마자, 오타 보정 전 단계)이 곡 목록과 같다.
 */
export function searchCharts(q: string, page: number, signal?: AbortSignal): Promise<PageResponse<ChartRowResponse>> {
  return apiFetch<PageResponse<ChartRowResponse>>("/songs/charts", { query: { q, page, size: SETLIST_SEARCH_PAGE_SIZE }, signal });
}

/**
 * 검색 결과(채보 줄)를 곡마다 한 묶음으로 모은다. 곡 순서는 서버가 준 순서(처음 나온 자리) 그대로다.
 * 한 쪽(10채보) 안에서만 모으므로 쪽이 바뀌는 곳의 곡은 두 쪽에 나뉠 수 있다.
 */
export function groupBySong(rows: readonly ChartRowResponse[]): { songId: number; title: string; charts: ChartRowResponse[] }[] {
  const songs = new Map<number, { songId: number; title: string; charts: ChartRowResponse[] }>();
  for (const row of rows) {
    const song = songs.get(row.songId);
    if (song) song.charts.push(row);
    else songs.set(row.songId, { songId: row.songId, title: row.title, charts: [row] });
  }
  return [...songs.values()];
}

/** 추천 한 쪽에서 묶음(SS 도전 / S 채우기)마다 받는 줄 수. 서버 기본값과 같다. */
export const RECOMMEND_PAGE_SIZE = 5;

/** 내 평균 난이도 기준 추천(SS 도전 / S 채우기). 이미 담은 채보는 서버가 빼고 준다. */
export function fetchRecommendations(ssPage: number, sPage: number, signal?: AbortSignal): Promise<SetlistRecommendationResponse> {
  return apiFetch<SetlistRecommendationResponse>("/setlist/recommendations", { query: { ssPage, sPage, size: RECOMMEND_PAGE_SIZE }, signal });
}

export function addToSetlist(songDifficultyId: number): Promise<SetlistItemResponse> {
  return apiFetch<SetlistItemResponse>("/setlist", { method: "POST", body: { songDifficultyId } });
}

export function removeFromSetlist(setlistItemId: number): Promise<void> {
  return apiFetch<void>(`/setlist/${setlistItemId}`, { method: "DELETE" });
}

export function clearDoneSetlist(): Promise<{ removed: number }> {
  return apiFetch<{ removed: number }>("/setlist/done", { method: "DELETE" });
}

/** 완료한 줄 수. 화면 위쪽의 `완료 n / 전체 m`에 쓴다. */
export function doneCount(items: readonly SetlistItemResponse[]): number {
  return items.filter((item) => item.done).length;
}

/**
 * 추천 묶음에 실제로 나올 수 있는 기준 난이도 범위. `5.4~5.7`
 * 서버는 `평균 + 하한 ~ 평균 + 상한`(경계 포함)으로 고르고, 평균은 소수 둘째 자리인데 기준 난이도는 0.1 단위다.
 * 그래서 하한은 올림, 상한은 내림한다(평균 5.67, −0.6~−0.1이면 5.07~5.57 → 5.1~5.5).
 * 0.1 단위가 하나도 안 들어가는 좁은 범위면 계산한 값을 둘째 자리까지 그대로 적는다.
 */
export function formatGoalRange(base: number, min: number, max: number): string {
  // 소수 오차를 피하려고 100배한 정수로 계산한다
  const lo = Math.round((base + min) * 100);
  const hi = Math.round((base + max) * 100);
  const loTenth = Math.ceil(lo / 10);
  const hiTenth = Math.floor(hi / 10);
  if (loTenth > hiTenth) return `${(lo / 100).toFixed(2)}~${(hi / 100).toFixed(2)}`;
  return loTenth === hiTenth ? (loTenth / 10).toFixed(1) : `${(loTenth / 10).toFixed(1)}~${(hiTenth / 10).toFixed(1)}`;
}

// ---- 추천 범위 직접 설정 (D37) ---------------------------------------------------------------------

/** 서버(SetlistRecommendRangeService)·DB CHECK와 같은 한계다. 서버도 다시 검사한다. */
export const RANGE_LIMIT = 3;

/** 입력 글자를 숫자로 바꾼다. 소수 둘째 자리까지, 앞에 부호(-, 유니코드 마이너스, +) 허용. 형식이 틀리면 null. */
export function parseOffset(text: string): number | null {
  const normalized = text.trim().replace("\u2212", "-");
  if (!/^[+-]?\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Number(normalized);
}

function makeOffsetField(t: Translator) {
  return z
  .string()
  .refine((v) => parseOffset(v) !== null, t("Validation.offsetNumber"))
  .refine((v) => {
    const n = parseOffset(v);
    return n === null || Math.abs(n) <= RANGE_LIMIT;
  }, t("Validation.offsetRange", { limit: RANGE_LIMIT }));
}

/** 폼 값은 글자 그대로 들고 있다가 저장할 때 숫자로 바꾼다(입력 중인 "-" 같은 중간 상태를 그대로 보이기 위해). */
export function makeRecommendRangeSchema(t: Translator) {
  const offsetField = makeOffsetField(t);
  return z
  .object({ ssMin: offsetField, ssMax: offsetField, sMin: offsetField, sMax: offsetField })
  .superRefine((values, ctx) => {
    for (const [min, max] of [["ssMin", "ssMax"], ["sMin", "sMax"]] as const) {
      const lo = parseOffset(values[min]);
      const hi = parseOffset(values[max]);
      if (lo !== null && hi !== null && lo > hi) ctx.addIssue({ code: "custom", path: [min], message: t("Validation.rangeOrder") });
    }
  });
}
export type RecommendRangeValues = z.infer<ReturnType<typeof makeRecommendRangeSchema>>;

export interface RecommendRangeBody {
  ssMin: number;
  ssMax: number;
  sMin: number;
  sMax: number;
}

/** 서버에 보내는 값. 형식은 makeRecommendRangeSchema가 이미 확인했다. */
export function toRangeBody(values: RecommendRangeValues): RecommendRangeBody {
  return { ssMin: Number(parseOffset(values.ssMin)), ssMax: Number(parseOffset(values.ssMax)), sMin: Number(parseOffset(values.sMin)), sMax: Number(parseOffset(values.sMax)) };
}

export function saveRecommendRange(body: RecommendRangeBody): Promise<RecommendRangeBody> {
  return apiFetch<RecommendRangeBody>("/setlist/recommend-range", { method: "PUT", body });
}

/** 기본값으로 되돌린다(내 설정을 지운다). */
export function resetRecommendRange(): Promise<void> {
  return apiFetch<void>("/setlist/recommend-range", { method: "DELETE" });
}
