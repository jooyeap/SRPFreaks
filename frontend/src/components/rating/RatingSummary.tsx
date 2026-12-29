import { BarFill } from "@/components/BarFill";
import { TierBadge } from "@/components/rating/TierBadge";
import { ValueSwap } from "@/components/ValueSwap";
import { formatScore } from "@/lib/format";
import type { PlayerTierResponse, SkillResponse } from "@/lib/api-types";
import { tierProgress } from "@/lib/rating";
import { useTranslations } from "next-intl";

/**
 * 맨 위 레이팅 카드 (DESIGN-UI 5장): 합계, 단일/복합·이중·삼중 소계, 플레이어 티어 칩, 다음 티어까지 진행 막대와 남은 점수.
 * 마지막 티어는 `최고 티어`로 표시한다. 티어 이름은 글자로도 쓰므로 색만으로 구분하지 않는다.
 * Bronze 이상은 카드 테두리가 2px 그라데이션 + 글로우다 (globals.css의 .tier-card).
 * 티어 배지는 TierBadge다: 10,000 이상 4티어(D87)는 검정 금속 칩(알약/육각), 그 아래는 예전 칩.
 */
export function RatingSummary({ skill }: { skill: SkillResponse }) {
  return (
    <RatingSummaryCard
      totalScore={skill.totalScore}
      tier={skill.tier}
      parts={[
        { labelKey: "Rating.labelSingle", score: skill.singleScore },
        { labelKey: "Rating.labelOther", score: skill.otherScore },
      ]}
    />
  );
}

/** 카드의 모양. 지금 시즌(소계 2개)과 다음 시즌 모드(단일에 복합(단일)을 더한 소계, D133)가 함께 쓴다. 값은 모두 서버가 준 것이다. */
export function RatingSummaryCard({
  totalScore,
  tier,
  parts,
}: {
  totalScore: number;
  /** 구간표가 비어 있으면 null(다음 시즌 응답). 배지와 진행 막대를 그리지 않는다 */
  tier: PlayerTierResponse | null;
  parts: readonly { labelKey: "Rating.labelSingle" | "Rating.labelSingles" | "Rating.labelOther"; score: number }[];
}) {
  const t = useTranslations();
  const progress = tier ? tierProgress(totalScore, tier) : null;
  return (
    <section
      aria-label={t("Rating.mine")}
      data-tier={tier?.key}
      className="tier-card flex flex-col gap-3 rounded-2xl bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-fg-dim">{t("Rating.summaryTitle")}</p>
          <ValueSwap as="div" value={totalScore}>
            <p className={`${tier ? "tier-score" : "text-fg"} font-num text-3xl font-bold`}>{formatScore(totalScore)}</p>
          </ValueSwap>
        </div>
        {tier ? <TierBadge tier={tier} /> : null}
      </div>

      <p className="flex flex-wrap gap-x-4 text-sm text-fg-sub">
        {parts.map((part) => (
          <span key={part.labelKey}>{t.rich(part.labelKey, { n: (c) => <span className="font-num text-fg">{c}</span>, score: formatScore(part.score) })}</span>
        ))}
      </p>

      {progress ? (
        <div className="flex flex-col gap-1">
          <div
            role="progressbar"
            aria-label={t("Rating.untilAria", { name: progress.nextDisplayName })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress.ratio * 100)}
            className="h-2 overflow-hidden rounded-full bg-table-head"
          >
            <BarFill as="div" motionKey="rating-tier-bar" className="tier-bar h-full rounded-full" style={{ width: `${progress.ratio * 100}%` }} />
          </div>
          <p className="text-xs text-fg-sub">
            {t.rich("Rating.untilText", { n: (c) => <span className="font-num text-fg">{c}</span>, name: progress.nextDisplayName, score: formatScore(progress.remaining) })}
          </p>
        </div>
      ) : tier ? (
        <p className="text-sm font-semibold text-fg">{t("Rating.topTier")}</p>
      ) : null}
    </section>
  );
}

