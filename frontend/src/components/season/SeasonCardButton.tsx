"use client";

import { useTranslations } from "next-intl";
import { CardImageButton } from "@/components/rating/RatingCardDialog";
import { SeasonCardDialog } from "@/components/season/SeasonCardDialog";
import type { NextSeasonRatingResponse } from "@/lib/next-season";

/** 다음 시즌 모드의 `카드 이미지`(D133). 창에서 디자인과 방향을 고르고 50곡 배치로 그린다. 곡이 없으면 버튼도 없다. */
export function SeasonCardButton({ data }: { data: NextSeasonRatingResponse }) {
  const t = useTranslations("Rating");
  if (data.groups.every((group) => group.items.length === 0)) {
    return null;
  }
  return (
    <CardImageButton label={t("chipCard")} className="min-h-11 shrink-0 rounded-xl border border-ctl px-4 text-[13px] font-bold text-fg-sub hover:text-fg">
      {(dialog) => <SeasonCardDialog data={data} {...dialog} />}
    </CardImageButton>
  );
}
