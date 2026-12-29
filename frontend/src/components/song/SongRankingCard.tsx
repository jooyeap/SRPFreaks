"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ErrorRetry } from "@/components/ErrorRetry";
import { SONG_CARD, SONG_CARD_TITLE } from "@/components/song/card-style";
import { StageBadge } from "@/components/table/StageBadge";
import { useSeasonMode } from "@/lib/season-mode";
import { fetchSongRanking, myRankOf, rankingRateText, songRankingKeys, SUMMARY_SIZE, type SongRankingItem } from "@/lib/song-ranking";
import type { AchievementStage } from "@/lib/types";

/**
 * 곡 상세의 `곡별 순위` 요약 카드 (D74). 내 기록 카드 아래에 둔다. 로그인한 사용자만 그린다(호출하는 쪽에서 거른다. 서버도 비로그인은 401).
 *
 * 숫자(순위, 인원, 달성률, 단계)는 모두 서버(GET /difficulties/{id}/ranking?size=3)가 계산한 값이고, 여기서는 아무것도 계산하지 않는다.
 * 순위와 인원은 서버가 **공개 유저끼리만** 계산해서 주기 때문에, 화면에는 비공개 유저를 짐작하게 하는 문구를 쓰지 않는다.
 *
 * 상태 (인원 기준이 없어서 1명이어도 보인다, D74 (3)):
 * - 공개 유저가 0명: `아직 순위에 오른 기록이 없습니다`
 * - 순위에 있음: 제목 오른쪽에 `내 순위 N위 / 공개 유저 M명`, 아래에 상위 3줄(내가 그 안이면 그 줄만 강조), 4위 이하면 아래에 내 줄을 따로
 * - 공개인데 이 채보 기록이 없음(me = null): 인원 + 상위 3줄 + 안내 한 줄
 * - 내가 비공개(me.inRanking = false): 상위 3줄은 보이고 내 줄 대신 `공개로 바꾸면 순위에 참여할 수 있습니다` + 설정 링크 (순위는 볼 수 있고 내 줄은 없다, D74 (6))
 *
 * 불러오는 중에는 아무것도 그리지 않는다(틀을 먼저 그리면 카드가 나타났다 사라지며 화면이 흔들린다, 레이팅 보더·같은 티어 카드와 같은 이유).
 * 실패했을 때만 이 카드 안에서 안내와 다시 시도를 보여 준다(곡 상세의 나머지는 그대로 쓸 수 있다).
 * `전체 순위` 링크는 기록한 공개 유저가 1명 이상일 때 맨 아래에 둔다(전체 순위 화면 /songs/{곡 id}/ranking?chart={채보 id}, D74 구현 PR 3번). 0명이면 보여 줄 순위가 없어서 링크도 없다.
 *
 * 개인정보: 서버가 준 값만 보인다. 닉네임은 글자로만 그리고(HTML 해석 없음) userId는 유저 상세 링크에만 쓴다. 이메일·역할은 응답에 없다.
 */
