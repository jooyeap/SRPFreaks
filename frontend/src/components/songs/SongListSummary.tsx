import { chipsOf } from "@/components/table/TierGroupSection";
import { StageBar } from "@/components/table/StageBar";
import type { ChartFolderResponse } from "@/lib/api-types";
import { folderProgress, percentOf } from "@/lib/progress";
import { useTranslations } from "next-intl";

/**
 * 곡 목록 맨 위의 내 기록 요약 (2026-12-25, 시안 songs-final).
 * `기록 수 / 채보 수`, 비율, 단계 막대, 단계별 개수를 보여 준다.
 *
 * 숫자는 아래 폴더들의 합이라 폴더 목록과 늘 맞는다.
 * 검색·필터를 걸면 폴더도 걸러지므로 요약도 그 조건 안의 숫자가 되고, `조건 적용`을 적어 알린다.
 * 맞는 채보가 없어도 0으로 남긴다. 카드가 사라지면 입력 중인 검색창이 위로 튀기 때문이다.
 * 막대는 장식이고 같은 숫자가 글자로 있다.
 */
export function SongListSummary({ folders, filtering }: { folders: readonly ChartFolderResponse[]; filtering: boolean }) {
  const t = useTranslations();
  const sum = folderProgress(folders);
  return (
    <section aria-label={t("MyPage.overallTitle")} className="rounded-2xl border border-line bg-card px-4 py-3.5">
      <p className="flex items-baseline gap-2 whitespace-nowrap text-[13px] text-fg-sub">
        <span>
          {t.rich("MyPage.overallCount", {
            n: (c) => <span className="mr-1 font-num text-[26px] font-bold leading-none text-fg">{c}</span>,
            recorded: sum.recorded,
            total: sum.total,
          })}
        </span>
        {filtering ? <span className="min-w-0 truncate text-xs">{t("Songs.summaryFiltered")}</span> : null}
        <span className="ml-auto font-num text-[15px] font-bold text-fg">{percentOf(sum.recorded, sum.total)}%</span>
      </p>
      <StageBar counts={sum} total={sum.total} className="stage-track mt-[11px] h-2" motionKey="song-list-summary" />
      {/* 개수가 네 자리까지 커지면 좁은 폰에서 두 줄이 된다 */}
      <ul aria-label={t("MyPage.stageDistAria")} className="mt-[9px] flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-xs md:justify-start md:gap-x-6">
        {chipsOf(sum).map((chip) => (
          <li key={chip.key} className="whitespace-nowrap text-fg-sub">
            <span data-stage={chip.stage ?? undefined} className={chip.stage ? "stage-text font-bold" : ""}>
              {chip.stage ? chip.label : t("Progress.belowS")}
            </span>{" "}
            <span className="font-num">{chip.count}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
