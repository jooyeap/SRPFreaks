"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/components/AuthProvider";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PlayResultSheet } from "@/components/play-result/PlayResultSheet";
import { HIT_BASE } from "@/lib/hit-area";
import { countImproved, formatElapsed, formatSigned, hasUpdates, totalDelta, type PlaySettlement } from "@/lib/play-result";
import { createSettlement, fetchTouchedRecords } from "@/lib/play-result-api";
import { appendLog, clearStart, usePlayStart } from "@/lib/play-result-store";
import { fetchMySkill, skillKeys } from "@/lib/rating";
import { useSeasonMode } from "@/lib/season-mode";

/**
 * 플레이 중 상단 바와 결산 시트의 집(D129). 공통 헤더 바로 아래(layout)에 한 번만 둔다.
 * 시트를 바 안이 아니라 여기서 들고 있는 이유: `결산하기`를 누르면 시작 스냅샷을 지우고 바가 사라지는데, 그 뒤에도 시트는 남아 있어야 해서다.
 * 로그인하지 않았으면 아무것도 그리지 않는다. 사용자가 바뀌면 key로 상태를 새로 시작한다.
 * 다음 시즌 모드(D133)에서도 그리지 않는다(지금 시즌 점수라서). 진행 중인 플레이는 기기에 남아 있어 모드를 끄면 그대로 이어진다.
 */
export function PlayResultHost() {
  const { user } = useAuth();
  const seasonOn = useSeasonMode();
  return user && !seasonOn ? <PlayResultLayer key={user.id} userId={user.id} /> : null;
}

/**
 * 경과 시간 글자. 1초마다 이 작은 조각만 다시 그린다(바 전체·다른 화면은 다시 그리지 않는다).
 * 시작 시각이 이 기기의 시계라서, 새로고침해도 이어서 센다.
 */
function Elapsed({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return <>{formatElapsed(now - startedAt)}</>;
}

function PlayResultLayer({ userId }: { userId: number }) {
  const t = useTranslations("PlayResult");
  const queryClient = useQueryClient();
  const start = usePlayStart(userId);
  const [finishing, setFinishing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [sheet, setSheet] = useState<{ settlement: PlaySettlement; saved: boolean } | null>(null);

  // 현재 합계: 홈·마이페이지와 같은 쿼리 키라 캐시를 함께 쓰고, 기록을 저장하면 앱이 이 키를 무효화해서 다시 읽힌다(records.ts의 AFFECTED_QUERY_KEYS)
  const skill = useQuery({
    queryKey: skillKeys.me(userId),
    queryFn: ({ signal }) => fetchMySkill(signal),
    enabled: start !== null,
  });
  // 시작 이후 입력한 기록. 키가 "records"로 시작해서 기록을 저장·수정·삭제하면 같이 무효화되어 갱신 곡 수가 다시 계산된다
  const touched = useQuery({
    queryKey: ["records", userId, "play-result", start?.startedAt ?? 0],
    queryFn: ({ signal }) => fetchTouchedRecords(start?.cursor ?? null, signal),
    enabled: start !== null,
  });

  const finish = async () => {
    if (!start || finishing) {
      return;
    }
    setConfirmFinish(false);
    setFinishing(true);
    setFailed(false);
    try {
      // 결산이 만들어진 뒤에만 시작 스냅샷을 지운다. 중간에 실패하면 플레이는 그대로 이어진다(다시 눌러 볼 수 있다)
      const settlement = await createSettlement(start);
      const saved = hasUpdates(settlement) ? appendLog(userId, settlement) : true;
      clearStart(userId);
      queryClient.removeQueries({ queryKey: ["records", userId, "play-result"] });
      setSheet({ settlement, saved });
    } catch {
      setFailed(true);
    } finally {
      setFinishing(false);
    }
  };

  const cancel = () => {
    clearStart(userId);
    queryClient.removeQueries({ queryKey: ["records", userId, "play-result"] });
    setConfirmCancel(false);
  };

  const delta = start && skill.data ? totalDelta(start, skill.data.totalScore) : null;
  const improved = start && touched.data ? countImproved(start, touched.data) : 0;

  return (
    <>
      {start ? (
        <div role="region" aria-label={t("barAria")} className="border-b border-line bg-card">
          {/* 높이 40px 고정(세로 공간을 거의 쓰지 않는다). 360px에서 한 줄에 들어가도록 글자는 12px, 가운데 칸만 줄어든다 */}
          <div className="mx-auto flex h-10 w-full max-w-[1200px] items-center gap-2 px-3 text-xs">
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-done" />
            <span className="shrink-0 font-semibold text-fg">{t("barLabel")}</span>
            <span className="min-w-0 truncate font-num text-fg-sub">
              <Elapsed startedAt={start.startedAt} /> · {t("barSongs", { n: improved })}
            </span>
            {/* 증감은 부호와 ▲ 글자로 전한다(색은 보조). 값이 아직 없으면 자리만 둔다 */}
            <span className="ml-auto shrink-0 whitespace-nowrap font-num text-sm font-semibold text-done-text">
              {delta === null ? "–" : delta < 0 ? `▼ ${formatSigned(delta)}` : `▲ ${formatSigned(delta)}`}
            </span>
            <button
              type="button"
              onClick={() => setConfirmFinish(true)}
              disabled={finishing}
              aria-busy={finishing}
              className={`${HIT_BASE} h-7 shrink-0 whitespace-nowrap rounded-lg border border-ctl px-2.5 text-xs font-semibold text-fg after:inset-x-0 after:-inset-y-1.5 disabled:opacity-60`}
            >
              {finishing ? t("barFinishing") : t("barFinish")}
            </button>
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              aria-label={t("barCancelAria")}
              className={`${HIT_BASE} flex h-7 w-8 shrink-0 items-center justify-center text-fg-dim after:inset-x-0 after:-inset-y-1.5 hover:text-fg`}
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>
          {failed ? (
            <p role="alert" className="mx-auto max-w-[1200px] px-3 pb-2 text-xs text-danger">
              {t("finishFailed")}
            </p>
          ) : null}
        </div>
      ) : null}

      {/*
        끝내면 시작 스냅샷을 지워서 이어서 할 수 없으므로 한 번 확인한다.
        경과 시간·취소 버튼과 붙어 있어 잘못 누르기 쉬운 자리다.
      */}
      <ConfirmDialog
        open={confirmFinish && start !== null}
        title={t("finishTitle")}
        message={t("finishMessage")}
        confirmLabel={t("barFinish")}
        onConfirm={() => void finish()}
        onCancel={() => setConfirmFinish(false)}
      />

      <ConfirmDialog
        open={confirmCancel && start !== null}
        title={t("cancelTitle")}
        message={t("cancelMessage")}
        confirmLabel={t("cancelConfirm")}
        onConfirm={cancel}
        onCancel={() => setConfirmCancel(false)}
      />

      {sheet ? <PlayResultSheet settlement={sheet.settlement} saved={sheet.saved} onClose={() => setSheet(null)} /> : null}
    </>
  );
}
