"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { SongJacket } from "@/components/SongJacket";
import { tableDetailHref } from "@/components/song/TableContext";
import { ChartBadge } from "@/components/table/Badges";
import { difficultyLabel, formatLevel, formatPlayedDate, partLabel } from "@/lib/format";
import { useJackets } from "@/lib/jackets";
import { metaText, newsChangeTexts } from "@/lib/tier-change-texts";
import type { MergedTierChange } from "@/lib/tier-changes";

/**
 * 서열표 변경 한 줄(홈 `새소식`과 공지사항 `서열표 변경` 탭 공용).
 * 재킷 · `속성 | 추천` · 곡명 · 채보 칩, 오른쪽에 `변경`/`추가` 표시와 바뀐 값.
 *
 * 왜 두 층으로 나눴는지: 좁은 화면에서 바뀐 값이 채보 칩·곡명을 덮지 않게 하려는 것이다.
 *  - 위층은 `속성 | 추천`과 `변경`/`추가` 표시(날짜)다.
 *  - 아래층은 (곡명 + 칩)과 바뀐 값이고, 둘이 나란히 못 서면 flex-wrap이 바뀐 값을 칩 아래로 내린다.
 *  - 곡명은 `w-0 min-w-full`이라 폭 계산에서 빠진다. 그래서 곡명이 길어도 내려가지 않고 `…`로 줄며, 기준은 칩의 실제 폭이다.
 *
 * 바꾼 사람은 서버가 주지 않고 여기서도 쓰지 않는다(D45·D58).
 */
export function TierChangeRow({
  item,
  showDate = false,
  mark,
  className = "",
}: {
  item: MergedTierChange;
  /** 줄에 `MM-DD`를 쓸지. 날짜 제목 아래에 놓이는 화면(공지사항)은 쓰지 않는다 */
  showDate?: boolean;
  /** `변경`/`추가` 대신 보일 표시와 읽어 줄 글(다음 시즌 변경, D135). 없으면 전과 같다 */
  mark?: { text: string; label: string };
  /** 카드 안쪽 여백처럼 화면마다 다른 것만 받는다 */
  className?: string;
}) {
  const t = useTranslations();
  const jackets = useJackets();
  const row = item.latest;
  const meta = metaText(row, t);
  const texts = newsChangeTexts(item, t);
  const kind = item.created ? t("Home.newsKindAdded") : t("Home.newsKindChanged");
  const date = showDate ? formatPlayedDate(row.changedAt).slice(5) : null;
  // 읽는 순서는 곡명부터. 화면 순서대로 읽으면 표시가 곡명보다 먼저 나오고 재킷의 대체 글자까지 곡명이 두 번 읽힌다
  const label = [
    row.title,
    `${partLabel(row.part)} ${difficultyLabel(row.difficulty)} ${formatLevel(row.level)}`,
    meta,
    mark?.label ?? kind,
    date,
    ...texts,
  ]
    .filter((part) => part !== null)
    .join(", ");
  const title = <span className="block w-0 min-w-full truncate text-sm text-fg">{row.title}</span>;

  return (
    <Link href={tableDetailHref(row)} aria-label={label} className={`motion-press flex items-start gap-2.5 py-2 hover:bg-table-head ${className}`}>
      {jackets.visible ? <SongJacket url={jackets.urlOf(row.songId)} title={row.title} className="size-12 rounded-[10px]" /> : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-start gap-2.5">
          <span className="min-w-0 flex-1">{meta ? <span className="block truncate text-[10px] font-bold text-fg-dim">{meta}</span> : title}</span>
          {/* 표시가 `속성 | 추천`보다 3px 높아, 그만큼 아래로 삐져나오게 해서 곡명 위치를 밀지 않는다 */}
          <span className={`flex shrink-0 items-center gap-1.5 ${meta ? "-mb-[3px]" : ""}`}>
            <span className="rounded border border-ctl px-1 text-[10px] font-bold leading-4 text-fg-sub">{mark?.text ?? kind}</span>
            {date ? (
              <time dateTime={row.changedAt} className="font-num text-[11px] text-fg-dim">
                {date}
              </time>
            ) : null}
          </span>
        </span>
        <span className="flex flex-wrap items-start gap-x-2.5 gap-y-1">
          <span className="flex flex-auto flex-col gap-0.5">
            {meta ? title : null}
            <span>
              <ChartBadge part={row.part} difficulty={row.difficulty} level={row.level} compact />
            </span>
          </span>
          {/* 표시와 바뀐 값 사이는 2px. 위층에 글자가 무엇이 오든(meta 15px·곡명 20px) 같은 자리에 놓이게 맞춘다 */}
          {texts.length > 0 ? (
            <span className={`ml-auto flex flex-col items-end gap-0.5 break-keep text-right ${meta ? "mt-[3px]" : "-mt-0.5"}`}>
              {texts.map((text) => (
                <span key={text} className="text-[11px] leading-snug text-fg">
                  {text}
                </span>
              ))}
            </span>
          ) : null}
        </span>
      </span>
    </Link>
  );
}
