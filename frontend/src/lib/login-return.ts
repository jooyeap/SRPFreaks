/**
 * 로그인한 뒤 보던 화면으로 돌아가기 위한 주소 규칙(D19 개정, 2026-12-24).
 *
 * 로그인 링크가 `/login?next=<보던 경로와 쿼리>`로 보내고, 로그인 화면이 끝난 뒤 그 값을 읽어 돌아간다.
 * 주소는 누구나 고칠 수 있으므로, 만들 때도 읽을 때도 `safeReturnPath` 하나로만 판단한다.
 * 조각(#)은 싣지 않는다.
 * 가져오기(D40)가 조각에 플레이를 담아 넘기기 때문이다.
 */
export const LOGIN_PATH = "/login";
export const RETURN_PARAM = "next";
export const DEFAULT_RETURN_PATH = "/";

/** 이보다 긴 주소는 우리 화면이 만들지 않는다 */
const MAX_LENGTH = 2000;
/** 상대 경로를 해석하기 위한 자리표시 주소. 실제로 열지 않는다 */
const PLACEHOLDER_ORIGIN = "https://site.invalid";

function hasForbiddenChar(text: string): boolean {
  return Array.from(text).some((char) => {
    const code = char.charCodeAt(0);
    return char === "\\" || code < 0x20 || code === 0x7f;
  });
}

/** `base` 자신이거나 그 아래 경로인가 */
function isUnder(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

/**
 * 로그인 뒤 돌아가도 되는 주소인지 정하는 **유일한 곳**이다.
 * 우리 사이트 화면의 경로(와 쿼리)면 정리한 값을, 아니면 `/`를 돌려준다.
 * 로그인 화면 자신과 화면이 아닌 `/api`로는 돌아가지 않는다.
 */
export function safeReturnPath(raw: string | null | undefined): string {
  if (!raw || raw.length > MAX_LENGTH || !raw.startsWith("/") || raw.startsWith("//") || hasForbiddenChar(raw)) {
    return DEFAULT_RETURN_PATH;
  }
  try {
    const url = new URL(raw, PLACEHOLDER_ORIGIN);
    const decoded = decodeURIComponent(url.pathname);
    // `.`·`..`을 정리한 뒤의 모양이 처음과 다를 수 있어서, 정리한 결과로 한 번 더 확인한다
    if (url.origin !== PLACEHOLDER_ORIGIN || decoded.startsWith("//") || hasForbiddenChar(decoded)) {
      return DEFAULT_RETURN_PATH;
    }
    const lower = decoded.toLowerCase();
    if (isUnder(lower, LOGIN_PATH) || isUnder(lower, "/api")) {
      return DEFAULT_RETURN_PATH;
    }
    return url.pathname + url.search;
  } catch {
    return DEFAULT_RETURN_PATH; // 해석할 수 없는 주소
  }
}

/** 주소의 쿼리(`?next=...`)에서 돌아갈 경로를 읽는다. 없으면 `/` */
export function returnPathFromSearch(search: string): string {
  return safeReturnPath(new URLSearchParams(search).get(RETURN_PARAM));
}

/**
 * 지금 화면에서 누를 로그인 링크의 주소.
 * 돌아갈 곳이 홈이면 쿼리 없이 `/login`이다.
 * 로그인 화면에서 헤더의 로그인을 다시 눌러도 원래 돌아갈 곳을 잃지 않게 `next`를 이어받는다.
 */
export function loginHref(pathname: string | null, search: string): string {
  const target =
    pathname === LOGIN_PATH ? returnPathFromSearch(search) : safeReturnPath(pathname && (search ? `${pathname}?${search}` : pathname));
  return target === DEFAULT_RETURN_PATH ? LOGIN_PATH : `${LOGIN_PATH}?${RETURN_PARAM}=${encodeURIComponent(target)}`;
}
