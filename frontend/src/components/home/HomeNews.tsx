"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { NewBadge } from "@/components/NewBadge";
import { SongJacket } from "@/components/SongJacket";
import { tableDetailHref } from "@/components/song/TableContext";
import { ChartBadge } from "@/components/table/Badges";
import type { TierChangeResponse } from "@/lib/api-types";
import { patternLabel, recommendLabel } from "@/lib/chart-labels";
import { EMPTY_MARK, formatPlayedDate } from "@/lib/format";
import { useJackets } from "@/lib/jackets";
import { fetchNotices, noticeKeys } from "@/lib/notices";
import { ratingConstant } from "@/lib/rating-guide";
import { fetchTierChanges, recentMergedChanges, RECENT_CHANGES_FETCH_SIZE, tierChangeKeys, type MergedTierChange } from "@/lib/tier-changes";
import type { Translator } from "@/i18n/translator";

/** 홈에서 한 번에 펼쳐 보여 주는 줄 수 */
export const NEWS_SHOWN = 3;
/** 새 공지를 세려고 받는 공지 수(최신순). 7일 안에 이보다 많이 올라오는 일은 드물다 */
const NOTICE_FETCH_SIZE = 10;

/** 이 일수 안에 올라온 공지만 "새 공지"로 보고 홈에 보인다(2026-11-02). 읽음 표시를 저장하지 않으므로 날짜로만 정한다 */
export const NEW_NOTICE_DAYS = 7;

/** 공지가 새 공지인지: 올린 지 NEW_NOTICE_DAYS일 이내. now는 테스트에서 시각을 고정하려고 받는다. */
export function isNewNotice(createdAt: string, now: number = Date.now()): boolean {
  const age = now - new Date(createdAt).getTime();
  return age <= NEW_NOTICE_DAYS * 24 * 60 * 60 * 1000;
}

type NewsTab = "notices" | "changes";

/** 화면 점수의 바탕이 되는 레이팅상수(R). 서버가 변경 이력에 주지 않으므로 기준 난이도에서 같은 공식(rating-guide)으로 구한다 */
function constantText(tier: number | null): string {
  return tier === null ? EMPTY_MARK : ratingConstant(Math.round(tier * 10)).toFixed(2);
}

/**
 * 한 줄(같은 날 같은 채보를 묶은 것)이 말하는 변경 내용(시안 개선 B): `기준 5.8 → 5.7`, `상수 13.00 → 12.00`, `속성 단일 → 복합(단일)`.
 * 흐름이 둘 이상인 항목만 `전 → 후`로 쓰고(그날 여러 번 바뀌면 `5.1 → 5.2 → 5.1`), 추가된 채보는 `기준 5.7`, `속성 복합`처럼 값만 쓴다
 * (추가에는 상수·추천을 따로 쓰지 않는다: 추천은 위쪽 `속성 | 추천` 줄에 이미 있다).
 * 사용자 본인의 기록(랭크·달성률)은 넣지 않는다.
 */
export function newsChangeTexts(item: MergedTierChange, t: Translator): string[] {
  const flow = <T,>(chain: readonly T[], label: (v: T) => string) => chain.map(label).join("\u00A0→\u00A0");
  const tier = (v: number | null) => (v === null ? EMPTY_MARK : v.toFixed(1));
  const pattern = (v: string | null) => (v === null ? EMPTY_MARK : patternLabel(v, t));
  const recommend = (v: string | null) => (v === null ? EMPTY_MARK : recommendLabel(v, t));
  const texts: string[] = [];
  if (item.created) {
    const lastTier = item.tiers[item.tiers.length - 1];
    const lastPattern = item.patterns[item.patterns.length - 1];
    if (lastTier !== null) {
      texts.push(t("Home.newsTierValue", { value: tier(lastTier) }));
    }
    if (lastPattern !== null) {
      texts.push(t("Home.newsPatternValue", { value: pattern(lastPattern) }));
    }
    return texts;
  }
  if (item.tiers.length > 1) {
    texts.push(t("Home.newsTierChange", { change: flow(item.tiers, tier) }));
    texts.push(t("Home.newsConstantChange", { change: flow(item.tiers, constantText) }));
  }
  if (item.patterns.length > 1) {
    texts.push(t("Home.newsPatternChange", { change: flow(item.patterns, pattern) }));
  }
  if (item.recommends.length > 1) {
    texts.push(t("Home.newsRecommendChange", { change: flow(item.recommends, recommend) }));
  }
  return texts;
}

