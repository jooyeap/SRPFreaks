"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { SONG_CARD, SONG_CARD_TITLE } from "@/components/song/card-style";
import { ChartBadge } from "@/components/table/Badges";
import type { TierChangeResponse } from "@/lib/api-types";
import { formatPlayedDate } from "@/lib/format";
import { asMergedChange, changeMark, fetchNextSeasonChangesOfSong, nextSeasonChangeKeys } from "@/lib/next-season-changes";
import { newsChangeTexts } from "@/lib/tier-change-texts";

/**
 * 곡 상세 `서열표` 탭의 `다음 시즌 변경`(D135, 시안 최종-1의 3번). 다음 시즌 모드에서만 변경 이력 위에 놓인다.
 * 이 곡에 바뀔 예정인 채보가 없으면 그리지 않는다. 못 받아도 곡 상세의 나머지는 그대로 쓸 수 있어 조용히 뺀다.
 */
export function NextSeasonChangeCard({ viewerId, songId }: { viewerId: number; songId: number }) {
  const t = useTranslations("NextSeasonChanges");
  const query = useQuery({
    queryKey: nextSeasonChangeKeys.song(viewerId, songId),
    queryFn: ({ signal }) => fetchNextSeasonChangesOfSong(songId, signal),
  });
  const rows = query.data?.content ?? [];
  if (rows.length === 0) return null;
  return (
    <section aria-label={t("cardTitle")} className={`flex flex-col gap-1.5 ${SONG_CARD}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className={SONG_CARD_TITLE}>{t("cardTitle")}</h2>
        {/* 채보가 하나면 표시를 제목 줄에 두고(시안), 여럿이면 어느 채보의 것인지 알 수 있게 줄마다 둔다 */}
        {rows.length === 1 ? <Mark row={rows[0]} /> : null}
      </div>
      <ul className="flex flex-col divide-y divide-row-line">
        {rows.map((row) => (
          <Line key={row.songDifficultyId} row={row} withMark={rows.length > 1} />
        ))}
      </ul>
    </section>
  );
}

function Mark({ row }: { row: TierChangeResponse }) {
  const t = useTranslations();
  const mark = changeMark(row, t);
  return (
    <span className="shrink-0 rounded border border-ctl px-1 text-[10px] font-bold leading-4 text-fg-sub">
      <span aria-hidden="true">{mark.text}</span>
      <span className="sr-only">{mark.label}</span>
    </span>
  );
}

function Line({ row, withMark }: { row: TierChangeResponse; withMark: boolean }) {
  const t = useTranslations();
  return (
    <li className="flex flex-wrap items-start gap-2 py-1.5 text-[13px]">
      <div className="flex flex-col gap-1">
        <time dateTime={row.changedAt} className="font-num text-xs text-fg-dim">
          {formatPlayedDate(row.changedAt)}
        </time>
        <span className="flex items-center gap-1.5">
          <ChartBadge part={row.part} difficulty={row.difficulty} level={row.level} compact />
          {withMark ? <Mark row={row} /> : null}
        </span>
      </div>
      <div className="ml-auto text-right font-semibold leading-5 text-fg">
        {newsChangeTexts(asMergedChange(row), t).map((text) => (
          <p key={text} className="whitespace-nowrap">
            {text}
          </p>
        ))}
      </div>
    </li>
  );
}