export function SongRankingCard({ songId, chartId, userId }: { songId: number; chartId: number; userId: number }) {
  const t = useTranslations("SongRanking");
  const query = useQuery({
    queryKey: songRankingKeys.summary(userId, chartId),
    queryFn: ({ signal }) => fetchSongRanking(chartId, 0, SUMMARY_SIZE, signal),
    staleTime: 60_000,
  });

  if (query.isPending) {
    return null;
  }
  if (query.isError) {
    return (
      <section aria-label={t("title")} className={`flex flex-col gap-2.5 ${SONG_CARD}`}>
        <h2 className={SONG_CARD_TITLE}>{t("title")}</h2>
        <ErrorRetry onRetry={() => void query.refetch()} retrying={query.isFetching}>
          {t("loadFailed")}
        </ErrorRetry>
      </section>
    );
  }

  const data = query.data;
  const mine = myRankOf(data.me);
  // 내가 상위 3 안에 있으면 그 줄이 이미 강조되므로 아래에 내 줄을 또 그리지 않는다
  const mineInTop = mine !== null && data.items.some((item) => item.isMe);

  return (
    <section aria-label={t("title")} className={`flex flex-col gap-2.5 ${SONG_CARD}`}>
      {/* 좁은 화면이나 큰 숫자에서 한 줄이 모자라면 요약이 통째로 아래 줄로 내려간다(단어 중간에서 꺾이지 않는다) */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h2 className={SONG_CARD_TITLE}>{t("title")}</h2>
        {data.players > 0 ? (
          <p className="whitespace-nowrap font-num text-xs text-fg-dim">
            {mine ? t("cardSummary", { rank: mine.rank, players: data.players }) : t("cardPlayers", { players: data.players })}
          </p>
        ) : null}
      </div>
      {data.players === 0 ? (
        <p className="break-keep text-[13px] text-fg-sub">{t("empty")}</p>
      ) : (
        <>
          <div>
            <ol>
              {data.items.map((item) => (
                <RankRow key={item.userId} item={item} variant="card" />
              ))}
            </ol>
            {mine && !mineInTop ? (
              <div className={`${CARD_ROW} ${CARD_ROW_MINE} border-t`} data-testid="my-ranking-row">
                <span className="min-w-9 shrink-0 font-num font-bold text-fg">{t("rank", { rank: mine.rank })}</span>
                <span className="min-w-0 flex-1 truncate font-bold text-fg">{t("me")}</span>
                <RateAndStage rate={mine.rate} stage={mine.stage} fixed />
              </div>
            ) : null}
          </div>
          {data.me === null ? <p className="text-xs text-fg-dim">{t("noRecord")}</p> : null}
          {data.me !== null && !data.me.inRanking ? (
            <p className="text-xs text-fg-dim">
              {t("notPublic")}{" "}
              <Link href="/settings" className="inline-flex min-h-11 items-center font-semibold text-fg underline underline-offset-2">
                {t("settings")}
              </Link>
            </p>
          ) : null}
          <Link
            href={`/songs/${songId}/ranking?chart=${chartId}`}
            // 카드 안쪽 여백을 되돌려 맨 아래 한 줄 전체를 누를 수 있게 한다
            className={`-mx-4 -mb-3.5 flex min-h-[46px] items-center justify-center rounded-b-2xl border-t border-row-line text-[13px] font-bold text-fg hover:bg-table-head ${
              mine && !mineInTop ? "-mt-2.5" : ""
            }`}
          >
            {t("all")}
            <span aria-hidden="true" className="ml-1">›</span>
          </Link>
        </>
      )}
    </section>
  );
}

/** 요약 카드의 줄: 상자 대신 선으로 나누고, 높이는 누르는 칸 44px에 맞춘다 */
const CARD_ROW = "flex min-h-11 items-center gap-2 border-row-line text-sm";
/** 요약 카드의 내 줄: 카드 안쪽 여백까지 배경을 채운다 */
const CARD_ROW_MINE = "-mx-4 bg-table-head px-4";

/**
 * 순위 한 줄. 곡 상세 요약 카드와 전체 순위 화면(SongRankingView)이 함께 쓴다.
 * `variant="card"`는 요약 카드의 모양이다(선으로 구분, 글자 빛 없음, `1위`).
 * 기본값은 전체 순위 화면의 낮은 줄이다(2026-12-25): 높이 44px, 줄 전체가 유저 화면 링크, 순위는 숫자만, 내 줄은 왼쪽 막대로 강조한다.
 *
 * 줄 전체를 누르게 하는 방법: 링크는 닉네임 하나로 두고 투명한 `::after`를 줄 전체로 편다.
 * 그래서 화면 읽기에서 링크 이름이 닉네임 그대로이고, 순위·달성률은 줄의 글자로 따로 읽힌다.
 */
export function RankRow({ item, variant = "list" }: { item: SongRankingItem; variant?: "list" | "card" }) {
  const t = useTranslations("SongRanking");
  const card = variant === "card";
  // 닉네임 색은 그 유저의 지금 시즌 티어다. 다음 시즌 모드(D133)에서는 색을 뺀다
  const tier = useSeasonMode() ? null : item.tier;
  const rowClass = card
    ? `${CARD_ROW} border-t first:border-t-0 ${item.isMe ? CARD_ROW_MINE : ""}`
    : `relative flex h-11 items-center gap-2.5 border-t border-row-line px-3.5 text-sm first:border-t-0 hover:bg-table-head ${item.isMe ? "bg-table-head" : ""}`;
  const linkClass = card
    ? "min-h-11 underline-offset-2 hover:underline"
    : "h-11 after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2";
  const tierClass = card ? "tier-score tier-score-flat truncate" : "tier-score truncate";
  return (
    <li
      aria-current={item.isMe ? "true" : undefined}
      data-me={item.isMe ? "true" : undefined}
      className={rowClass}
    >
      {card ? (
        <span className="min-w-9 shrink-0 font-num font-bold text-fg">{t("rank", { rank: item.rank })}</span>
      ) : (
        <>
          {item.isMe ? <span aria-hidden="true" data-testid="my-row-bar" className="absolute inset-y-0 left-0 w-[3px] bg-fg" /> : null}
          {/* 화면에는 숫자만, 화면 읽기에는 `1위`로 읽힌다. 세 자리 순위에서도 닉네임 시작 자리가 같다 */}
          <span className={`w-7 shrink-0 font-num text-[15px] font-bold ${item.rank <= 3 || item.isMe ? "text-fg" : "text-fg-sub"}`}>
            <span aria-hidden="true">{item.rank}</span>
            <span className="sr-only">{t("rank", { rank: item.rank })}</span>
          </span>
        </>
      )}
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <Link href={`/players/${item.userId}`} className={`inline-flex min-w-0 items-center font-bold text-fg ${linkClass}`}>
          {/* 말줄임(truncate)은 안쪽 글자 칸에만 둔다: 링크에 overflow:hidden이 있으면 높은 티어의 빛(drop-shadow)이 링크 상자에서 잘려 네모난 얼룩이 된다.
              티어가 있으면 닉네임 글자에 티어 색(globals.css의 data-tier + tier-score, 유저 목록의 총점 글자와 같은 방식). 없으면 기본 글자색.
              색은 장식이다: 순위·달성률·단계가 글자로 있고 티어 이름은 이 줄에 따로 보이지 않으므로 색만으로 전달되는 정보는 없다 */}
          <span data-tier={tier?.key} className={tier ? tierClass : "truncate"}>{item.nickname}</span>
        </Link>
        {/* 내 줄은 색만이 아니라 글자로도 알린다 */}
        {item.isMe ? (
          <span className={`shrink-0 rounded-full border text-[11px] font-bold ${card ? "border-line px-1.5 text-fg-sub" : "border-ctl px-[7px] leading-[18px] text-fg"}`}>{t("me")}</span>
        ) : null}
      </span>
      <RateAndStage rate={item.achievementRate} stage={item.stage} fixed />
    </li>
  );
}

export function RateAndStage({ rate, stage, fixed = false }: { rate: number; stage: AchievementStage | null; fixed?: boolean }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <span className="font-num font-bold text-fg">{rankingRateText(rate)}</span>
      {stage ? <StageBadge stage={stage} size={fixed ? "fixed" : "sm"} /> : null}
    </span>
  );
}