/** 줄 위쪽의 `속성 | 추천 상`(바뀐 뒤의 값). 값이 없으면 그 칸은 쓰지 않는다 */
function metaText(row: TierChangeResponse, t: Translator): string | null {
  const parts = [
    row.afterPattern ? patternLabel(row.afterPattern, t) : null,
    row.afterRecommend ? t("TierHistory.recommendValue", { value: recommendLabel(row.afterRecommend, t) }) : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" | ") : null;
}

/** 서울 날짜 `YYYY-MM-DD`에서 `MM-DD`만 */
function monthDay(iso: string): string {
  return formatPlayedDate(iso).slice(5);
}

/**
 * 홈의 새소식(시안 개선 B). 접힌 한 줄 `새소식 공지 N · 서열표 변경 N ▾`을 누르면 같은 카드 안에서 아래로 펼쳐진다.
 * 펼침: 제목 + `접기`, 탭(`공지 | 서열표 변경`, 탭마다 개수), 본문 3줄, 아래 `N건 중 3건 · 전체 보기`.
 *  - 공지 = 올린 지 7일 이내인 것(예전 홈 공지 구역의 규칙 그대로). 서열표 변경 = 최근 7일 안의 변경(같은 날 같은 채보는 한 줄).
 *  - 둘 다 비어 있으면(불러오는 중 포함) 자리를 차지하지 않는다. 읽음 표시는 저장하지 않으므로 점은 항상 같다(색 없이 모양만).
 *  - 서열표 변경은 바꾼 사람을 내보내지 않는 공개 목록(D45·D58)을 그대로 쓰고, 내 기록은 읽지 않는다.
 */
