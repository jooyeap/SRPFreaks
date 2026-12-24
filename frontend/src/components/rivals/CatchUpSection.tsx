"use client";

import Link from "next/link";
import { useState } from "react";
import { RecordDialog } from "@/components/record/RecordDialog";
import type { RecordChart } from "@/components/record/RecordForm";
import { SongJacket } from "@/components/SongJacket";
import { ChartBadge } from "@/components/table/Badges";
import type { RivalRatingRow } from "@/lib/api-types";
import { formatRate } from "@/lib/format";
import { HIT_TITLE } from "@/lib/hit-area";
import type { useJackets } from "@/lib/jackets";
import { catchUpRows, formatRateShortfall, rateGapBar, rateGapSummary, RATE_GAP_NEAR_PERCENT } from "@/lib/rivals";
import { nextStageGap } from "@/lib/stage";
import { useTranslations } from "next-intl";

/**
 * 달성률 격차(2026-12-22, 옛 이름 `따라잡을 곡` D66): 라이벌 비교 화면 아래쪽 전환의 첫 칸이다.
 * 내가 뒤진 곡 중 격차가 작은 순으로 최대 3곡을 보여 준다.
 * 칸 이름이 곧 제목이라 구역 안에는 제목을 다시 쓰지 않는다(2026-12-24 개정).
 *
 * 선택·정렬은 예전 그대로 `catchUpRows`(lib/rivals.ts)가 한다. 둘 다 기록이 있고 내가 뒤진 곡만 센다.
 * 뒤진 곡이 하나도 없으면 안내 한 줄만 보인다(칸을 골랐는데 빈 화면이 되지 않게). 서버 변경은 없고 응답의 `myRate`/`rate`만 쓴다.
 *
 * 줄 하나는 위에서부터 세 단으로 쌓는다(가로가 좁은 360px에서 넘치지 않게 한 단씩 나눴다).
 *   1) 곡명 + 파트·난이도 알약 | 오른쪽 큰 숫자 `2.60% 부족`
 *   2) 막대: 상대 달성률 기준 (상대−5)~(상대+1) 구간으로 확대한 트랙에 나(● 채운 점)와 상대(○ 빈 점)를 찍고 사이를 채운다.
 *      점 모양이 달라 색만으로 구분하지 않는다.
 *      격차가 아주 작으면 두 점이 같은 자리에 온다. 그래도 둘 다 보이게 상대는 더 큰 원, 나는 그 안에 들어가는 작은 점이다.
 *      자리를 억지로 벌리면 격차가 실제보다 커 보이므로 위치는 옮기지 않는다. 바로 아래 글자(`● 나 94.00%` / `○ 상대 94.90%`)가 같은 값을 말해 준다.
 *   3) 왼쪽 `S+ → SS까지 0.10%`(다음 단계까지 남은 값, `nextStageGap`) | 오른쪽 `+ 기록` 버튼.
 *
 * 오른쪽 아래 버튼은 `+ 기록`이다(D128, 예전 `담기` 대신). 누르면 기존 `RecordDialog`가 그 곡·채보로 열린다.
 * 이 구역에는 세트리스트 담기 버튼이 없다(세트리스트 기능과 다른 화면은 그대로, D36).
 */
