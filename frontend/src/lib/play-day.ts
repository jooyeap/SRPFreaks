/**
 * 게임 하루 기준 (오전 5시, Asia/Seoul).
 * 왜 한 곳에 두는가: "오늘"의 기준이 화면마다 다르면 같은 플레이가 다른 날로 묶인다.
 * 게임 서버 점검이 오전 5시라서, 05:00 이전은 전날로 본다.
 *
 * 계산 방법: 한국은 일광절약시간이 없어 항상 UTC+9다.
 * "UTC+9로 옮긴 뒤 5시간을 빼면" 날짜가 05:00에 바뀐다.
 * 합치면 UTC 시각에 +4시간을 더한 날짜(UTC 기준)가 곧 게임 하루다.
 * 브라우저의 시간대 설정과 상관없이 같은 값이 나온다.
 */
const PLAY_DAY_SHIFT_MS = (9 - 5) * 60 * 60 * 1000;

/** `YYYY-MM-DD` 형식의 게임 하루 키. 05:00 이전은 전날이다. */
export function playDayKey(date: Date): string {
  return new Date(date.getTime() + PLAY_DAY_SHIFT_MS).toISOString().slice(0, 10);
}