export function HomeNews({ viewerId }: { viewerId: number }) {
  const t = useTranslations();
  const jackets = useJackets();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<NewsTab | null>(null);
  const notices = useQuery({
    queryKey: noticeKeys.list(viewerId, 0, NOTICE_FETCH_SIZE),
    queryFn: ({ signal }) => fetchNotices(0, NOTICE_FETCH_SIZE, signal),
  });
  const changes = useQuery({
    queryKey: tierChangeKeys.recent,
    queryFn: ({ signal }) => fetchTierChanges(0, signal, RECENT_CHANGES_FETCH_SIZE),
  });
  const newNotices = useMemo(() => (notices.data?.content ?? []).filter((notice) => isNewNotice(notice.createdAt)), [notices.data]);
  const merged = useMemo(() => recentMergedChanges(changes.data?.content ?? []), [changes.data]);

  const noticeCount = newNotices.length;
  const changeCount = merged.length;
  const settled = !notices.isPending && !changes.isPending;
  // 불러오는 중이거나 보여 줄 것이 하나도 없으면(오류도 아니면) 그리지 않는다. 없을 수 있는 칸이라 깜빡이지 않게 한다
  if (!settled || (noticeCount === 0 && changeCount === 0 && !notices.isError && !changes.isError)) {
    return null;
  }

  // 처음 열 때의 탭: 새 공지가 있으면 공지, 없으면 서열표 변경
  const tab: NewsTab = picked ?? (noticeCount > 0 || changeCount === 0 ? "notices" : "changes");
  const summary = t("Home.newsSummary", { notices: noticeCount, changes: changeCount });
  const tabs: readonly { value: NewsTab; label: string; count: number }[] = [
    { value: "notices", label: t("Home.newsTabNotices"), count: noticeCount },
    { value: "changes", label: t("Home.newsTabChanges"), count: changeCount },
  ];
  const total = tab === "notices" ? noticeCount : changeCount;

  return (
    <section aria-label={t("Home.newsAria")} className="rounded-2xl border border-line bg-card">
      {open ? (
        <div className="flex min-h-11 items-center justify-between gap-3 px-4 pt-1">
          <h2 className="text-[15px] font-bold text-fg">{t("Home.newsTitle")}</h2>
          <button
            type="button"
            aria-expanded
            onClick={() => setOpen(false)}
            className="inline-flex min-h-11 items-center text-xs text-fg-sub hover:text-fg"
          >
            {t("Home.newsCollapse")} ▴
          </button>
        </div>
      ) : (
        <button
          type="button"
          aria-expanded={false}
          aria-label={`${t("Home.newsTitle")} ${summary}`}
          onClick={() => setOpen(true)}
          className="flex min-h-11 w-full items-center gap-2.5 px-4 text-left hover:bg-table-head"
        >
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-chip-on-bg" />
          <span className="min-w-0 flex-1 truncate text-[13px] text-fg">
            <b className="font-bold">{t("Home.newsTitle")}</b> <span className="text-fg-sub">{summary}</span>
          </span>
          <span aria-hidden className="shrink-0 text-xs text-fg-sub">
            ▾
          </span>
        </button>
      )}

      {open ? (
        <div className="flex flex-col gap-2 px-4 pb-3">
          <div role="tablist" aria-label={t("Home.newsTabsAria")} className="flex gap-1 rounded-xl border border-line bg-table-head p-1">
            {tabs.map((item) => {
              const selected = tab === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  role="tab"
                  id={`home-news-tab-${item.value}`}
                  aria-selected={selected}
                  aria-controls="home-news-panel"
                  onClick={() => setPicked(item.value)}
                  className={`min-h-11 flex-1 rounded-lg px-2 text-[13px] font-bold ${selected ? "bg-chip-on-bg text-chip-on-fg" : "text-fg-sub hover:text-fg"}`}
                >
                  <span className="whitespace-nowrap">{item.label} <span className="font-num">{item.count}</span></span>
                </button>
              );
            })}
          </div>

          <div role="tabpanel" id="home-news-panel" aria-labelledby={`home-news-tab-${tab}`}>
            {tab === "notices" ? (
              notices.isError ? (
                <p className="py-2 text-sm text-fg-sub">{t("Home.noticesLoadFailed")}</p>
              ) : (
                <ul>
                  {newNotices.slice(0, NEWS_SHOWN).map((notice) => (
                    <li key={notice.id} className="border-t border-row-line first:border-t-0">
                      <Link href={`/notices/${notice.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2 hover:bg-table-head">
                        <span className="flex min-w-0 items-center gap-2">
                          <NewBadge />
                          <span className="truncate text-sm font-semibold text-fg">{notice.title}</span>
                        </span>
                        <time dateTime={notice.createdAt} className="shrink-0 font-num text-xs text-fg-dim">
                          {monthDay(notice.createdAt)}
                        </time>
                      </Link>
                    </li>
                  ))}
                </ul>
              )
            ) : changes.isError ? (
              <p className="py-2 text-sm text-fg-sub">{t("TierHistory.feedLoadFailed")}</p>
            ) : (
              <ul>
                {merged.slice(0, NEWS_SHOWN).map((item) => {
                  const row = item.latest;
                  const meta = metaText(row, t);
                  return (
                    <li key={row.songDifficultyId + ":" + row.changedAt} className="border-t border-row-line first:border-t-0">
                      <Link href={tableDetailHref(row)} className="motion-press flex items-start gap-2.5 py-2 hover:bg-table-head">
                        <SongJacket url={jackets.visible ? jackets.urlOf(row.songId) : null} title={row.title} className="size-12 rounded-[10px]" />
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          {meta ? <span className="truncate text-[10px] font-bold text-fg-dim">{meta}</span> : null}
                          <span className="truncate text-sm text-fg">{row.title}</span>
                          <span>
                            <ChartBadge part={row.part} difficulty={row.difficulty} level={row.level} compact />
                          </span>
                        </span>
                        <span className="flex max-w-[50%] shrink-0 flex-col items-end gap-0.5 text-right">
                          <span className="flex items-center gap-1.5">
                            <span className="rounded border border-ctl px-1 text-[10px] font-bold leading-4 text-fg-sub">
                              {item.created ? t("Home.newsKindAdded") : t("Home.newsKindChanged")}
                            </span>
                            <time dateTime={row.changedAt} className="font-num text-[11px] text-fg-dim">
                              {monthDay(row.changedAt)}
                            </time>
                          </span>
                          {newsChangeTexts(item, t).map((text) => (
                            <span key={text} className="text-[11px] leading-snug text-fg">
                              {text}
                            </span>
                          ))}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex min-h-11 items-center justify-between gap-3 border-t border-row-line pt-1 text-xs text-fg-sub">
            <span className="whitespace-nowrap">{t("Home.newsFooterCount", { total, shown: Math.min(total, NEWS_SHOWN) })}</span>
            <Link href={tab === "notices" ? "/notices" : "/notices#tier-changes"} className="inline-flex min-h-11 items-center whitespace-nowrap hover:text-fg">
              {t("Common.viewAll")} ›
            </Link>
          </div>
        </div>
      ) : null}
    </section>
  );
}
