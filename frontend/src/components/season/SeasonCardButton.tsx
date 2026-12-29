"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { CardImageButton, type CardRenderer } from "@/components/rating/RatingCardDialog";
import type { NextSeasonRatingResponse } from "@/lib/next-season";
import { buildSeasonCardModel } from "@/lib/season-card";
import { renderSeasonCard } from "@/lib/season-card-draw";

/** 다음 시즌 모드의 `카드 이미지`(D133). 창·저장·닉네임·재킷 설정은 지금 시즌과 같고 그림만 50곡 배치다. 곡이 없으면 버튼도 없다. */
export function SeasonCardButton({ data }: { data: NextSeasonRatingResponse }) {
  const t = useTranslations("Rating");
  const render = useCallback<CardRenderer>((layout, translate, options) => renderSeasonCard(buildSeasonCardModel(layout, data, translate, options)), [data]);
  if (data.groups.every((group) => group.items.length === 0)) {
    return null;
  }
  return (
    <CardImageButton
      render={render}
      label={t("chipCard")}
      className="min-h-11 shrink-0 rounded-xl border border-ctl px-4 text-[13px] font-bold text-fg-sub hover:text-fg"
    />
  );
}
