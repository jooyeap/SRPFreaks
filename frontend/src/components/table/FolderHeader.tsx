"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { BACK_BUTTON_CLASS, BackArrow } from "@/components/BackArrow";
import { stageNumberClass } from "@/components/table/TierTileGrid";
import { formatTier } from "@/lib/format";
import type { FullStage } from "@/lib/progress";
import { useTranslations } from "next-intl";

/**
 * 서열표 폴더 화면의 머리 한 줄(D113 개정, 2026-12-24).
 * `←`(서열표로) + 큰 난이도 숫자 + `내 평균` 배지 + 오른쪽 끝의 작은 `목록 | 현황` 전환(trailing).
 *
 * `기록 n/전체`는 난이도 칩과 목록 카드 머리에 이미 있어서 여기서는 뺐다.
 * 다 채운 난이도(done)는 화면 읽기용 숨은 글자 `완료`로 알린다.
 * 숫자 색은 서열표 타일과 같은 규칙이다(2026-12-25): 전곡 S 이상이면 가장 낮은 단계 색, S 미만이 섞이면 색 없음.
 *
 * 배지는 한 줄에 들어가게 `내 평균`으로 줄여 보이고, 화면 읽기에는 전체 이름 `내 평균 난이도`를 남긴다.
 * 줄바꿈(flex-wrap)은 360px보다 좁은 화면에서 페이지가 가로로 넘치지 않게 하는 대비다.
 *
 * `←`는 replace다.
 * 폴더로 들어올 때 쌓인 기록을 서열표로 갈아 끼워서, 돌아온 뒤 뒤로 가기가 폴더로 되돌아가지 않는다.
 */
export function FolderHeader({
  tier,
  done,
  fullStage,
  isAverage,
  backHref,
  trailing,
}: {
  tier: number | null;
  /** 이 난이도의 채보를 모두 기록했는지(필터를 건 묶음 기준) */
  done: boolean;
  /** 전곡 기록의 가장 낮은 단계(lowestFullStage). S 미만이 섞였거나 빈 채보가 있으면 null */
  fullStage: FullStage | null;
  isAverage: boolean;
  backHref: string;
  /** 줄 오른쪽 끝에 둘 것(`목록 | 현황` 전환) */
  trailing?: ReactNode;
}) {
  const t = useTranslations();
  return (
    <div data-testid="folder-header" className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
      <Link href={backHref} replace aria-label={t("Table.toTable")} title={t("Table.toTable")} className={`${BACK_BUTTON_CLASS} self-center`}>
        <BackArrow />
      </Link>
      <div className="flex items-center gap-x-2 whitespace-nowrap" data-done={done ? "true" : undefined}>
        <span data-stage={fullStage ?? undefined} className={`font-num text-3xl font-bold leading-none ${fullStage ? stageNumberClass(fullStage) : "text-fg"}`}>{formatTier(tier, t)}</span>
        {done ? <span className="sr-only">{t("Table.tilesDone")}</span> : null}
        {isAverage ? (
          <span className="rounded-full border border-weak px-2 py-0.5 text-xs font-semibold text-weak-text">
            <span aria-hidden="true">{t("Table.folderMyAverage")}</span>
            <span className="sr-only">{t("Table.tilesMyAverage")}</span>
          </span>
        ) : null}
      </div>
      {trailing ? <div className="ml-auto">{trailing}</div> : null}
    </div>
  );
}
