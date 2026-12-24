"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { createStartSnapshot } from "@/lib/play-result-api";
import { usePlayStart, writeStart } from "@/lib/play-result-store";

/**
 * 홈의 "플레이 시작" 칸(D129). 누르면 지금의 내 기록·레이팅을 읽어 시작 스냅샷으로 이 기기에 저장한다.
 * 서버로 보내는 것은 없다(읽기만 한다). 이미 진행 중이면 이 칸은 그리지 않고 상단 바(PlayResultHost)만 보인다.
 * 기록이 많으면 여러 페이지를 읽느라 몇 초 걸릴 수 있어서, 그동안 칸을 잠그고 `준비하는 중입니다…`를 보인다.
 *
 * 홈의 묶음 카드(HomePlayCard)의 격자 안에 놓인다.
 * 그래서 감싸는 상자 없이 버튼과 오류 안내를 나란히 돌려주고, 오류 안내는 격자의 맨 아래 한 줄을 다 쓴다.
 */
export function PlayResultStart({ userId }: { userId: number }) {
  const t = useTranslations("PlayResult");
  const descId = useId();
  const started = usePlayStart(userId);
  const [state, setState] = useState<"idle" | "loading" | "error" | "storage">("idle");

  if (started) {
    return null;
  }

  const start = async () => {
    if (state === "loading") {
      return;
    }
    setState("loading");
    try {
      const snapshot = await createStartSnapshot(userId);
      // 저장에 실패하면(저장 공간 부족·차단) 시작한 척하지 않고 알린다
      setState(writeStart(snapshot) ? "idle" : "storage");
    } catch {
      setState("error");
    }
  };

  const loading = state === "loading";
  return (
    <>
      <button
        type="button"
        onClick={() => void start()}
        disabled={loading}
        aria-busy={loading}
        aria-describedby={descId}
        className="flex min-h-12 items-center justify-center gap-2 break-keep px-1 text-sm font-bold text-fg hover:bg-table-head focus-visible:-outline-offset-2 disabled:opacity-70 [&:lang(ja)]:text-xs"
      >
        {loading ? (
          t("starting")
        ) : (
          <>
            <span aria-hidden="true" className="text-xs">
              ▶
            </span>
            {t("startTitle")}
          </>
        )}
        {/* 설명 문장은 칸이 좁아 화면에서는 뺐고, 읽기 프로그램에는 그대로 전한다 */}
        <span id={descId} hidden>
          {t("startDesc")}
        </span>
      </button>
      {state === "error" || state === "storage" ? (
        <p role="alert" className="order-last col-span-full border-t border-row-line px-3 py-2 text-xs text-danger">
          {state === "storage" ? t("storageFailed") : t("startFailed")}
        </p>
      ) : null}
    </>
  );
}
