/**
 * 새 기능의 "오늘/하루" 기준: 오전 5시(Asia/Seoul)부터 다음 날 오전 5시 전까지가 하루다.
 * 왜 5시인가: 게임 서버 점검 시각이라, 새벽까지 이어진 플레이를 한 날로 묶으려는 것이다.
 *
 * 계산은 이 파일 한 곳에서만 한다(다른 곳에서 날짜를 직접 자르지 않는다).
 * 기존 기능(레이팅 스냅샷·대시보드)의 날짜 기준은 바꾸지 않는다. 그쪽은 서울 자정 기준이다.
 */
export const PLAY_DAY_START_HOUR = 5;

/** 서울은 UTC+9이고 일본·한국 모두 서머타임이 없어서, 고정 오프셋으로 계산해도 된다. */
const SEOUL_OFFSET_HOURS = 9;

/**
 * 이 시각이 속한 플레이 하루의 날짜 `YYYY-MM-DD`.
 * 서울 시각에서 5시간을 빼면 "오전 5시 이전 = 전날"이 되므로, 그 시각의 달력 날짜를 그대로 읽는다.
 * 시간대 변환 라이브러리 없이 UTC 기준으로 (9 - 5)시간만 더해 날짜를 읽는다.
 */
export function playDayKey(date: Date): string {
  const shifted = new Date(date.getTime() + (SEOUL_OFFSET_HOURS - PLAY_DAY_START_HOUR) * 3_600_000);
  return shifted.toISOString().slice(0, 10);
}
