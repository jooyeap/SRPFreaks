"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { SONG_CARD, SONG_CARD_TITLE } from "@/components/song/card-style";
import { StageBadge } from "@/components/table/StageBadge";
import { formatRate } from "@/lib/format";
import { fetchRivalRecords, rivalKeys, signed } from "@/lib/rivals";
import { useTranslations } from "next-intl";

/**
 * 곡 상세의 `라이벌 기록` (D56): 이 채보의 내 라이벌 기록과 내 기록과의 차이. 로그인했을 때만 부모가 그리고,
 * 라이벌이 없으면(빈 목록) 아무것도 그리지 않는다. `승/패/무`은 글자로도 보인다(색만 쓰지 않는다).
 * 상대 달성률 옆에 달성 단계 글자 칩(S/SS/FC/EXC…, D65)이 붙는다. 단계는 서버가 계산해 준 값(stage)이고, 기록이 없거나 구버전 응답이면 칩이 없다.
 */
export function RivalRecordsCard({ viewerId, songDifficultyId }: { viewerId: number; songDifficultyId: number }) {
  const t = useTranslations("Rival");
  const { data } = useQuery({
    queryKey: rivalKeys.records(viewerId, songDifficultyId),
    queryFn: ({ signal }) => fetchRivalRecords(songDifficultyId, signal),
    retry: false,
  });
  // 응답 모양이 예상과 다르면(다른 화면 테스트의 가짜 응답 등) 조용히 그리지 않는다
  if (!Array.isArray(data) || data.length === 0) {
    return null;
  }
  // 제목 오른쪽의 `1승 1패`(비긴 기록이 있으면 `1무`까지). 둘 다 기록한 라이벌만 센다
  const played = data.flatMap((r) => (r.diff === null ? [] : [r.diff]));
  const ties = played.filter((diff) => diff === 0).length;
  const summary = [
    `${played.filter((diff) => diff > 0).length}${t("win")}`,
    `${played.filter((diff) => diff < 0).length}${t("lose")}`,
    ...(ties > 0 ? [`${ties}${t("tie")}`] : []),
  ].join(" ");
  return (
    <section aria-label={t("recordsTitle")} className={`flex flex-col gap-0.5 ${SONG_CARD}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className={SONG_CARD_TITLE}>{t("recordsTitle")}</h2>
        {played.length > 0 ? <p className="font-num text-xs text-fg-sub">{summary}</p> : null}
      </div>
      <ul>
        {data.map((r) => {
          const state = r.diff === null ? null : r.diff > 0 ? "win" : r.diff < 0 ? "lose" : "tie";
          const tone = state === "win" ? "text-done-text" : state === "lose" ? "text-danger" : "text-fg-dim";
          return (
            <li key={r.userId} className="flex min-h-11 items-center gap-1.5 border-t border-row-line text-sm first:border-t-0">
              <Link href={`/players/${r.userId}/compare`} className="flex min-h-11 min-w-0 flex-1 items-center text-fg hover:underline">
                <span className="truncate">{r.nickname}</span>
              </Link>
              {r.rate === null ? (
                <span className="text-xs text-fg-dim">{t("noRecord")}</span>
              ) : (
                <>
                  {/* 열 폭을 고정해 줄마다 달성률·칩·차이·승패가 같은 자리에 온다. 값이 없는 칸도 자리는 남긴다 */}
                  <span className="w-12 shrink-0 text-right font-num font-bold text-fg">{formatRate(r.rate)}</span>
                  <span className="w-8 shrink-0">{r.stage ? <StageBadge stage={r.stage} size="fixed" /> : null}</span>
                  <span className={`w-[52px] shrink-0 whitespace-nowrap text-right font-num font-bold ${tone}`}>{r.diff === null ? "" : signed(r.diff)}</span>
                  <span className={`w-4 shrink-0 text-right text-[13px] font-bold ${tone}`}>{state ? t(state) : ""}</span>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
