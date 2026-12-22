"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createStartSnapshot } from "@/lib/play-result-api";
import { usePlayStart, writeStart } from "@/lib/play-result-store";

/**
 * 홈의 "플레이 시작" 줄(D129). 누르면 지금의 내 기록·레이팅을 읽어 시작 스냅샷으로 이 기기에 저장한다.
 * 서버로 보내는 것은 없다(읽기만 한다). 이미 진행 중이면 이 줄은 그리지 않고 상단 바(PlayResultHost)만 보인다.
 * 기록이 많으면 여러 페이지를 읽느라 몇 초 걸릴 수 있어서, 그동안 줄을 잠그고 `준비하는 중입니다…`를 보인다.
 */
export function PlayResultStart({ userId }: { userId: number }) {
  const t = useTranslations("PlayResult");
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
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={() => void start()}
        disabled={loading}
        aria-busy={loading}
        className="motion-press flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3 text-left hover:bg-table-head disabled:opacity-70"
      >
        <span className="min-w-0">
          <span className="block text-base font-semibold text-fg">{t("startTitle")}</span>
          <span className="mt-0.5 block text-sm text-fg-sub">{loading ? t("starting") : t("startDesc")}</span>
        </span>
        <span aria-hidden="true" className="shrink-0 text-lg text-fg">
          ▶
        </span>
      </button>
      {state === "error" || state === "storage" ? (
        <p role="alert" className="px-1 text-xs text-danger">
          {state === "storage" ? t("storageFailed") : t("startFailed")}
        </p>
      ) : null}
    </div>
  );
}
