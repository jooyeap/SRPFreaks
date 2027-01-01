"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import { formatTier } from "@/lib/format";
import { nextSeasonHref } from "@/lib/next-season";

/**
 * 다음 시즌 모드의 서열표 줄에 붙는 칩(D135, 시안 최종-1의 2번): 난이도가 바뀌면 `5.8 → 5.7`,
 * 아니면 `속성 변경` > `추천 변경` > `반영 변경` 가운데 하나.
 * 지금 시즌의 서열표에는 now가 없어 아무것도 그리지 않는다.
 */
export function SeasonChangeChip({ entry, tier }: { entry: TableEntryResponse; tier: number | null }) {
  const t = useTranslations();
  if (!entry.now) return null;
  const { now } = entry;
  const moved = now.tier !== tier;
  const kind = now.pattern !== entry.pattern ? "patternChip" : now.recommend !== entry.recommend ? "recommendChip" : "ratingChip";
  return (
    <span className="shrink-0 whitespace-nowrap rounded-full border border-check-line bg-check-bg px-1.5 text-[10px] font-bold leading-4 text-check-fg">
      {moved ? <span className="font-num">{`${formatTier(now.tier, t)} → ${formatTier(tier, t)}`}</span> : t(`NextSeasonChanges.${kind}`)}
    </span>
  );
}

/** 폴더 위의 띠: 다음 시즌에 이 난이도로 들어오고 나가는 채보 수. 0인 쪽은 말하지 않고, 둘 다 0이면 띠가 없다. */
export function SeasonMovesBar({ group }: { group: TierGroupResponse }) {
  const t = useTranslations("NextSeasonChanges");
  const { incoming, outgoing } = group.seasonMoves ?? { incoming: 0, outgoing: 0 };
  if (incoming === 0 && outgoing === 0) return null;
  const n = (chunks: ReactNode) => <b className="font-num">{chunks}</b>;
  return (
    <Link
      href={nextSeasonHref({ view: "changes" })}
      className="motion-press flex min-h-11 items-center justify-between gap-2 rounded-xl border border-check-line bg-check-bg px-3 py-1.5 text-[13px] text-fg"
    >
      <span className="break-keep">
        {incoming > 0 && outgoing > 0
          ? t.rich("movesBoth", { incoming, outgoing, n })
          : incoming > 0
            ? t.rich("movesIn", { incoming, n })
            : t.rich("movesOut", { outgoing, n })}
      </span>
      <span className="shrink-0 font-bold text-check-fg">
        {t("movesView")} <span aria-hidden="true">›</span>
      </span>
    </Link>
  );
}
