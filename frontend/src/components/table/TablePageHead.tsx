import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { TableCredit } from "@/components/TableCredit";

/**
 * 서열표 첫 화면의 머리: 제목 `서열표`와 그 아래 제공 표기 한 줄.
 *
 * 왜 따로 두나: 불러오는 중·오류·빈 서열표에서도 같은 자리에 같은 제목이 있어야 한다.
 * 크기·굵기·간격은 곡 목록 머리(`SongListView`)와 같다.
 * 탭을 오갈 때 제목이 움직이지 않게 하려는 것이므로 한쪽을 바꾸면 다른 쪽도 바꾼다.
 * 제공 표기는 12px 글자지만 줄 높이를 곡 목록의 개수 줄과 같은 20px로 맞춘다.
 */
export function TablePageHead({ tableName, action }: { tableName?: string; action?: ReactNode }) {
  const t = useTranslations();
  return (
    <div className="flex items-start justify-between gap-3 md:items-center">
      {/* min-w-0: 제공 줄이 `곡 등록` 버튼 옆에서 줄어들 수 있게 한다(없으면 좁은 폭·큰 글꼴에서 버튼이 화면 밖으로 밀려난다, D101) */}
      <div className="min-w-0">
        <h1 className="text-xl font-semibold text-fg">{t("Songs.tabTable")}</h1>
        {/* 표 이름(`SRN+ 서열표`)은 이 화면 어디에도 보이지 않아 화면 읽기용으로 남긴다 */}
        {tableName ? <p className="sr-only">{tableName}</p> : null}
        <TableCredit short tall className="mt-1 text-xs leading-5 text-fg-sub" />
      </div>
      {action}
    </div>
  );
}
