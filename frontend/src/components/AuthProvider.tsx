"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { apiFetch, refreshSessionWithRetry, setAuthLostHandler } from "@/lib/api";
import type { AuthResponse, UserResponse } from "@/lib/api-types";
import { clearAccessToken, setAccessToken } from "@/lib/auth-token";
import { loadGoogleIdentity } from "@/lib/google";
import { clearPlayResultData } from "@/lib/play-result-store";

/** loading: 새로고침 직후 Refresh 쿠키로 복구를 시도하는 중. 이 동안은 로그인/로그아웃 버튼을 보여 주지 않는다. */
export type AuthStatus = "loading" | "authenticated" | "anonymous";

interface AuthContextValue {
  status: AuthStatus;
  user: UserResponse | null;
  /** 구글 ID 토큰으로 로그인한다. 실패하면 ApiError를 던진다. */
  loginWithGoogle: (idToken: string) => Promise<void>;
  logout: () => Promise<void>;
  /** 서버가 돌려준 최신 사용자 정보로 바꾼다(닉네임 변경 직후 헤더에 바로 반영). 로그인 상태는 바꾸지 않는다. */
  updateUser: (user: UserResponse) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<UserResponse | null>(null);

  useEffect(() => {
    let cancelled = false;

    // 재발급까지 실패해 로그인이 풀리면(다른 곳에서 로그아웃, 토큰 재사용 탐지 등) 화면도 로그아웃 상태로 맞춘다.
    setAuthLostHandler(() => {
      setUser(null);
      setStatus("anonymous");
    });

    // Access 토큰은 메모리에만 있어 새로고침하면 사라진다. httpOnly Refresh 쿠키로 조용히 복구한다.
    // 재발급은 동시에 불려도 요청 1개만 보내므로(single-flight) 개발 모드의 effect 이중 실행도 안전하다.
    // 일시 오류(unavailable)면 몇 초 간격으로 다시 시도한다. 그동안은 loading을 유지해서 "로그아웃된 화면"이 깜빡이지 않는다.
    // 서버가 401로 거절(rejected)했을 때만 로그아웃 상태가 된다.
    void refreshSessionWithRetry(() => cancelled).then((outcome) => {
      if (cancelled) {
        return;
      }
      const auth = outcome.kind === "ok" ? outcome.auth : null;
      setUser(auth ? auth.user : null);
      setStatus(auth ? "authenticated" : "anonymous");
    });

    return () => {
      cancelled = true;
      setAuthLostHandler(null);
    };
  }, []);

  const loginWithGoogle = useCallback(async (idToken: string) => {
    // auth:false = 아직 토큰이 없으므로 Authorization 헤더를 붙이지 않고, 401이어도 재발급을 시도하지 않는다.
    const auth = await apiFetch<AuthResponse>("/auth/google", {
      method: "POST",
      body: { idToken },
      auth: false,
    });
    setAccessToken(auth.accessToken);
    setUser(auth.user);
    setStatus("authenticated");
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST", auth: false });
    } catch {
      // 서버 호출이 실패해도 이 기기에서는 로그아웃 상태로 만든다(토큰은 어차피 메모리에만 있다).
    } finally {
      clearAccessToken();
      // 플레이 결산(D129)이 이 기기에 둔 시작 스냅샷·결산 기록도 지운다(탈퇴도 logout()을 거치므로 같이 지워진다)
      clearPlayResultData();
      setUser(null);
      setStatus("anonymous");
      // 구글 쪽의 "자동 로그인" 선택도 끈다. 안 그러면 공용 PC에서 로그아웃해도 다음 사람이 버튼 한 번으로 이전 계정에 로그인될 수 있다.
      // 로그아웃 자체는 이미 끝났으니 기다리지 않고, 스크립트를 못 불러와도(오프라인 등) 오류로 만들지 않는다.
      void loadGoogleIdentity()
        .then((google) => google.disableAutoSelect())
        .catch(() => undefined);
    }
  }, []);

  const updateUser = useCallback((next: UserResponse) => setUser(next), []);

  const value = useMemo(
    () => ({ status, user, loginWithGoogle, logout, updateUser }),
    [status, user, loginWithGoogle, logout, updateUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth는 AuthProvider 안에서만 쓸 수 있습니다.");
  }
  return context;
}

/**
 * 로그인한 사용자(없거나 AuthProvider 밖이면 null). useAuth와 달리 던지지 않는다.
 * 여러 화면의 줄(서열표·곡 목록)에 끼는 작은 버튼이 "로그인했을 때만 보이기"를 정할 때 쓴다 —
 * 그 줄을 AuthProvider 없이 그리는 테스트와 화면이 있어서 useAuth를 그대로 쓰면 깨진다.
 */
export function useOptionalUser(): UserResponse | null {
  return useContext(AuthContext)?.user ?? null;
}
