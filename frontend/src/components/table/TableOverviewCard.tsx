"use client";

import Link from "next/link";
import { HelpTip } from "@/components/HelpTip";
import { StageBar, type StageCounts } from "@/components/table/StageBar";
import { folderHref } from "@/lib/difficulty-table";
import { rememberTableReturn } from "@/lib/table-view-state";
import { useTranslations } from "next-intl";

/** 서열표 전체(필터와 무관)의 내 기록 합계 */
export interface TableOverview extends StageCounts {
  recorded: number;
  total: number;
}

/**
 * 서열표 첫 화면의 요약 카드(2026-12-25, 시안 table-B-color).
 *
 * 상태는 셋이다.
 *  - 평균이 있음: 큰 평균 숫자 · `내 평균 난이도` · `기록 n / 전체` · `폴더 열기` · 전체 단계 막대
 *  - 기록은 있지만 평균을 아직 못 냄(또는 평균을 못 받음): 큰 숫자 없이 기록 수와 막대
 *  - 기록이 없거나 비로그인: 시작 안내와 시작 폴더 링크. 채울 것이 없는 막대는 그리지 않는다
 *
 * 숫자와 막대는 필터와 무관한 전체 기록이다(필터를 걸어도 내 요약은 바뀌지 않는다).
 * 막대는 장식이라 단계별 개수를 읽는 글자로 따로 둔다.
 */
export function TableOverviewCard({
  overview,
  average,
  openTier,
  returnState,
}: {
  overview: TableOverview;
  average: number | null;
  /** `폴더 열기`가 갈 난이도. 지금 화면에 그 난이도의 타일이 없으면 null(링크를 두지 않는다) */
  openTier: number | null;
  /** 폴더에서 `←`로 돌아올 때 되살릴 보기 상태. 누르는 순간의 값을 읽으려고 함수로 받는다 */
  returnState: () => { query: string; unfolded: boolean };
}) {
  const t = useTranslations("Table");
  const p = useTranslations("Progress");
  const h = useTranslations("AverageHelp");
  const { recorded, total } = overview;
  const bar = { title: t("barHelpTitle"), body: t("barHelpBody") };
  const counts = t("overviewCount", { recorded, total });

  return (
    <section aria-label={t("overviewLabel")} className={`rounded-2xl border border-line bg-card px-4 pt-1.5 lg:min-w-0 lg:flex-1 ${recorded > 0 ? "pb-[13px]" : "pb-1.5"}`}>
      {/* 줄 높이 44px 이상: `폴더 열기`가 줄 높이만큼 눌린다 */}
      <div className="flex min-h-[52px] items-center gap-3">
        {average !== null ? <span className="font-num text-3xl font-bold leading-none text-fg">{average.toFixed(1)}</span> : null}
        <div className="min-w-0 flex-1 text-[13px] leading-[1.45] text-fg-sub">
          {average !== null ? (
            <>
              <div className="font-bold text-fg">
                {t("tilesMyAverage")}
                <HelpTip title={h("title")} body={h("body")} ariaLabel={t("overviewHelpAria")} more={bar} />
              </div>
              <p>{counts}</p>
            </>
          ) : (
            <div className={recorded > 0 ? "font-bold text-fg" : "break-keep text-sm font-bold text-fg"}>
              {recorded > 0 ? counts : t("tilesStartHint")}
              <HelpTip title={bar.title} body={bar.body} ariaLabel={t("barHelpAria")} />
            </div>
          )}
        </div>
        {openTier !== null ? (
          <Link
            href={folderHref(openTier)}
            aria-label={`${openTier.toFixed(1)} ${t("overviewOpen")}`}
            onClick={() => rememberTableReturn({ ...returnState(), scrollY: window.scrollY })}
            className="flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap text-[13px] font-semibold text-fg hover:underline"
          >
            {t("overviewOpen")}
            <span aria-hidden="true">›</span>
          </Link>
        ) : null}
      </div>
      {recorded > 0 ? (
        <>
          <StageBar counts={overview} total={total} className="stage-track mt-1.5 h-[7px]" />
          <p className="sr-only">
            {`EXC ${overview.exc}, FC ${overview.fc}, SS ${overview.ss}, S+ ${overview.sPlus}, S ${overview.s}, ${p("belowS")} ${overview.belowS}`}
          </p>
        </>
      ) : null}
    </section>
  );
}
