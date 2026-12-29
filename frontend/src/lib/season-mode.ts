"use client";

import { useSyncExternalStore } from "react";
import { useOptionalUser } from "@/components/AuthProvider";
import { canUseTestFeatures } from "@/lib/admin";
import { SEASON_MODE_KEY } from "@/lib/season-init";

/**
 * 다음 시즌 모드(D133): 이 탭에서 레이팅 화면을 다음 시즌(50곡) 기준으로 본다.
 * 켜졌는지는 **useSeasonMode 한 곳**에서만 판단한다. 화면은 저장소나 테스터 여부를 직접 보지 않는다.
 *
 * 저장: sessionStorage에 켠 사람의 유저 번호만 둔다. 새 탭은 지금 시즌이고, 다른 계정으로 바꾸면 값이 맞지 않아 꺼진다.
 * 저장소를 못 쓰는 환경에서는 메모리 값(memory)으로 그 화면이 떠 있는 동안만 유지한다.
 */

let memory: string | null = null;
const listeners = new Set<() => void>();

function read(): string | null {
  if (memory !== null) return memory;
  try {
    return sessionStorage.getItem(SEASON_MODE_KEY);
  } catch {
    return null;
  }
}

function write(value: string | null): void {
  memory = null;
  try {
    if (value === null) sessionStorage.removeItem(SEASON_MODE_KEY);
    else sessionStorage.setItem(SEASON_MODE_KEY, value);
  } catch {
    memory = value; // 저장하지 못하면 메모리로만 기억한다
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function enterSeasonMode(userId: number): void {
  write(String(userId));
}

/** `지금 시즌으로`, 로그아웃, 자격이 없어졌을 때 부른다. */
export function leaveSeasonMode(): void {
  if (read() !== null) write(null);
}

/**
 * 다음 시즌 모드가 켜져 있는가. 로그인한 테스터(또는 ADMIN 이상)가 이 탭에서 켰을 때만 true다.
 * 서버 그림과 첫 하이드레이션은 항상 false라 경고가 없다(그때는 로그인 상태도 아직 모른다).
 * AuthProvider 밖에서도 던지지 않는다. 서열표 줄처럼 Provider 없이 그리는 작은 부품도 쓴다.
 */
export function useSeasonMode(): boolean {
  const user = useOptionalUser();
  const owner = useSyncExternalStore(subscribe, read, () => null);
  return user !== null && owner === String(user.id) && canUseTestFeatures(user);
}

/** 지금 시즌 값만 있고 다음 시즌 기준이 없는 화면. 모드에서는 화면째 `준비 중` 안내로 바꾼다(SeasonGate). */
const PENDING_PATHS: readonly RegExp[] = [/^\/players(\/|$)/, /^\/admin\/chart-stats(\/|$)/, /^\/admin\/dashboard(\/|$)/];

export function isSeasonPendingPath(pathname: string): boolean {
  return PENDING_PATHS.some((path) => path.test(pathname));
}
