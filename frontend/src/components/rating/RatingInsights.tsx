"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { CompareBody } from "@/components/rating/SnapshotCompare";
import { useToast } from "@/components/Toast";
import { ApiError } from "@/lib/api";
import { createSnapshot, fetchCompareCurrent, fetchSnapshotStatus, formatChange, snapshotKeys } from "@/lib/skill-snapshot";
import { useTranslations } from "next-intl";

/**
 * 마이페이지 레이팅 화면의 "상태 줄" 카드 (D32 확장, 시안 Me3 · D112). `레이팅` 탭 내용의 맨 위에 놓인다(D112 개정, 2026-12-24).
 * 용어는 `저장`이다(플레이 `기록`과 구분).
 *  1) 저장 제안: 오늘 아직 저장하지 않았고 점수가 달라졌을 때만 `저장` 버튼과 안내 한 줄을 보인다.
 *     오늘 이미 저장했으면 같은 날 갱신(D32 변경)이 가능해도 이 제안은 띄우지 않는다 — 저장할 때마다 다시 뜨면 성가시다.
 *     갱신은 `저장 내역` 탭의 버튼(`오늘 저장 갱신`)과 가져오기 결과 화면에서 한다.
 *     자동으로 저장하지 않는다 — 사용자가 누를 때만 남는다(D32). 하루 1회·변경 없음 검사는 서버가 한다.
 *  2) 요약 두 줄: `마지막 저장 날짜 대비` / `▲ 변화량 · 새 곡 n개`. 누르면 곡별 비교를 펼친다.
 * 1)과 2)는 카드 한 장이다(변화량은 한 번만 적는다). 저장 버튼은 카드 오른쪽, 요약은 왼쪽이다.
 * 모두 이미 받은 레이팅 목록과 비교 API 결과를 화면에서 맞춰 보는 것이라 새로 저장하는 값이 없다.
 */
export function RatingInsights({ userId }: { userId: number }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const toast = useToast();
  const detailId = useId();
  const [detailOpen, setDetailOpen] = useState(false);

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

  // 카드 한 장으로 합친 요약 (2026-11-13, DESIGN-UI 5장). 변화량은 요약 글자 한 곳에만 나오고, `저장` 버튼은 같은 카드 오른쪽에 있다.
  // 2026-11-30(시안 Me3, D112): 용어를 `기록` → `저장`으로 맞췄고(플레이 기록과 헷갈리지 않게), 요약은 두 줄이다.
  //   1줄 `마지막 저장 2026-11-27 대비` / 2줄 `▲ +5.38 · 새 곡 1개`. 기호+숫자(`▲ +5.38`), 숫자+단위(`새 곡 1개`)와 날짜는 whitespace-nowrap으로 묶어
  //   줄 끝에서 쪼개지지 않게 한다(360px·일본어에서 `▲` 뒤나 `1` 뒤에서 줄이 꺾이던 문제).
  const hasDetail = result !== null && !unchanged;
  const nowrap = "whitespace-nowrap";
  let summary: ReactNode = null;
  if (result && unchanged) {
    // 점수도 목록 구성도 그대로면 펼칠 내용이 없으니 접는 줄 대신 한 줄 안내만 둔다(2026-10-27: `±0.00 · 새로 들어온 곡 0개`가 의미 없이 보였다)
    summary = t("Rating.noChangeSince", { date: result.fromDate ?? "" });
  } else if (result) {
    const change = formatChange(result.totalChange).text;
    summary = (
      <span className="flex min-w-0 flex-col text-sm">
        <span className="text-fg-sub">
          {t.rich("Rating.vsLastLine", { d: (c) => <span className={nowrap}>{c}</span>, date: result.fromDate ?? "" })}
        </span>
        <span className="font-num font-semibold text-fg">
          {/* 새로 들어온 곡이 없으면 `· 새 곡 0개`는 빼고 증감만 적는다. 점(·)은 앞 덩어리 뒤에 붙여 줄 머리에 점이 오지 않게 한다 */}
          <span className={nowrap}>{change}</span>
          {result.entered.length > 0 ? (
            <>
              <span className={nowrap}> ·</span> <span className={nowrap}>{t("Rating.newSongs", { count: result.entered.length })}</span>
            </>
          ) : null}
        </span>
      </span>
    );
  } else if (canRecord) {
    // 마지막 저장이 없거나 비교할 수 없으면 숫자 없이 저장을 권하는 안내만 둔다
    summary = compare.data?.reason === "NO_SNAPSHOT" ? t("Rating.myNoSnapshots") : t("Rating.myCanSaveToday");
  }
  if (summary === null) {
    return null;
  }

  return (
    <section aria-label={t("Rating.statusAria")} className="flex flex-col gap-1.5 rounded-2xl border border-line bg-card px-3 py-2">
      <div className="flex items-center gap-3">
        {hasDetail ? (
          <button
            type="button"
            aria-expanded={detailOpen}
            aria-controls={detailId}
            onClick={() => setDetailOpen((v) => !v)}
            className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 text-left"
          >
            {summary}
            <span aria-hidden="true" className="shrink-0 text-fg-dim">
              {detailOpen ? "▴" : "▾"}
            </span>
          </button>
        ) : (
          <p className="min-w-0 flex-1 text-sm text-fg-sub">{summary}</p>
        )}
        {canRecord ? (
          <button
            type="button"
            disabled={record.isPending}
            onClick={() => record.mutate()}
            // 모양은 아래 도구 칩과 같은 계열이다(흰 알약이 아님): 테두리 + 글자색 text-fg-sub. 홈의 `저장` 버튼이 아니라 이 상태 줄의 버튼이다
            className="min-h-11 w-24 shrink-0 break-keep rounded-xl border border-ctl px-2 text-[13px] font-bold leading-tight text-fg-sub enabled:hover:text-fg disabled:text-disabled"
          >
            {record.isPending ? t("Rating.mySaving") : t("Rating.mySave")}
          </button>
        ) : null}
      </div>
      {/* 기록 제안 설명(사용자 문구, 고치지 않는다): 합치기 전 배너의 설명 줄을 요약 카드 안 숫자 줄 아래에 작은 글자로 되살렸다(2026-11-13).
          기록을 권하는 상태(canRecord)에서만 보인다. 오늘 이미 기록했으면 권하지 않으므로 설명도 없다. 좁으면 2줄로 줄바꿈한다. */}
      {canRecord ? <p className="text-balance break-keep text-xs leading-snug text-fg-sub">{t("Rating.snapshotHint")}</p> : null}
      {record.isError ? (
        <p role="alert" className="text-xs text-fg">
          {record.error instanceof ApiError ? record.error.message : t("Rating.mySaveFailed")}
        </p>
      ) : null}
      {hasDetail && detailOpen && result ? (
        <div id={detailId} className="border-t border-line pt-2">
          <CompareBody result={result} />
        </div>
      ) : null}
    </section>
  );
}
