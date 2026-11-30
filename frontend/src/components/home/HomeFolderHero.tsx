"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import type { TierGroupResponse } from "@/lib/api-types";
import { folderHref } from "@/lib/difficulty-table";
import { formatRate } from "@/lib/format";
import { findHomeFolder } from "@/lib/home-folder";

/** 이웃 폴더 칩: 높이 36px, 위아래 4px씩 넓힌 투명 ::after로 누르는 영역을 44px로 맞춘다(lib/hit-area.ts 방식) */
const CHIP = "relative inline-flex whitespace-nowrap min-h-9 items-center rounded-full border border-ctl px-3.5 font-num text-[13px] font-bold text-fg hover:bg-table-head after:absolute after:-inset-x-0.5 after:-inset-y-1 after:content-['']";

const tierText = (group: TierGroupResponse) => (group.tier === null ? "" : group.tier.toFixed(1));

/**
 * 홈의 폴더 히어로(시안 개선 B): `내 평균 난이도 폴더` 큰 숫자 + 그 폴더의 기록 수·평균 달성률 + `열기`,
 * 그 아래 한 줄로 이웃 폴더 칩(`‹ 5.6  5.7(현재)  5.8 ›`)과 `전체 폴더` 링크.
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
    <section aria-label={t("heroAria")} className="flex flex-col gap-2.5">
      <div className="flex items-center gap-3 rounded-2xl border border-line bg-card p-4">
        <span className="font-num text-3xl font-bold leading-none text-fg">{tier}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold text-fg">{t("heroTitle")}</h2>
          {/* 줄이 좁아 바뀔 때 `기록 19/59`와 `평균 83.51%`가 각각 한 덩어리로 남도록 둘로 나눠 감싼다 */}
          <p className="mt-0.5 text-xs text-fg-sub">
            {sub.map((part, index) => (
              <span key={index}>
                {index > 0 ? " · " : null}
                <span className="whitespace-nowrap font-num">{part}</span>
              </span>
            ))}
          </p>
        </div>
        <Link
          href={folderHref(group.tier)}
          aria-label={t("heroOpenAria", { tier })}
          className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-xl border border-ctl px-3.5 text-[13px] font-bold text-fg hover:bg-table-head"
        >
          {t("heroOpen")} ›
        </Link>
      </div>

      <nav aria-label={t("neighborsAria")} className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          {lower ? (
            <Link href={folderHref(lower.tier)} aria-label={t("neighborLowerAria", { tier: tierText(lower) })} className={CHIP}>
              ‹ {tierText(lower)}
            </Link>
          ) : null}
          {/* 현재 폴더는 링크가 아니다. 흐리게 두되 글자(`현재`)로도 알린다 */}
          <span
            aria-current="true"
            aria-label={t("neighborCurrentAria", { tier })}
            className="inline-flex min-h-9 items-center rounded-full border border-line bg-table-head px-3.5 font-num text-[13px] font-bold text-fg-dim"
          >
            {tier}
          </span>
          {higher ? (
            <Link href={folderHref(higher.tier)} aria-label={t("neighborHigherAria", { tier: tierText(higher) })} className={CHIP}>
              {tierText(higher)} ›
            </Link>
          ) : null}
        </div>
        <Link
          href="/table"
          className="relative inline-flex min-h-9 shrink-0 items-center whitespace-nowrap text-xs text-fg-sub hover:text-fg after:absolute after:-inset-x-1 after:-inset-y-1 after:content-['']"
        >
          {t("allFolders")} ›
        </Link>
      </nav>
    </section>
  );
}