export function CatchUpSection({
  nickname,
  rows,
  jackets,
}: {
  /** 요약 문구의 `{상대}` */
  nickname: string;
  rows: readonly RivalRatingRow[];
  jackets: ReturnType<typeof useJackets>;
}) {
  const t = useTranslations();
  // `+ 기록`으로 연 채보. 오늘의 노래 카드(TodaySongCard)와 같은 RecordDialog·같은 값(RecordChart)을 넘긴다
  const [recording, setRecording] = useState<RecordChart | null>(null);
  const picked = catchUpRows(rows);

  if (picked.length === 0) {
    return (
      <section aria-label={t("Rival.rateGapTitle")}>
        <p className="break-keep text-sm text-fg-sub">{t("Rival.rateGapEmpty", { nickname })}</p>
      </section>
    );
  }

  const summary = rateGapSummary(rows);
  const near = RATE_GAP_NEAR_PERCENT;

  return (
    <section aria-label={t("Rival.rateGapTitle")} className="flex flex-col gap-2">
      <div>
        <p className="text-xs text-fg-dim">{t("Rival.rateGapOrder")}</p>
        <p className="mt-1 break-keep text-xs text-fg-dim">
          {summary.averageTenths === null
            ? t("Rival.rateGapSummaryNone", { nickname, near })
            : t("Rival.rateGapSummary", { nickname, near, count: summary.count, average: `${(summary.averageTenths / 10).toFixed(1)}%` })}
        </p>
      </div>
      <ul aria-label={t("Rival.rateGapTitle")} className="overflow-hidden rounded-2xl border border-line bg-card">
        {picked.map((row) => {
          const shortfall = formatRateShortfall(row.myRate, row.rate);
          const bar = rateGapBar(row.myRate, row.rate);
          const next = nextStageGap(row.myRate);
          return (
            <li key={row.songDifficultyId} className="flex flex-col gap-2 border-t border-row-line px-4 py-3 first:border-t-0">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  {jackets.visible ? <SongJacket url={jackets.urlOf(row.songId)} title={row.title} className="size-10 shrink-0 rounded-lg" /> : null}
                  <div className="min-w-0">
                    <Link href={`/songs/${row.songId}?chart=${row.songDifficultyId}`} className={`block text-sm leading-[18px] text-fg hover:underline ${HIT_TITLE}`}>
                      <span className="block truncate">{row.title}</span>
                    </Link>
                    <span className="mt-1 flex items-center overflow-hidden">
                      <ChartBadge part={row.part} difficulty={row.difficulty} level={row.level} compact />
                    </span>
                  </div>
                </div>
                {shortfall ? (
                  <p className="shrink-0 whitespace-nowrap text-right" data-testid="rate-shortfall">
                    <span className="font-num text-xl font-bold leading-6 text-fg">{shortfall}</span>{" "}
                    <span className="text-xs font-bold text-weak-text">{t("Rival.rateGapShort")}</span>
                  </p>
                ) : null}
              </div>

              {bar ? (
                <div className="px-2" aria-hidden="true">
                  <div className="relative h-5" data-testid="rate-gap-bar">
                    <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line" />
                    <div
                      className="absolute top-1/2 h-1.5 -translate-y-1/2 bg-check-line"
                      style={{ left: `${bar.minePct}%`, width: `${bar.theirsPct - bar.minePct}%` }}
                    />
                    <span
                      data-testid="dot-theirs"
                      className="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-fg bg-card"
                      style={{ left: `${bar.theirsPct}%` }}
                    />
                    {/* 나중에 그려 상대 원 위에 온다. 카드색 테두리는 두 점이 반쯤 겹칠 때 경계를 갈라 준다 */}
                    <span
                      data-testid="dot-mine"
                      className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-fg ring-2 ring-card"
                      style={{ left: `${bar.minePct}%` }}
                    />
                  </div>
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-2 text-xs text-fg-sub">
                <span className="min-w-0 truncate font-num">
                  <span aria-hidden="true">● </span>
                  {t("Rival.rateGapMine", { rate: formatRate(row.myRate) })}
                </span>
                <span className="min-w-0 truncate font-num">
                  <span aria-hidden="true">○ </span>
                  {t("Rival.rateGapTheirs", { rate: formatRate(row.rate) })}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 flex-1 text-xs text-fg-dim">
                  {next ? t("Rival.rateGapNext", { from: next.from, to: next.to, gap: `${(next.remainingHundredths / 100).toFixed(2)}%` }) : null}
                </p>
                {/* 높이 44px(min-h-11): 눌리는 영역 기준. 저장하면 RecordForm이 기록·서열표·라이벌 캐시를 무효화해 격차가 새로 계산된다 */}
                <button
                  type="button"
                  onClick={() =>
                    setRecording({
                      songDifficultyId: row.songDifficultyId,
                      songId: row.songId,
                      title: row.title,
                      part: row.part,
                      difficulty: row.difficulty,
                      level: row.level,
                      tier: row.tier,
                      pattern: row.pattern,
                    })
                  }
                  aria-label={t("Rival.rateGapRecordAria", { title: row.title })}
                  className="min-h-11 w-[88px] shrink-0 rounded-md border border-ctl px-2 text-xs text-fg hover:bg-table-head"
                >
                  {t("Rival.rateGapRecord")}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <RecordDialog chart={recording} onClose={() => setRecording(null)} />
    </section>
  );
}
