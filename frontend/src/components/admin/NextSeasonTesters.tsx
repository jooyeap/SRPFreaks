import Link from "next/link";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { NextSeasonTester } from "@/lib/next-season";
import { nextSeasonHref } from "@/lib/next-season";
import { formatSigned, formatTotalScore } from "@/lib/play-result";

const num = (chunks: ReactNode) => <span className="font-num">{chunks}</span>;

/**
 * 테스터 목록 (D132 개정, 시안 tester-share A-1). 순위·점수·차이는 서버 값 그대로다.
 *
 * 줄은 이 화면 안의 상세로만 간다. 공개 유저 상세(`/players/{id}`)로 가는 링크는 두지 않는다.
 * 비공개인 사람도 여기에는 나오는데, 그 화면은 비공개 유저를 404로 막기 때문이다.
 */
export function NextSeasonTesters({ rows, page, onOpen }: { rows: readonly NextSeasonTester[]; page: number; onOpen: () => void }) {
  const t = useTranslations("NextSeason");
  const tAll = useTranslations();
  return (
    <ul aria-label={t("testersAria")} className="rounded-2xl border border-line bg-card px-4 max-[359px]:px-3">
      {rows.map((row) => (
        <li key={row.userId} className="relative flex items-center gap-2.5 border-b border-row-line py-2.5 last:border-b-0 max-[359px]:gap-2">
          <span className="font-num w-4 shrink-0 text-center text-xs text-fg-sub">
            <span aria-hidden="true">{row.rank}</span>
            <span className="sr-only">{t("rankAria", { rank: row.rank })}</span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5">
              {/* 눌리는 영역을 ::after로 줄 전체에 넓힌다. 본인은 내 점수로 간다 */}
              <Link
                href={row.me ? nextSeasonHref({}) : nextSeasonHref({ view: "testers", userId: row.userId, page })}
                onClick={onOpen}
                className="min-w-0 truncate text-sm font-bold text-fg after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-check-line"
              >
                {row.nickname ?? tAll("Admin.noNickname")}
              </Link>
              {row.me ? <span className="shrink-0 rounded-full border border-ctl px-1.5 text-[10px] font-semibold leading-4 text-fg">{tAll("Players.me")}</span> : null}
            </p>
            {/* 자리가 모자라면 두 조각이 줄을 나눈다(글자 중간에서 꺾이지 않는다) */}
            <p className="mt-0.5 flex flex-wrap gap-x-1 text-xs text-fg-sub">
              <span className="whitespace-nowrap">{t.rich("groupCount", { n: num, count: row.chartCount, limit: row.limit })} ·</span>
              <span className={`whitespace-nowrap ${row.lackCount > 0 ? "font-bold text-fg" : ""}`}>{row.lackCount > 0 ? t("lack", { count: row.lackCount }) : t("filled")}</span>
            </p>
          </div>
          <div className="max-w-[56%] shrink-0 text-right">
            <p className="font-num text-base font-bold leading-6 tabular-nums text-fg">
              <span className="sr-only">{t("scoreAria")} </span>
              <span data-tier={row.nextTier?.key} className={row.nextTier ? "tier-score" : undefined}>
                {formatTotalScore(row.nextScore)}
              </span>
            </p>
            <p className="flex flex-wrap justify-end gap-x-1 text-xs text-fg-sub">
              {row.nextTier ? <span className="whitespace-nowrap">{row.nextTier.displayName} ·</span> : null}
              <span className="font-num whitespace-nowrap">
                <span className="sr-only">{t("totalDiff")} </span>
                {row.totalDiff !== 0 ? <span aria-hidden="true">{row.totalDiff > 0 ? "▲ " : "▼ "}</span> : null}
                {formatSigned(row.totalDiff)}
              </span>
            </p>
          </div>
          <svg className="size-4 shrink-0 text-fg-sub" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </li>
      ))}
    </ul>
  );
}
