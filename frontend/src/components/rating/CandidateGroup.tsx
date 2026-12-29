import { useTranslations } from "next-intl";
import { RatingEntryCard } from "@/components/rating/RatingEntryCard";
import type { SkillEntryResponse } from "@/lib/api-types";
import { formatScore } from "@/lib/format";

/**
 * 후보곡 한 그룹(접지 않고 바로 최대 10곡). 제목의 순위 범위는 서버가 준 곡의 rank(그룹 안 전체 순위)에서 읽는다(16–25 / 26–35를 코드에 쓰지 않는다).
 * 레이팅 보더(entryLine)이 없으면 그 그룹의 레이팅 목록이 아직 다 차지 않은 것이라 후보곡이 없다.
 */
export function CandidateGroup<T extends Omit<SkillEntryResponse, "value">>({
  title: plainTitle,
  rangeKey,
  group,
  chartCount,
}: {
  title: string;
  /** 순위 범위가 들어간 제목 */
  rangeKey: "Rating.candidatesSingle" | "Season.candidatesCompositeSingle" | "Rating.candidatesOther";
  group: { entryLine: number | null; items: readonly { entry: T; gapToEntry: number }[] };
  /** 점수 색의 기준 곡 수. 생략하면 지금 시즌(40) */
  chartCount?: number;
}) {
  const t = useTranslations();
  const ranks = group.items.map((item) => item.entry.rank);
  const range = ranks.length > 0 ? { from: Math.min(...ranks), to: Math.max(...ranks) } : null;
  const title = range ? t(rangeKey, range) : plainTitle;
  return (
    <section aria-label={plainTitle} className="flex flex-col gap-2">
      <h3 className="font-num text-[15px] font-bold text-fg">{title}</h3>
      {group.entryLine === null ? (
        <p className="text-sm text-fg-sub">{t("Rating.candidatesNotFull")}</p>
      ) : group.items.length === 0 ? (
        <p className="text-sm text-fg-sub">{t("Rating.candidatesNone")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {group.items.map(({ entry, gapToEntry }) => (
            <RatingEntryCard
              key={entry.songDifficultyId}
              entry={entry}
              chartCount={chartCount}
              leading={
                <span className="font-num w-5 shrink-0 text-center text-xs font-bold text-fg-dim">
                  <span aria-hidden="true">{entry.rank}</span>
                  <span className="sr-only">{t("Rating.candidateRankAria", { rank: entry.rank })}</span>
                </span>
              }
              footer={
                // 보더까지 남은 점수: 자리가 모자라면(일본어 360px, 큰 점수) 띄어쓴 곳에서만 두 줄로 꺾인다(break-keep). 숫자와 단위는 떨어지지 않는다
                <p className="font-num break-keep pr-1 text-right text-[10px] max-[359px]:max-w-[74px] leading-3 text-fg-dim">{t("Rating.candidatesGap", { gap: formatScore(gapToEntry) })}</p>
              }
            />
          ))}
        </ul>
      )}
    </section>
  );
}
