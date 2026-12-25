"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { RegisteredMeSection } from "@/components/rivals/RegisteredMeSection";
import { RivalCard } from "@/components/rivals/RivalCard";
import { ApiError } from "@/lib/api";
import type { RivalResponse } from "@/lib/api-types";
import { HIT_STANDALONE } from "@/lib/hit-area";
import { fetchRivals, rivalKeys, unregisterRival } from "@/lib/rivals";
import { useTranslations } from "next-intl";

/** 라이벌 상한. 서버가 다시 검사한다 */
const RIVAL_MAX = 5;

/**
 * 마이페이지 `라이벌` 탭(D56): 내 라이벌 카드(최대 5). 카드를 누르면 비교 화면. 아래에 `나를 등록한 유저` 구역(D63).
 * 카드 모양은 RivalCard. 비공개가 된 상대는 바탕색이 다른 카드에 안내 + `라이벌 해제`만 둔다.
 */
export function RivalTab({ userId }: { userId: number }) {
  const t = useTranslations("Rival");
  const tc = useTranslations();
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState<RivalResponse | null>(null);
  const { data, isPending, isError, error } = useQuery({
    queryKey: rivalKeys.list(userId),
    queryFn: ({ signal }) => fetchRivals(signal),
  });
  const unregister = useMutation({
    mutationFn: (target: RivalResponse) => unregisterRival(target.userId),
    onSuccess: async () => {
      setRemoving(null);
      await queryClient.invalidateQueries({ queryKey: rivalKeys.all });
    },
  });

  if (isPending) {
    return <p className="text-sm text-fg-sub">{tc("Common.loading")}</p>;
  }
  if (isError) {
    return <p role="alert" className="text-sm text-fg">{error instanceof ApiError ? error.message : t("loadFailed")}</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-bold text-fg">{t("myRivals")}</h2>
        <span className="font-num text-xs text-fg-sub">
          {data.length} / {RIVAL_MAX}
        </span>
      </div>
      {data.length === 0 ? (
        <p className="break-keep text-sm text-fg-sub">{t("emptyList")}</p>
      ) : (
        // 한 줄에 1칸 → 중간 폭 2칸 → lg 이상 3칸
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-[11px] md:grid-cols-2 lg:grid-cols-3 lg:gap-3.5">
          {data.map((rival) => (
            <li key={rival.userId} className="min-w-0">
              {rival.available && rival.counts && rival.tier ? (
                <RivalCard rival={rival} tier={rival.tier} counts={rival.counts} />
              ) : (
                <div className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-table-head px-3.5 py-3">
                  <span className="flex items-center gap-1.5">
                    <b className="min-w-0 flex-1 truncate text-[15px] text-fg-sub">{rival.nickname ?? t("unknown")}</b>
                    <span className="shrink-0 text-xs text-fg-sub">{t("private")}</span>
                  </span>
                  <p className="break-keep text-xs text-fg-sub">{t("privateLine")}</p>
                  <button
                    type="button"
                    onClick={() => setRemoving(rival)}
                    className="mt-auto min-h-11 rounded-lg border border-ctl text-sm text-fg hover:bg-card"
                  >
                    {t("unregister")}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {unregister.error ? (
        <p role="alert" className="text-xs text-danger">
          {unregister.error instanceof ApiError ? unregister.error.message : t("failed")}
        </p>
      ) : null}
      {data.some((rival) => rival.available) ? <p className="break-keep text-xs text-fg-sub">{t("diffNote")}</p> : null}
      <p className="break-keep text-xs text-fg-sub">
        {data.length >= RIVAL_MAX
          ? t("full", { max: RIVAL_MAX })
          : t.rich(data.length === 0 ? "listHint" : "listHintMore", {
              a: (c) => (
                <Link href="/players" className={`text-fg underline underline-offset-[3px] ${HIT_STANDALONE}`}>
                  {c}
                </Link>
              ),
            })}
      </p>
      <RegisteredMeSection userId={userId} />
      <ConfirmDialog
        open={removing !== null}
        title={t("unregisterTitle")}
        message={t("unregisterMessage", { nickname: removing?.nickname ?? "" })}
        confirmLabel={t("unregister")}
        pending={unregister.isPending}
        onConfirm={() => removing && unregister.mutate(removing)}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}
