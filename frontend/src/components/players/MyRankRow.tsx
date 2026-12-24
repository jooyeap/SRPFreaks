import { TierChip } from "@/components/rating/TierChip";
import { formatScore } from "@/lib/format";
import type { PlayerSummaryResponse } from "@/lib/api-types";
import { useTranslations } from "next-intl";

/**
 * 유저 목록 맨 위의 `내 순위` 한 줄(D26 개정 2026-12-24). 누르면 목록이 내가 있는 쪽으로 간다.
 * 목록의 줄(PlayerRow)과 칸 배치가 같지만 링크가 아니라 버튼이다: 화면을 옮기지 않고 같은 목록 안에서 이동하기 때문이다.
 */
export function MyRankRow({ player, onSelect }: { player: PlayerSummaryResponse; onSelect: () => void }) {
  const t = useTranslations("Players");
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex w-full items-center gap-3 rounded-2xl border border-ctl bg-card px-4 py-2.5 text-left hover:bg-table-head sm:gap-5 sm:py-3.5"
    >
      <span className="w-8 shrink-0 text-center font-num text-base font-semibold text-fg-dim">{player.rank}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold text-fg">{t("myRank")}</span>
        <TierChip tier={player.tier} className="mt-1" />
      </span>
      <span className="shrink-0 text-right">
        <span className="sr-only text-[11px] text-fg-dim sm:not-sr-only sm:block">{t("totalScore")}</span>
        <span data-tier={player.tier.key} className="tier-score font-num text-lg font-bold">
          {formatScore(player.totalScore)}
        </span>
      </span>
      <span aria-hidden="true" className="shrink-0 text-lg leading-none text-fg-dim">
        ›
      </span>
      <span className="sr-only">{t("goMyRow")}</span>
    </button>
  );
}
