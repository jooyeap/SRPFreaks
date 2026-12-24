"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageSizeSelect } from "@/components/PageSizeSelect";
import { usePageSize } from "@/lib/page-size";
import { MyRankRow } from "@/components/players/MyRankRow";
import { PlayerRow } from "@/components/players/PlayerRow";
import { ApiError } from "@/lib/api";
import { fetchMyPlayerRank, fetchPlayers, pageOfRank, PLAYERS_PAGE_SIZE, playerKeys } from "@/lib/players";
import { useScrollTopOnChange } from "@/lib/use-scroll-top";
import { ErrorRetry } from "@/components/ErrorRetry";
import { HelpTip } from "@/components/HelpTip";
import { useTranslations } from "next-intl";

/**
 * 유저 목록 (D26). 본인이 공개를 켠 유저의 닉네임·플레이어 티어·총점만 보이고, 누르면 읽기 전용 상세로 간다.
 * 순위와 총점은 서버가 계산한 값을 그대로 보여 준다(화면에서 다시 계산하지 않는다).
 * 목록 위에 `공개 유저 N명 · 총점 순` 한 줄과 동점 규칙 `?` 설명을 둔다(D98: 정렬 기준과 모수를 밝힌다).
 *
 * showMyRank(로그인 + 공개 프로필)면 목록 위에 `내 순위` 줄을 둔다.
 * 비공개·비로그인이면 요청 자체를 보내지 않고, 불러오지 못하면 오류 없이 숨긴다(목록을 보는 데 꼭 필요한 정보가 아니다).
 */
export function PlayerListView({ viewerId, showMyRank = false }: { viewerId: number; showMyRank?: boolean }) {
  const t = useTranslations();
  const [page, setPage] = useState(0);
  const [size, setSize] = usePageSize("players", PLAYERS_PAGE_SIZE);
  useScrollTopOnChange(page); // 다음·이전 페이지를 누르면 화면을 맨 위로 올린다
  const { data, isPending, isError, error, refetch, isFetching, isPlaceholderData } = useQuery({
    queryKey: playerKeys.list(viewerId, page, size),
    queryFn: ({ signal }) => fetchPlayers(page, size, signal),
    placeholderData: keepPreviousData, // 페이지를 넘기는 동안 이전 화면을 유지한다 (깜빡임 방지)
  });
  const myRank = useQuery({
    queryKey: playerKeys.myRank(viewerId),
    queryFn: ({ signal }) => fetchMyPlayerRank(signal),
    enabled: showMyRank,
  });
  const mine = showMyRank && !myRank.isError ? (myRank.data?.player ?? null) : null;

  const refetchMyRank = myRank.refetch;

  // `내 순위`를 누르면 내 쪽으로 옮긴 뒤, 그 쪽의 줄이 그려진 다음에 스크롤해야 한다.
  // 그래서 누른 사실만 적어 두고, 새 쪽이 도착했을 때 아래 effect가 처리한다.
  const myRowRef = useRef<HTMLAnchorElement>(null);
  const pendingJump = useRef(false);
  const revealMyRow = useCallback(() => {
    const row = myRowRef.current;
    if (!row) return false;
    row.scrollIntoView({ block: "center" });
    row.focus({ preventScroll: true }); // 키보드·화면 읽기 사용자도 내 줄에서 이어 가게 한다
    return true;
  }, []);

  // useScrollTopOnChange보다 뒤에 두어야 한다: 받아 둔 쪽으로 옮기면 두 effect가 같은 때 돌고, 나중 것이 이긴다
  useEffect(() => {
    if (!pendingJump.current || !data || isPlaceholderData) return;
    pendingJump.current = false;
    // 순위를 받은 뒤 목록이 바뀌어 이 쪽에 내 줄이 없으면, 순위를 다시 받아 다음에 누를 때 맞는 쪽으로 가게 한다
    if (!revealMyRow()) void refetchMyRank();
  }, [data, isPlaceholderData, page, revealMyRow, refetchMyRank]);

  function goToMyRow(rank: number) {
    const target = pageOfRank(rank, size);
    if (target === page && !isPlaceholderData) {
      if (!revealMyRow()) void refetchMyRank();
      return;
    }
    pendingJump.current = true;
    setPage(target);
  }

  /** 이전·다음·개수 변경. 내 줄로 가는 중이었다면 취소한다(사용자가 고른 쪽에서 화면이 튀지 않게). */
  function changePage(next: number) {
    pendingJump.current = false;
    setPage(next);
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold text-fg">{t("Players.listTitle")}</h1>
          <PageSizeSelect
            value={size}
            onChange={(next) => {
              setSize(next);
              changePage(0); // 개수가 바뀌면 보던 쪽 번호가 맞지 않으므로 첫 쪽부터 본다
            }}
          />
        </div>
        <p className="mt-1 text-sm text-fg-sub">
          {t.rich("Players.listLead", {
            l: (c) => (
              <Link href="/settings" className="underline">
                {c}
              </Link>
            ),
          })}
        </p>
      </div>

      {isPending ? (
        <p className="text-sm text-fg-sub">{t("Common.loading")}</p>
      ) : isError ? (
        <ErrorRetry onRetry={() => void refetch()} retrying={isFetching}>
          {error instanceof ApiError ? error.message : t("Players.listFailed")}
        </ErrorRetry>
      ) : data.content.length === 0 ? (
        <p className="text-sm text-fg-sub">{t("Players.listEmpty")}</p>
      ) : (
        <>
          <div className="flex items-center gap-1.5">
            <p data-players-basis="" className="text-xs text-fg-sub">
              {t("Players.basis", { n: data.totalElements })}
            </p>
            <HelpTip title={t("Players.tieTitle")} ariaLabel={t("Players.tieAria")} body={t("Players.tieBody")} />
          </div>
          {mine ? <MyRankRow player={mine} onSelect={() => goToMyRow(mine.rank)} /> : null}
          <ul aria-label={t("Players.listTitle")} className="overflow-hidden rounded-2xl border border-line bg-card">
            {data.content.map((player) => (
              <PlayerRow key={player.userId} player={player} viewerId={viewerId} linkRef={player.userId === viewerId ? myRowRef : undefined} />
            ))}
          </ul>
          <nav aria-label={t("Common.pageNav")} className="flex items-center justify-center gap-3 text-sm text-fg-sub">
            <button
              type="button"
              disabled={page <= 0}
              onClick={() => changePage(Math.max(page - 1, 0))}
              className="min-h-11 rounded-lg border border-ctl px-3 enabled:hover:text-fg disabled:text-disabled"
            >
              {t("Common.prev")}
            </button>
            <span className="font-num">
              {data.page + 1} / {Math.max(data.totalPages, 1)}
            </span>
            <button
              type="button"
              disabled={page + 1 >= data.totalPages}
              onClick={() => changePage(page + 1)}
              className="min-h-11 rounded-lg border border-ctl px-3 enabled:hover:text-fg disabled:text-disabled"
            >
              {t("Common.next")}
            </button>
          </nav>
        </>
      )}
    </div>
  );
}
