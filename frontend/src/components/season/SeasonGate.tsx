"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { SeasonPending } from "@/components/season/SeasonPending";
import { isSeasonPendingPath, useSeasonMode } from "@/lib/season-mode";

/** 화면 전체가 지금 시즌 값인 곳(유저 목록·상세·비교, 서열표 분석, 대시보드)을 모드에서 막는다. 그 밖에는 아무것도 하지 않는다. */
export function SeasonGate({ children }: { children: ReactNode }) {
  const on = useSeasonMode();
  const pathname = usePathname();
  return on && isSeasonPendingPath(pathname) ? <SeasonPending /> : <>{children}</>;
}
