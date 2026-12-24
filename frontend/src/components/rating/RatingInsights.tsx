"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useToast } from "@/components/Toast";
import { ApiError } from "@/lib/api";
import { createSnapshot, fetchCompareCurrent, fetchSnapshotStatus, formatChange, snapshotKeys } from "@/lib/skill-snapshot";
import { useTranslations } from "next-intl";

/**
 * 마이페이지 `레이팅` 탭 내용의 맨 위에 놓이는 저장 상태 한 줄이다(D32, D112).
 * 모양: `마지막 저장(2026-12-21) 이후 ▲ +21.70`과 오른쪽 밑줄 `저장` 버튼.
 *
 * 카드가 아닌 한 줄인 이유: 360px에서 첫 곡이 더 위에 보이게 하려고 줄였다(2026-12-24 개정).
 * 곡별 비교는 `저장 내역` 탭에 있어서 여기서는 펼치지 않는다.
 *
 * `저장` 버튼은 오늘 아직 저장하지 않았고 점수가 달라졌을 때만 보인다.
 * 오늘 이미 저장했으면 갱신할 수 있어도 버튼을 띄우지 않는다. 저장할 때마다 다시 뜨면 성가시다.
 * 갱신은 `저장 내역` 탭의 버튼(`오늘 저장 갱신`)과 가져오기 결과 화면에서 한다.
 * 자동으로 저장하지 않는다. 하루 1회·변경 없음 검사는 서버가 한다.
 */
export function RatingInsights({ userId }: { userId: number }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const toast = useToast();

  const status = useQuery({
    queryKey: snapshotKeys.status(userId),
    queryFn: ({ signal }) => fetchSnapshotStatus(signal),
  });
  const compare = useQuery({
    queryKey: snapshotKeys.compareCurrent(userId),
    queryFn: ({ signal }) => fetchCompareCurrent(signal),
  });
  const record = useMutation({
    mutationFn: createSnapshot,
    onSuccess: async () => {
      toast(t("Rating.mySaved"));
      await queryClient.invalidateQueries({ queryKey: snapshotKeys.all(userId) });
      await queryClient.invalidateQueries({ queryKey: snapshotKeys.status(userId) });
    },
  });

  const canRecord = status.data?.available === true && !status.data.replacesToday;
  // 서버가 비교할 수 없다고 답하면(처음이거나 상세가 없는 예전 기록) 요약 한 줄은 그리지 않는다
  const result = compare.data?.available === true ? compare.data : null;
  // 변화 없음: 합계 증감이 0이고 들어오거나 오르거나 내려가거나 빠진 곡이 하나도 없을 때
  const unchanged =
    result !== null &&
    formatChange(result.totalChange).direction === "flat" &&
    result.entered.length + result.improved.length + result.declined.length + result.left.length === 0;

  let summary: ReactNode = null;
  if (result && unchanged) {
    // 점수도 목록 구성도 그대로면 `±0.00` 대신 변화가 없다는 안내를 적는다
    summary = t("Rating.noChangeSince", { date: result.fromDate ?? "" });
  } else if (result) {
    const change = formatChange(result.totalChange);
    summary = t.rich("Home.snapshotSince", {
      date: result.fromDate ?? "",
      change: change.text,
      b: (chunks) => <span className={`font-num font-semibold ${change.direction === "up" ? "text-done-text" : "text-fg"}`}>{chunks}</span>,
    });
  } else if (canRecord) {
    // 마지막 저장이 없거나 비교할 수 없으면 숫자 없이 저장을 권하는 안내만 둔다
    summary = compare.data?.reason === "NO_SNAPSHOT" ? t("Rating.myNoSnapshots") : t("Rating.myCanSaveToday");
  }
  if (summary === null) {
    return null;
  }

  // 변화량이 있는 줄은 `날짜까지의 글`과 `▲ +21.70` 두 덩어리를 flex 항목으로 둔다.
  // 폭이 모자라면 두 덩어리 사이에서만 줄이 바뀌고, 날짜나 기호+숫자는 쪼개지지 않는다.
  const textClass = result && !unchanged ? "flex flex-wrap items-baseline gap-x-1 whitespace-nowrap" : "break-keep";

  return (
    // -my-2: 누르는 칸 44px은 지키면서 위 탭·아래 도구 칩과의 간격을 시안만큼 좁힌다(gap-3 → 4px)
    <section aria-label={t("Rating.statusAria")} className="-my-2 flex flex-col px-1">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <p className={`min-w-0 text-[13px] leading-snug text-fg-sub ${textClass}`}>{summary}</p>
        {canRecord ? (
          <button
            type="button"
            disabled={record.isPending}
            onClick={() => record.mutate()}
            className="min-h-11 min-w-11 shrink-0 whitespace-nowrap text-right text-[13px] font-bold text-fg underline underline-offset-4 disabled:text-disabled"
          >
            {record.isPending ? t("Rating.mySaving") : t("Rating.mySave")}
          </button>
        ) : null}
      </div>
      {record.isError ? (
        <p role="alert" className="break-keep pb-2 text-xs text-fg">
          {record.error instanceof ApiError ? record.error.message : t("Rating.mySaveFailed")}
        </p>
      ) : null}
    </section>
  );
}
