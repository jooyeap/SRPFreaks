"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { TodaySongCard } from "@/components/home/TodaySongCard";
import { PlayResultStart } from "@/components/play-result/PlayResultStart";
import { usePlayStart } from "@/lib/play-result-store";
import { useSeasonMode } from "@/lib/season-mode";

/**
 * 홈의 `지금 칠 것` 묶음 카드: 위는 오늘의 노래 한 줄, 아래는 `플레이 시작`과 `최근 플레이 가져오기`.
 *
 * 오늘의 노래는 평균 난이도를 모르면 스스로 아무것도 그리지 않는다.
 * 아래 줄은 그와 상관없이 보여야 해서 이 카드가 따로 그린다.
 *
 * 플레이 중에는 `플레이 시작`이 사라지고(상단 바가 대신한다) 가져오기가 한 줄을 다 쓴다.
 * 시작 안내에 가져오기가 이미 있으면(showImport=false) 가져오기 칸을 뺀다.
 * 셋 다 없으면 빈 테두리만 남지 않게 카드째 숨긴다(empty:hidden).
 */
export function HomePlayCard({ userId, showImport }: { userId: number; showImport: boolean }) {
  const t = useTranslations("Import");
  // 플레이 결산은 지금 시즌 점수로 센다. 다음 시즌 모드(D133)에서는 시작 칸을 뺀다
  const seasonOn = useSeasonMode();
  const showStart = usePlayStart(userId) === null && !seasonOn;
  return (
    <div className="divide-y divide-row-line overflow-hidden rounded-2xl border border-line bg-card empty:hidden">
      <TodaySongCard userId={userId} />
      {showStart || showImport ? (
        <div className={`grid ${showStart && showImport ? "grid-cols-2" : "grid-cols-1"}`}>
          {showStart ? <PlayResultStart userId={userId} /> : null}
          {showImport ? (
            <Link
              href="/import"
              // 일본어 제목은 길어서 360px의 반 칸에 한 줄로 들어가도록 글자만 한 단계 줄인다
              className={`flex min-h-12 items-center justify-center break-keep px-1 text-center text-sm font-bold text-fg hover:bg-table-head focus-visible:-outline-offset-2 [&:lang(ja)]:text-xs ${
                showStart ? "border-l border-row-line" : ""
              }`}
            >
              {t("title")}
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
