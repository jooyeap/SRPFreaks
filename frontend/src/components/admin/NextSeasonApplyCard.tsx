"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorRetry } from "@/components/ErrorRetry";
import { SeasonSheet } from "@/components/season/SeasonSheet";
import { ApiError } from "@/lib/api";
import { formatSeoulDateTime } from "@/lib/format";
import { nextSeasonHref } from "@/lib/next-season";
import { applyNextSeason, fetchNextSeasonApplyStatus, nextSeasonApplyKey, revertNextSeason, type NextSeasonApplyStatus } from "@/lib/next-season-apply";

const DANGER_BUTTON = "min-h-11 rounded-xl border border-danger px-3 text-sm font-bold text-danger disabled:cursor-not-allowed disabled:border-ctl disabled:text-disabled";
const n = (chunks: ReactNode) => <b className="font-num text-fg">{chunks}</b>;

/**
 * 설정 화면 맨 아래의 `다음 시즌 변경 적용`(D135, ROOT만, 시안 최종-3).
 * 모든 유저의 점수가 한 번에 바뀌는 버튼이라 다른 설정과 떨어뜨려 붉은 테두리로 두고, 확인 창에서 개수를 보고
 * `적용`을 직접 입력해야 눌린다. 화면이 본 내용의 지문을 같이 보내, 그사이 달라졌으면 서버가 거절한다.
 */
export function NextSeasonApplyCard({ viewerId }: { viewerId: number }) {
  const t = useTranslations("NextSeasonApply");
  const tCommon = useTranslations("Common");
  const titleId = useId();
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<"apply" | "revert" | null>(null);
  const status = useQuery({
    queryKey: nextSeasonApplyKey(viewerId),
    queryFn: ({ signal }) => fetchNextSeasonApplyStatus(signal),
    staleTime: 0,
  });
  // 서열표·레이팅·이력·알림이 모두 바뀌므로 받아 둔 것을 전부 새로 받는다
  const refreshAll = () => queryClient.invalidateQueries();
  const revert = useMutation({
    mutationFn: revertNextSeason,
    onSettled: () => {
      setDialog(null);
      return refreshAll();
    },
  });

  const data = status.data;
  const last = data?.lastApply ?? null;
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2 rounded-2xl border border-danger bg-card p-4">
      <h2 id={titleId} className="text-sm font-extrabold text-danger">
        {t("title")}
      </h2>
      {!data ? (
        status.isError ? (
          <ErrorRetry onRetry={() => void status.refetch()} retrying={status.isFetching}>
            {t("loadFailed")}
          </ErrorRetry>
        ) : (
          <p className="text-xs text-fg-sub">{t("loading")}</p>
        )
      ) : (
        <>
          {revert.data ? (
            <p role="status" className="break-keep text-sm font-bold text-fg">
              {t("reverted", { count: revert.data.restored })} {revert.data.skipped > 0 ? t("revertSkipped", { count: revert.data.skipped }) : null}
            </p>
          ) : null}
          {revert.error ? (
            <p role="alert" className="break-keep text-sm text-fg">
              {revert.error instanceof ApiError ? revert.error.message : tCommon("actionFailed")}
            </p>
          ) : null}
          {last ? (
            <div className="flex flex-col gap-2">
              <p className="break-keep text-sm font-bold text-fg">{t("applied", { count: last.chartCount })}</p>
              <p className="break-keep text-xs leading-relaxed text-fg-sub">{t("appliedNote", { at: formatSeoulDateTime(last.appliedAt) })}</p>
              <button type="button" onClick={() => setDialog("revert")} disabled={revert.isPending} className={DANGER_BUTTON}>
                {t("revert")}
              </button>
            </div>
          ) : null}
          {/* 방금 적용해 남은 변경이 없으면 되돌리기만 보인다(시안). 그 뒤 새 변경을 넣으면 적용도 다시 나온다 */}
          {last === null || data.all > 0 ? (
            <div className={`flex flex-col gap-2 ${last ? "mt-2 border-t border-line pt-3" : ""}`}>
              <p className="break-keep text-xs leading-relaxed text-fg-sub">{t.rich("lead", { count: data.all, n })}</p>
              <p className="break-keep text-xs leading-relaxed text-fg-sub">{t("scope")}</p>
              <Link href={nextSeasonHref({ view: "changes" })} className="inline-flex min-h-11 items-center self-start text-[13px] font-semibold text-fg underline underline-offset-4">
                {t("viewChanges")}
              </Link>
              <button type="button" onClick={() => setDialog("apply")} disabled={data.all === 0} aria-describedby={data.all === 0 ? `${titleId}-none` : undefined} className={DANGER_BUTTON}>
                {t("apply")}
              </button>
              {data.all === 0 ? (
                <p id={`${titleId}-none`} className="break-keep text-xs text-fg-sub">
                  {t("none")}
                </p>
              ) : null}
            </div>
          ) : null}
          <SeasonSheet open={dialog === "apply"} title={t("confirmTitle")} onClose={() => setDialog(null)}>
            <ApplyForm
              status={data}
              onCancel={() => setDialog(null)}
              onDone={() => {
                setDialog(null);
                revert.reset();
                void refreshAll();
              }}
              onChanged={() => void status.refetch()}
            />
          </SeasonSheet>
          <ConfirmDialog
            open={dialog === "revert"}
            title={t("revertTitle")}
            message={last ? t("revertMessage", { count: last.chartCount }) : ""}
            confirmLabel={t("revert")}
            pending={revert.isPending}
            onConfirm={() => {
              if (last) revert.mutate(last.id);
            }}
            onCancel={() => setDialog(null)}
          />
        </>
      )}
    </section>
  );
}

