"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { SONG_CARD, SONG_CARD_TITLE } from "@/components/song/card-style";
import { SongJacket } from "@/components/SongJacket";
import { useJackets } from "@/lib/jackets";
import { ChartBadge } from "@/components/table/Badges";
import { StageRatePill } from "@/components/table/StageRatePill";
import { difficultyLabel, formatLevel, formatRate, partLabel } from "@/lib/format";
import type { TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import { folderHref } from "@/lib/difficulty-table";
import { windowStart } from "@/lib/tier-progress";
import type { DifficultyType, InstrumentPart } from "@/lib/types";
import { useTranslations } from "next-intl";

/** 서열표에서 들어온 곡 상세 주소. */
export function tableDetailHref(entry: Pick<TableEntryResponse, "songId" | "songDifficultyId">): string {
  return `/songs/${entry.songId}?from=table&chart=${entry.songDifficultyId}`;
}

/** 카드 맨 아래 한 줄 전체를 누르는 자리(`전체 순위 ›`와 같은 모양) */
const CARD_FOOT =
  "-mx-4 -mb-3.5 flex min-h-11 items-center justify-center gap-1 rounded-b-2xl border-t border-row-line text-[13px] font-semibold text-fg hover:bg-table-head";

/** 처음에 보여 줄 줄 수. 나머지는 카드 아래 줄로 이어 본다 */
const PREVIEW_ROWS = 3;

/**
 * 다른 채보는 이 개수까지 접지 않고 모두 보인다.
 * 4개일 때 접으면 한 줄만 숨고, 그 자리를 펼치기 버튼이 차지해 줄어드는 것이 없다.
 */
const OTHER_CHARTS_UNFOLDED = 4;

/** `이 곡의 다른 채보` 한 줄. 서열표에 없는 채보는 내 기록을 알 수 없어 `mine`이 undefined다(기록 없음과 다르다) */
export interface OtherChart {
  id: number;
  part: InstrumentPart;
  difficulty: DifficultyType;
  level: number;
  href: string;
  mine: MyChartRecord | null | undefined;
}

type MyChartRecord = NonNullable<TableEntryResponse["mine"]>;

/**
 * 이 곡의 다른 채보(2026-12-25: 접힘 줄에서 카드로).
 * 4개까지는 모두 보이고, 5개부터 3개만 보인 뒤 나머지를 `N개 모두 보기`로 편다.
 * 채보 칩과 기록 알약은 아래 `같은 난이도의 곡`과 같은 부품이다.
 * 누르면 그 채보로 바꿔 본다(기록을 쌓지 않게 replace).
 */
export function OtherCharts({ charts }: { charts: readonly OtherChart[] }) {
  const t = useTranslations("Song");
  const tChart = useTranslations("Chart");
  const [all, setAll] = useState(false);
  const listId = useId();
  if (charts.length === 0) {
    return null;
  }
  const foldable = charts.length > OTHER_CHARTS_UNFOLDED;
  const shown = all || !foldable ? charts : charts.slice(0, PREVIEW_ROWS);
  // 칩은 칸이 붙어 있어 그대로 읽히면 `GuitarMAS 9.20`처럼 이어진다. 띄어 읽도록 링크 이름을 따로 적는다.
  const chartName = (c: OtherChart) => {
    const chart = `${partLabel(c.part)} ${difficultyLabel(c.difficulty)} ${formatLevel(c.level)}`;
    if (c.mine) {
      return `${chart}, ${tChart("stage", { stage: c.mine.stage })}, ${formatRate(c.mine.rate)}`;
    }
    // 기록을 알 수 없으면(undefined) 채보 이름만 읽는다
    return c.mine === null ? `${chart}, ${t("noRecord")}` : chart;
  };
  return (
    <section aria-label={t("otherCharts")} className={SONG_CARD}>
      <CardHead title={t("otherCharts")} count={charts.length} />
      <ul id={listId}>
        {shown.map((c) => (
          <li key={c.id} className="-mx-4 border-t border-row-line first:border-t-0">
            <Link replace href={c.href} aria-label={chartName(c)} className="flex min-h-[46px] items-center justify-between gap-3 px-4 hover:bg-table-head">
              <ChartBadge part={c.part} difficulty={c.difficulty} level={c.level} />
              {c.mine ? (
                <StageRatePill stage={c.mine.stage} rate={c.mine.rate} />
              ) : c.mine === null ? (
                <span className="text-xs text-fg-dim">{t("noRecord")}</span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
      {foldable ? (
        <button type="button" aria-expanded={all} aria-controls={listId} onClick={() => setAll((value) => !value)} className={`${CARD_FOOT} w-[calc(100%+2rem)]`}>
          {all ? t("showLess") : t("showAllCount", { count: charts.length })}
          <span aria-hidden="true">{all ? "▴" : "▾"}</span>
        </button>
      ) : null}
    </section>
  );
}

/** 카드 제목과 오른쪽 개수 */
function CardHead({ title, count }: { title: string; count: number }) {
  const t = useTranslations("Song");
  return (
    <div className="mb-1 flex items-baseline justify-between gap-2">
      <h2 className={SONG_CARD_TITLE}>{title}</h2>
      <span className="font-num text-xs text-fg-sub">{t("itemCount", { count })}</span>
    </div>
  );
}

/**
 * 같은 난이도의 곡(2026-12-25: 3줄만 보이는 카드로). 지금 보는 채보를 가운데 두고 서열표 순서(레벨 높은 순)의 앞뒤를 보여 준다.
 * 지금 보는 채보는 강조하고(aria-current) `보는 중` 글자를 같이 둔다. 나머지는 `묶음 전체 보기`로 묶음 페이지에서 본다.
 * 미정 묶음은 서열표 화면에서 빠져 갈 곳이 없으므로, 예전처럼 목록 전체를 카드 안에서 스크롤한다.
 */
export function GroupSongList({ group, index, hrefOf = tableDetailHref }: { group: TierGroupResponse; index: number; hrefOf?: (entry: TableEntryResponse) => string }) {
  const t = useTranslations("Song");
  const listRef = useRef<HTMLUListElement>(null);
  const currentRef = useRef<HTMLLIElement>(null);
  const undecided = group.tier === null;
  const start = undecided ? 0 : windowStart(group.entries.length, index, PREVIEW_ROWS);
  const shown = undecided ? group.entries : group.entries.slice(start, start + PREVIEW_ROWS);

  // 스크롤하는 목록(미정)에서만 현재 채보가 가운데쯤 오게 맞춘다. 페이지 전체가 아니라 목록 상자만 움직이려고 scrollTop을 직접 쓴다
  // (scrollIntoView는 페이지 스크롤까지 건드린다).
  useEffect(() => {
    const list = listRef.current;
    const current = currentRef.current;
    if (undecided && list && current) {
      list.scrollTop = Math.max(current.offsetTop - list.clientHeight / 2 + current.clientHeight / 2, 0);
    }
  }, [group, index, undecided]);

  return (
    <section aria-label={t("sameTier")} className={SONG_CARD}>
      <CardHead title={t("sameTier")} count={group.entries.length} />
      <ul ref={listRef} className={`-mx-4 ${undecided ? "relative -mb-3.5 max-h-[22rem] overflow-y-auto rounded-b-2xl" : ""}`}>
        {shown.map((entry, i) => (
          <GroupSongItem key={entry.entryId} entry={entry} href={hrefOf(entry)} current={start + i === index} itemRef={start + i === index ? currentRef : undefined} />
        ))}
      </ul>
      {!undecided ? (
        <Link href={folderHref(group.tier)} className={CARD_FOOT}>
          {t("viewGroup")}
          <span aria-hidden="true">›</span>
        </Link>
      ) : null}
    </section>
  );
}

function GroupSongItem({
  entry,
  href,
  current,
  itemRef,
}: {
  entry: TableEntryResponse;
  href: string;
  current: boolean;
  itemRef?: RefObject<HTMLLIElement | null>;
}) {
  const t = useTranslations();
  const jackets = useJackets();
  return (
    <li ref={itemRef} aria-current={current ? "true" : undefined} className="border-t border-row-line first:border-t-0">
      <Link
        replace
        href={href}
        className={`flex min-h-11 items-center gap-2.5 px-4 py-2.5 hover:bg-table-head ${current ? "bg-table-head" : ""}`}
      >
        {/* 재킷(D54): 같은 난이도의 곡 줄은 32px */}
        {jackets.visible ? <SongJacket url={jackets.urlOf(entry.songId)} title={entry.title} className="size-8 rounded-[7px]" /> : null}
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${jackets.visible ? "text-[13px]" : "text-sm"} ${current ? "font-bold text-fg" : "text-fg"}`}>
            {entry.title}
            {/* 색만으로 구분하지 않도록 현재 곡에는 글자 표시를 같이 둔다 */}
            {current ? <span className="ml-1.5 text-[11px] font-normal text-fg-dim">{t("Song.viewing")}</span> : null}
          </span>
          <span className="mt-0.5 block">
            <ChartBadge part={entry.part} difficulty={entry.difficulty} level={entry.level} />
          </span>
        </span>
        {/* 랭크·달성률(2026-11-01): 서열표 줄과 같은 `[S | 92.93]` 알약. 기록이 없으면 `[– | –]` */}
        <StageRatePill stage={entry.mine?.stage ?? null} rate={entry.mine?.rate} />
      </Link>
    </li>
  );
}
