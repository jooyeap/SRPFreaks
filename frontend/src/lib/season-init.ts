/**
 * 다음 시즌 모드(D133)의 저장 이름과 첫 그림 전 스크립트. 서버 컴포넌트(layout.tsx)도 읽으므로 React Hook이 있는
 * season-mode.ts와 파일을 나눴다.
 */
export const SEASON_MODE_KEY = "srp.seasonMode";
/** 새로고침 직후 로그인 확인이 끝날 때까지 <html>에 붙는 표시. globals.css가 `.season-wait`를 감춘다. */
export const SEASON_PENDING_ATTR = "data-season-pending";

/**
 * 첫 그림 전에 도는 짧은 스크립트(<head> 인라인). 로그인 없이도 그려지는 설명서 점수표가
 * 새로고침 때 지금 시즌 값으로 먼저 보였다 바뀌는 깜박임을 막는다. 모드를 켜지 않은 탭에서는 아무것도 하지 않는다.
 */
export const seasonInitScript = `(function(){try{if(sessionStorage.getItem(${JSON.stringify(SEASON_MODE_KEY)})){document.documentElement.setAttribute(${JSON.stringify(SEASON_PENDING_ATTR)},"");}}catch(e){}})();`;