/** 확인 창의 내용(시안 최종-3의 2번). 확인 문구는 언어마다 다르다(`적용` / `適用`). */
function ApplyForm({ status, onCancel, onDone, onChanged }: { status: NextSeasonApplyStatus; onCancel: () => void; onDone: () => void; onChanged: () => void }) {
  const t = useTranslations("NextSeasonApply");
  const tCommon = useTranslations("Common");
  const inputId = useId();
  const [typed, setTyped] = useState("");
  const word = t("confirmWord");
  const apply = useMutation({
    mutationFn: () => applyNextSeason(status.version),
    onSuccess: onDone,
    onError: (error) => {
      // 그사이 변경이 달라졌다: 새 개수를 보고 다시 입력하게 한다
      if (error instanceof ApiError && error.status === 409) {
        setTyped("");
        onChanged();
      }
    },
  });
  const failure = apply.error === null ? null : apply.error instanceof ApiError ? (apply.error.status === 409 ? t("changed") : apply.error.message) : tCommon("actionFailed");
  const ready = typed.trim() === word && status.all > 0;
  const counts = [
    [t("countAll"), status.all],
    [t("countTier"), status.tier],
    [t("countPattern"), status.pattern],
    [t("countRecommend"), status.recommend],
    [t("countRating"), status.ratingEnabled],
  ] as const;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !apply.isPending) apply.mutate();
      }}
      className="flex flex-col gap-3"
    >
      <p className="break-keep text-sm text-fg-sub">{t("confirmLead")}</p>
      <dl className="rounded-xl border border-line px-3">
        {counts.map(([label, count]) => (
          <div key={label} className="flex justify-between border-t border-row-line py-2 text-sm first:border-t-0">
            <dt className="text-fg-sub">{label}</dt>
            <dd className="font-num font-bold">{count}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className="break-keep text-sm text-fg-sub">
          {t.rich("confirmGuide", { word, b: (chunks) => <b className="text-fg">{chunks}</b> })}
        </label>
        <input id={inputId} type="text" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" className="w-full rounded-[10px] border border-line bg-card px-3 py-2 text-fg" />
      </div>
      {failure ? (
        <p role="alert" className="break-keep text-sm text-fg">
          {failure}
        </p>
      ) : null}
      <div className="flex gap-2.5">
        <button type="button" onClick={onCancel} disabled={apply.isPending} className="h-12 flex-1 rounded-xl border border-ctl text-sm font-bold text-fg-sub hover:text-fg disabled:opacity-60">
          {tCommon("cancel")}
        </button>
        <button type="submit" disabled={!ready || apply.isPending} className="h-12 flex-1 rounded-xl bg-danger text-sm font-extrabold text-page disabled:opacity-40">
          {apply.isPending ? t("applying") : t("confirmApply", { count: status.all })}
        </button>
      </div>
    </form>
  );
}
