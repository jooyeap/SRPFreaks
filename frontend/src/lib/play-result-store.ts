import { useMemo, useSyncExternalStore } from "react";
import { PLAY_LOG_MAX, type PlaySettlement, type PlayStartSnapshot } from "@/lib/play-result";

/**
 * 플레이 결산(D126)의 기기 보관. 서버로는 아무것도 보내지 않는다.
 *
 * 저장 위생:
 *  - 키에 사용자 번호를 넣는다. 같은 브라우저에서 다른 계정으로 로그인해도 서로의 값을 읽지 않는다.
 *  - 로그아웃·탈퇴(AuthProvider.logout)에서 `srp.playResult.` 로 시작하는 키를 모두 지운다.
 *  - 토큰·이메일은 저장하지 않는다. 시작 스냅샷에는 곡명도 없다(곡명은 끝난 결산 기록에만 있다).
 *
 * 읽기: 저장소의 글자(문자열) 그대로를 useSyncExternalStore의 스냅샷으로 쓴다.
 * 글자는 같으면 같은 값이라 불필요한 다시 그리기가 없고, 다른 탭에서 바꾸면 `storage` 이벤트로 이 탭도 따라온다
 * (그래서 새로고침하거나 다른 탭을 열어도 진행 중인 플레이가 이어진다).
 */
export const PLAY_RESULT_KEY_PREFIX = "srp.playResult.";

const startKey = (userId: number) => `${PLAY_RESULT_KEY_PREFIX}start.${userId}`;
const logKey = (userId: number) => `${PLAY_RESULT_KEY_PREFIX}log.${userId}`;

const listeners = new Set<() => void>();
let storageListening = false;

function emit(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!storageListening && typeof window !== "undefined") {
    // 다른 탭의 변경(storage 이벤트는 같은 탭에서는 오지 않는다)
    window.addEventListener("storage", emit);
    storageListening = true;
  }
  return () => {
    listeners.delete(listener);
  };
}

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // 저장소를 못 쓰는 환경(사생활 보호 모드 등)이면 없는 것으로 본다
  }
}

/** 저장에 성공했는지 알려 준다. 실패(용량·차단)하면 false라서 부르는 쪽이 안내할 수 있다. */
function writeRaw(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    emit();
    return true;
  } catch {
    return false;
  }
}

function removeRaw(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // 지울 수 없으면 그대로 둔다
  }
  emit();
}

// ---- 읽을 때 모양 확인 -------------------------------------------------------------------
// 저장소는 사용자가 직접 고칠 수 있고 옛 버전의 값일 수도 있으므로, 모양이 맞지 않으면 없는 것으로 본다(화면이 깨지지 않게).

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTier(value: unknown): boolean {
  return isRecord(value) && typeof value.key === "string" && typeof value.displayName === "string" && typeof value.minScore === "number";
}

export function parseStart(raw: string | null, userId: number): PlayStartSnapshot | null {
  if (raw === null) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (!isRecord(v) || v.version !== 1 || v.userId !== userId) return null;
    if (typeof v.startedAt !== "number" || typeof v.totalScore !== "number" || !isTier(v.tier)) return null;
    if (!isRecord(v.charts) || !isRecord(v.scores)) return null;
    return v as unknown as PlayStartSnapshot;
  } catch {
    return null;
  }
}

function isSettlement(v: unknown): v is PlaySettlement {
  return (
    isRecord(v) &&
    v.version === 1 &&
    typeof v.startedAt === "number" &&
    typeof v.endedAt === "number" &&
    typeof v.startTotal === "number" &&
    typeof v.endTotal === "number" &&
    typeof v.delta === "number" &&
    isTier(v.startTier) &&
    isTier(v.endTier) &&
    Array.isArray(v.rows)
  );
}

export function parseLog(raw: string | null): PlaySettlement[] {
  if (raw === null) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter(isSettlement) : [];
  } catch {
    return [];
  }
}

// ---- 시작 스냅샷 -------------------------------------------------------------------------

export function readStart(userId: number): PlayStartSnapshot | null {
  return parseStart(readRaw(startKey(userId)), userId);
}

export function writeStart(snapshot: PlayStartSnapshot): boolean {
  return writeRaw(startKey(snapshot.userId), JSON.stringify(snapshot));
}

export function clearStart(userId: number): void {
  removeRaw(startKey(userId));
}

// ---- 결산 기록 ---------------------------------------------------------------------------

export function readLog(userId: number): PlaySettlement[] {
  return parseLog(readRaw(logKey(userId)));
}

/**
 * 결산 한 건을 맨 앞에 더한다. 최근 PLAY_LOG_MAX건만 남기고 오래된 것부터 지운다.
 * 같은 시작 시각의 결산이 이미 있으면 바꾼다(같은 결산이 두 번 저장되지 않게).
 */
export function appendLog(userId: number, settlement: PlaySettlement): boolean {
  const rest = readLog(userId).filter((item) => item.startedAt !== settlement.startedAt);
  const next = [settlement, ...rest].sort((a, b) => b.startedAt - a.startedAt).slice(0, PLAY_LOG_MAX);
  return writeRaw(logKey(userId), JSON.stringify(next));
}

/** 로그아웃·탈퇴 때 이 기능의 키를 모두 지운다(사용자 번호와 상관없이). */
export function clearPlayResultData(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key !== null && key.startsWith(PLAY_RESULT_KEY_PREFIX)) {
        keys.push(key);
      }
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    // 저장소를 못 쓰면 지울 것도 없다
  }
  emit();
}

// ---- 화면에서 쓰는 Hook ------------------------------------------------------------------

/** 진행 중인 플레이(없으면 null). 서버 그림(hydration)과 맞추려고 서버 쪽 값은 null이다. */
export function usePlayStart(userId: number | null): PlayStartSnapshot | null {
  const raw = useSyncExternalStore(
    subscribe,
    () => (userId === null ? null : readRaw(startKey(userId))),
    () => null,
  );
  return useMemo(() => (userId === null ? null : parseStart(raw, userId)), [raw, userId]);
}

/** 이 기기에 저장된 결산 기록(새것이 먼저). */
export function usePlayLog(userId: number): PlaySettlement[] {
  const raw = useSyncExternalStore(
    subscribe,
    () => readRaw(logKey(userId)),
    () => null,
  );
  return useMemo(() => parseLog(raw).sort((a, b) => b.startedAt - a.startedAt), [raw]);
}
