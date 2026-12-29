import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { RatingEntryCard } from "@/components/rating/RatingEntryCard";
import type { SkillEntryResponse } from "@/lib/api-types";
import { formatScore } from "@/lib/format";

/** 레이팅 목록의 한 구역: 제목 · `?` · 곡 수/정원 · 합산과 곡 카드들. 지금 시즌(2구역)과 다음 시즌 모드(3구역, D133)가 함께 쓴다. */
export function RatingGroup<T extends Omit<SkillEntryResponse, "value">>({
  title,
  help,
  entries,
  limit,
  score,
  emptyText,
  chartCount,
  onDeleteEntry,
}: {
  title: string;
  /** 제목 옆 `?` 도움말. 맞는 설명이 없는 구역은 비운다 */
  help?: ReactNode;
  entries: readonly T[];
  limit: number;
  /** 이 구역 채보의 점수 합계 (서버가 계산한 값) */
  score: number;
  emptyText: string;
  /** 점수 색의 기준 곡 수. 생략하면 지금 시즌(40) */
  chartCount?: number;
  onDeleteEntry?: (entry: T) => void;
}) {
  const t = useTranslations();
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-num text-[17px] font-bold text-fg">
          {title}{" "}
          {help}{" "}
          <span className="font-num text-sm font-normal text-fg-sub">
            {entries.length}/{limit}
          </span>
        </h2>
        {/* 구역 합산: 위 요약 카드의 소계와 같은 값이다 */}
        <p className="shrink-0 text-xs text-fg-dim">
          {t.rich("Rating.sectionSum", { n: (c) => <span className="font-num text-sm font-semibold text-fg">{c}</span>, score: formatScore(score) })}
        </p>
      </div>
      {entries.length === 0 ? (
        <p className="text-sm text-fg-sub">{emptyText}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {entries.map((entry) => (
            <RatingEntryCard key={entry.songDifficultyId} entry={entry} onDelete={onDeleteEntry} chartCount={chartCount} />
          ))}
        </ul>
      )}
    </section>
  );
}
