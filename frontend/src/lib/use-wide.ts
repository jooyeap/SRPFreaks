import { useSyncExternalStore } from "react";

/** PC 배치로 바꾸는 폭(Tailwind `lg`와 같다). 서열표 분석의 목록+상세 나란히(D125)가 쓴다. */
const WIDE_QUERY = "(min-width: 1024px)";

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia?.(WIDE_QUERY);
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
}

function snapshot(): boolean {
  return window.matchMedia?.(WIDE_QUERY).matches ?? false;
}

/**
 * 화면이 1024px 이상인가. 서버 렌더·첫 그림은 좁은 화면(false)으로 시작하고 브라우저에서 실제 폭을 읽는다
 * (matchMedia가 없는 환경 = 테스트의 jsdom은 늘 false).
 */
export function useWide(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
