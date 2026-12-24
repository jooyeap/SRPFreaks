import type { TodayReason } from "@/lib/today-song";

/**
 * 오늘의 노래가 이 기기에 남기는 값 두 가지 (localStorage). 토큰·개인정보는 넣지 않는다.
 *  1) 고정한 곡 {playDay, chartId, reason, widened}: 곡이 하루 중 바뀌지 않게 한다.
 *  2) 접힘 여부 한 글자. 접기가 없어져 지금은 읽지도 쓰지도 않는다(D126 개정, 2026-12-24).
 * 키에 userId를 넣는 이유: 같은 기기에서 계정을 바꿔도 서로의 값이 섞이지 않게 하려는 것이다.
 * (로그아웃 때 지우는 기존 방식이 이 기기 설정에는 없다. 속성 칩·재킷 설정도 그대로 남기고, 서버 캐시만 지운다.)
 * 저장소를 못 쓰는 환경(사생활 보호 창 등)에서는 조용히 넘어가고 그날은 매번 같은 시드로 같은 곡이 나온다.
 */
export const todaySongPinKey = (userId: number) => `srp.todaySong.${userId}`;
export const todaySongCollapsedKey = (userId: number) => `srp.todaySongCollapsed.${userId}`;

export interface TodayPin {
  playDay: string;
  chartId: number;
  reason: TodayReason;
  widened: boolean;
}

/** 저장된 글자(믿을 수 없는 값)를 검사해서 오늘 것일 때만 돌려준다. 모양이 틀리거나 어제 것이면 null. */
export function readTodayPin(userId: number, dayKey: string): TodayPin | null {
  try {
    const raw = localStorage.getItem(todaySongPinKey(userId));
    if (raw === null) {
      return null;
    }
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) {
      return null;
    }
    const { playDay, chartId, reason, widened } = value as Record<string, unknown>;
    if (
      playDay !== dayKey ||
      typeof chartId !== "number" ||
      !Number.isSafeInteger(chartId) ||
      (reason !== "UNPLAYED" && reason !== "LOWEST") ||
      typeof widened !== "boolean"
    ) {
      return null;
    }
    return { playDay, chartId, reason, widened };
  } catch {
    return null;
  }
}

export function writeTodayPin(userId: number, pin: TodayPin): void {
  try {
    localStorage.setItem(todaySongPinKey(userId), JSON.stringify(pin));
  } catch {
    // 저장할 수 없어도 화면은 그대로 보인다
  }
}

/** 접힘 여부. 기본은 펼침이다(저장된 값이 "1"일 때만 접힘). */
export function readTodayCollapsed(userId: number): boolean {
  try {
    return localStorage.getItem(todaySongCollapsedKey(userId)) === "1";
  } catch {
    return false;
  }
}

export function writeTodayCollapsed(userId: number, collapsed: boolean): void {
  try {
    localStorage.setItem(todaySongCollapsedKey(userId), collapsed ? "1" : "0");
  } catch {
    // 저장할 수 없어도 이번 화면에서는 접힌다
  }
}
