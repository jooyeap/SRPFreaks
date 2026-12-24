"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import type { TierGroupResponse } from "@/lib/api-types";
import { folderHref } from "@/lib/difficulty-table";
import { formatRate } from "@/lib/format";
import { findHomeFolder } from "@/lib/home-folder";

/** 아랫줄 세 칸의 공통 모양. 이웃이 없는 칸도 같은 크기를 지킨다 */
const CELL = "flex min-h-11 items-center justify-center whitespace-nowrap px-1 text-[13px] font-semibold";
const CELL_LINK = `${CELL} text-fg-sub hover:bg-table-head hover:text-fg focus-visible:-outline-offset-2`;

const tierText = (group: TierGroupResponse) => (group.tier === null ? "" : group.tier.toFixed(1));

/**
 * 홈의 폴더 카드(D111, 2026-12-24 개정).
 * 윗줄은 전체가 링크다: 큰 숫자 + 그 폴더의 기록 수·평균 달성률 + `열기 ›`.
 * 아랫줄은 `‹ 5.6 | 전체 폴더 | 5.8 ›` 세 칸이고, 이웃이 없는 칸은 흐린 화살표만 둔다.
 * 숫자는 서열표 묶음(서버가 계산한 total·recorded·averageRecorded)을 그대로 읽는다. 홈에서 채보를 다시 세지 않는다.
 * 평균 난이도를 모르거나 그 난이도의 폴더가 없으면 아무것도 그리지 않는다.
 */
export function HomeFolderHero({ groups, average }: { groups: readonly TierGroupResponse[]; average: number | null }) {
  const t = useTranslations("Home");
  const folder = findHomeFolder(groups, average);
  if (!folder) {
    return null;
  }
  const { group, lower, higher } = folder;
  const tier = tierText(group);
  // 평균 달성률: 100.00 이상은 `MAX`(% 없이), 그 외는 `83.51%`
  const rate = formatRate(group.averageRecorded);
  const sub =
    group.averageRecorded === null
      ? [t("heroRecords", { recorded: group.recorded, total: group.total })]
      : [t("heroRecords", { recorded: group.recorded, total: group.total }), t("heroAverage", { average: rate === "MAX" ? rate : `${rate}%` })];

  return (
    <section aria-label={t("heroAria")} className="overflow-hidden rounded-2xl border border-line bg-card">
      <Link href={folderHref(group.tier)} className="flex items-center gap-3 px-4 py-3 hover:bg-table-head focus-visible:-outline-offset-2">
        <span className="font-num text-3xl font-bold leading-none text-fg">{tier}</span>
        <span className="min-w-0 flex-1">
          <span className="block break-keep text-sm font-bold text-fg">{t("heroTitle")}</span>
          {/* 줄이 좁아 바뀔 때 `기록 19/59`와 `평균 83.51%`가 각각 한 덩어리로 남도록 둘로 나눠 감싼다 */}
          <span className="mt-0.5 block text-xs text-fg-sub">
            {sub.map((part, index) => (
              <span key={index}>
                {index > 0 ? " · " : null}
                <span className="whitespace-nowrap font-num">{part}</span>
              </span>
            ))}
          </span>
        </span>
        <span className="shrink-0 whitespace-nowrap text-[13px] font-bold text-fg">
          {t("heroOpen")} <span aria-hidden="true">›</span>
        </span>
      </Link>

      <nav aria-label={t("neighborsAria")} className="grid grid-cols-3 divide-x divide-row-line border-t border-row-line">
        {lower ? (
          <Link href={folderHref(lower.tier)} aria-label={t("neighborLowerAria", { tier: tierText(lower) })} className={`${CELL_LINK} font-num`}>
            ‹ {tierText(lower)}
          </Link>
        ) : (
          <span aria-hidden="true" className={`${CELL} text-fg-faint`}>
            ‹
          </span>
        )}
        <Link href="/table" className={CELL_LINK}>
          {t("allFolders")}
        </Link>
        {higher ? (
          <Link href={folderHref(higher.tier)} aria-label={t("neighborHigherAria", { tier: tierText(higher) })} className={`${CELL_LINK} font-num`}>
            {tierText(higher)} ›
          </Link>
        ) : (
          <span aria-hidden="true" className={`${CELL} text-fg-faint`}>
            ›
          </span>
        )}
      </nav>
    </section>
  );
}
