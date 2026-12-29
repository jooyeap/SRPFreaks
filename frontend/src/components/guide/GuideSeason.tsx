"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ConstantTable } from "@/components/guide/ConstantTable";
import { useSeasonMode } from "@/lib/season-mode";

/** 설명서 맨 위의 안내(D133). 점수표만 다음 시즌이고 나머지 설명은 지금 시즌 것임을 알린다. */
export function GuideSeasonNotice() {
  const t = useTranslations("Season");
  return useSeasonMode() ? (
    <p role="note" className="break-keep rounded-2xl border border-ctl bg-table-head px-4 py-3 text-[13px] leading-relaxed text-fg">
      {t("guideNotice")}
    </p>
  ) : null;
}

/** 지금 시즌 규칙(40보면, 15·25곡)을 적은 자리에 붙는 표시. 모드에서만 보인다. */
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
    </>
  );
}
