"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ConstantTable } from "@/components/guide/ConstantTable";
import { NEXT_SEASON_GUIDE_POINTS as P } from "@/lib/next-season-guide";
import { useSeasonMode } from "@/lib/season-mode";

/** 설명서 맨 위의 안내(D133). 다음 시즌 기준으로 보고 있고 규칙이 바뀔 수 있음을 알린다. */
export function GuideSeasonNotice() {
  const t = useTranslations("Season");
  return useSeasonMode() ? (
    <p role="note" className="break-keep rounded-2xl border border-ctl bg-table-head px-4 py-3 text-[13px] leading-relaxed text-fg">
      {t("guideNotice")}
    </p>
  ) : null;
}

/** 시즌마다 다른 설명(D133): 모드에서는 season, 아니면 지금 시즌 설명(children)을 보인다. */
export function SeasonSwap({ season, children }: { season: ReactNode; children: ReactNode }) {
  return <>{useSeasonMode() ? season : children}</>;
}

/** 모드에서 아직 쓸 수 없는 기능(임계 안내, 레이팅 저장)의 설명에 붙는 표시. 모드에서만 보인다. */
export function CurrentSeasonChip() {
  const t = useTranslations("Season");
  return useSeasonMode() ? (
    <span className="ml-1.5 inline-block whitespace-nowrap rounded-md border border-ctl px-1.5 align-middle font-sans text-[11px] font-semibold leading-[18px] text-fg-sub">
      {t("currentChip")}
    </span>
  ) : null;
}

/** 점수표 구역의 본문. 모드가 꺼져 있으면 서버가 그린 지금 시즌 설명(children)을 그대로 둔다. */
export function GuideScoreTable({ children }: { children: ReactNode }) {
  const t = useTranslations("Season");
  if (!useSeasonMode()) {
    return <>{children}</>;
  }
  const rich = { n: (c: ReactNode) => <b className="font-num text-fg">{c}</b> };
  const paragraph = "text-[13px] leading-relaxed text-fg-sub";
  return (
    <>
      <p className={paragraph}>{t("tableLead")}</p>
      <p className={paragraph}>{t.rich("tableBonus", rich)}</p>
      <p className={paragraph}>{t.rich("tableExample", rich)}</p>
      <ConstantTable season />
      <div className="space-y-2.5 rounded-2xl border border-line bg-card p-4">
        <h3 className="text-[15px] font-bold text-fg">{t("guideRefHeading")}</h3>
        <ul className="list-disc space-y-2 pl-[18px] text-[13px] leading-relaxed text-fg-sub">
          <li>{t.rich("guideRefOver", { ...rich, points: P.over })}</li>
          <li>{t.rich("guideRefReward", { ...rich, s: P.s, sPlus: P.sPlus, ss: P.ss })}</li>
          <li>{t.rich("guideRefPenalty", { ...rich, penalty: P.penalty })}</li>
          <li>{t("guideRefBase", { points: P.basePerPercent })}</li>
        </ul>
      </div>
    </>
  );
}
