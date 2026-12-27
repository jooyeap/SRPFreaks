"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Fragment } from "react";
import { ErrorRetry } from "@/components/ErrorRetry";
import { SONG_CARD, SONG_CARD_TITLE } from "@/components/song/card-style";
import type { TierHistoryResponse } from "@/lib/api-types";
import { patternLabel, recommendLabel } from "@/lib/chart-labels";
import { difficultyLabel, EMPTY_MARK, formatPlayedDate, formatTier, partLabel } from "@/lib/format";
import { fetchTierHistory, patternChanged, recommendChanged, tierChanged, tierHistoryKeys } from "@/lib/tier-history";
import type { Translator } from "@/i18n/translator";

/** 이력 한 건의 변경 내용(예: `기준 9.5 → 9.6`, `속성 단일 → 복합`). 바뀐 항목만 기준 → 속성 → 추천 순서로 나온다. */
function changeTexts(row: TierHistoryResponse, t: Translator): string[] {
  const pattern = (value: string | null) => (value === null ? EMPTY_MARK : patternLabel(value, t));
  const recommend = (value: string | null) => (value === null ? EMPTY_MARK : recommendLabel(value, t));
  if (row.created) {
    // 서열표에 새로 올라온 줄: 그때 정해진 값을 보여 준다
    return [
      t("TierHistory.tierValue", { value: formatTier(row.afterTier, t) }),
      t("TierHistory.patternValue", { value: pattern(row.afterPattern) }),
      t("TierHistory.recommendValue", { value: recommend(row.afterRecommend) }),
    ];
  }
  const texts: string[] = [];
  if (tierChanged(row)) {
    texts.push(t("TierHistory.tierChange", { from: formatTier(row.beforeTier, t), to: formatTier(row.afterTier, t) }));
  }
  if (patternChanged(row)) {
    texts.push(t("TierHistory.patternChange", { from: pattern(row.beforePattern), to: pattern(row.afterPattern) }));
  }
  if (recommendChanged(row)) {
    texts.push(t("TierHistory.recommendChange", { from: recommend(row.beforeRecommend), to: recommend(row.afterRecommend) }));
  }
  return texts;
}

/**
 * 이력 한 건의 오른쪽 글자(2026-12-27).
 * 예전에는 모두 한 문장으로 이어 `추천 중 → / 상`처럼 값 하나만 다음 줄로 떨어졌다.
 * 바뀐 항목은 한 줄에 하나씩 쓴다. 문단이 나뉘어 화면 읽기도 항목마다 끊어 읽는다.
 * 새로 추가된 채보는 값이 짧아 한 줄로 잇고, 자리가 모자라면 `·` 뒤에서만 줄을 바꾼다.
 */
function ChangeLines({ row }: { row: TierHistoryResponse }) {
  const t = useTranslations();
  const texts = changeTexts(row, t);
  return (
    <div className="ml-auto text-right font-semibold leading-5 text-fg">
      {row.created ? (
        <p>
          {texts.map((text, i) => (
            <Fragment key={text}>
              {i > 0 ? " " : null}
              <span className="whitespace-nowrap">{i < texts.length - 1 ? `${text} ·` : text}</span>
            </Fragment>
          ))}
        </p>
      ) : (
        texts.map((text) => (
          <p key={text} className="whitespace-nowrap">
            {text}
          </p>
        ))
      )}
    </div>
  );
}

/**
 * 곡 상세 `서열표`(곡 목록에서 왔으면 `정보`) 탭의 "서열표 변경 이력" (D45). 왼쪽은 날짜·채보, 오른쪽은 바뀐 항목마다 한 줄이고(2026-12-27) 옆에 자리가 없으면 바뀐 내용 전체가 아래로 내려간다. 서열표의 기준 난이도·속성·추천(2026-11-01부터)을 운영자가 고친 기록을 최신순으로 보여 준다.
 * 누가 바꿨는지는 서버가 내려 주지 않는다. 로그인 없이 보이는 화면이라 비로그인 방문자도 부른다(공개 읽기 경로).
 * 이력을 못 받아도 곡 상세의 나머지는 그대로 쓸 수 있도록 이 구역 안에서만 오류를 보여 준다.
 */
export function TierHistorySection({ songId }: { songId: number }) {
  const t = useTranslations();
  const history = useInfiniteQuery({
    queryKey: tierHistoryKeys.song(songId),
    queryFn: ({ pageParam, signal }) => fetchTierHistory(songId, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
  });
  const rows = history.data?.pages.flatMap((page) => page.content) ?? [];
  const total = history.data?.pages[0]?.totalElements ?? 0;

  return (
    <section aria-label={t("TierHistory.title")} className={`flex flex-col gap-1.5 ${SONG_CARD}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className={SONG_CARD_TITLE}>{t("TierHistory.title")}</h2>
        {total > 0 ? <span className="font-num text-xs text-fg-sub">{t("TierHistory.count", { count: total })}</span> : null}
      </div>
      {history.isPending ? (
        <p className="text-sm text-fg-sub">{t("Common.loading")}</p>
      ) : history.isError ? (
        <ErrorRetry onRetry={() => void history.refetch()} retrying={history.isFetching}>
          {t("TierHistory.loadFailed")}
        </ErrorRetry>
      ) : rows.length === 0 ? (
        <p className="break-keep text-sm text-fg-sub">{t("TierHistory.empty")}</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-row-line">
            {rows.map((row, index) => (
              <li key={`${row.changedAt}-${row.songDifficultyId}-${index}`} className="flex min-h-9 flex-wrap content-center items-start justify-between gap-x-3 gap-y-1 py-1.5 text-[13px]">
                <div className="flex min-h-5 flex-wrap items-center gap-x-2 text-xs text-fg-sub">
                  <time dateTime={row.changedAt} className="font-num">
                    {formatPlayedDate(row.changedAt)}
                  </time>
                  <span>
                    {partLabel(row.part)} {difficultyLabel(row.difficulty)}
                  </span>
                  {row.created ? <span className="rounded-md border border-ctl px-1.5">{t("TierHistory.added")}</span> : null}
                </div>
                <ChangeLines row={row} />
              </li>
            ))}
          </ul>
          {history.hasNextPage ? (
            <button
              type="button"
              onClick={() => void history.fetchNextPage()}
              disabled={history.isFetchingNextPage}
              className="min-h-11 self-start rounded-lg border border-ctl px-3 py-1 text-sm text-fg-sub hover:text-fg disabled:opacity-60"
            >
              {history.isFetchingNextPage ? t("TierHistory.loadingMore") : t("TierHistory.loadMore")}
            </button>
          ) : null}
          <p className="break-phrase mt-0.5 break-keep text-xs text-fg-dim">{t("TierHistory.note")}</p>
        </>
      )}
    </section>
  );
}
