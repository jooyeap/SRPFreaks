"use client";

import { useTranslations } from "next-intl";
import { RatingSheetShell } from "@/components/rating/RatingChangeSheet";
import { chartTierAttrs } from "@/lib/chart-tier";
import { formatScore, partLabel } from "@/lib/format";
import type { ImportChangeRow, ImportSheetData } from "@/lib/rating-sheet";

/**
 * 최근 플레이 가져오기를 저장한 직후의 "레이팅 변화 결과 시트"(D120). 기록 저장 때(D119)와 같은 연출(숫자 드럼·게이지·티어 상승)을
 * RatingSheetShell에서 그대로 쓰고, 여기서는 위쪽 저장 요약 줄과 아래 `이번에 바뀐 곡` 목록만 만든다.
 * 값은 모두 lib/rating-sheet.ts의 ImportSheetData(서버가 준 저장 전·후 SkillResponse를 비교한 결과)로 받아 그리기만 하고, 점수·티어를 새로 계산하지 않는다.
 */
export function ImportRatingSheet({ data, onClose, onViewRating }: { data: ImportSheetData; onClose: () => void; onViewRating: () => void }) {
  const t = useTranslations("RatingSheet");
  const saved = t("importSaved", { count: data.savedCount });
  return (
    <RatingSheetShell
      data={data}
      title={t("importTitle")}
      liveSubject={saved}
      onClose={onClose}
      onViewRating={onViewRating}
      summary={
        <>
          <div className="min-w-0 flex-1">
            <b className="block text-[13px] font-bold text-fg">{saved}</b>
            {t("importChanged", { count: data.changedCount })}
          </div>
          <span className="font-num whitespace-nowrap text-right font-semibold text-fg">▲ +{formatScore(data.delta)}</span>
        </>
      }
      renderList={(phase) =>
        data.rows.length === 0 ? null : (
          <div>
            <p className="m-0 mb-1 text-xs text-fg-dim">{t("listChanged")}</p>
            <ul className="rs-list m-0 list-none p-0" data-testid="rs-import-list">
              {data.rows.map((row) => (
                <ImportListRow key={row.key} row={row} phase={phase} />
              ))}
              {data.hidden > 0 ? (
                <li className="rs-li" data-more="true">
                  <div className="rs-li-in">
                    <span className="rs-more">{t("listMore", { count: data.hidden })}</span>
                  </div>
                </li>
              ) : null}
            </ul>
          </div>
        )
      }
    />
  );
}

/**
 * 바뀐 곡 한 줄. 단계(phase)는 기록 저장 시트의 목록과 같은 시계다: 1단계에서
 *  - up: 점수가 저장 전 값에서 저장 후 값으로 바뀌고 `+증가분`이 나타난다
 *  - new: 접혀 있던 줄이 열리며 NEW 표시와 `+증가분`이 보인다
 *  - gone: `밀려남` 표시가 붙은 채 줄이 접힌다
 * 움직임 줄이기에서는 phase가 처음부터 4라 최종 상태다(접힌 줄은 접힌 채, 바뀐 점수·증가분이 보인다).
 * 줄 이름 아래 둘째 줄에 파트(Guitar/Bass)와 그룹(단일/그 외)을 둔다: 360px 폭에서 이름·태그·증가분·점수가 한 줄에 다 들어가지 않아서다.
 */
function ImportListRow({ row, phase }: { row: ImportChangeRow; phase: number }) {
  const t = useTranslations("RatingSheet");
  const moved = phase >= 1;
  const collapsed = row.kind === "new" ? !moved : row.kind === "gone" ? moved : false;
  const rank = moved ? (row.afterRank ?? row.beforeRank) : (row.beforeRank ?? row.afterRank);
  const shownScore = row.kind === "gone" ? (row.beforeScore ?? 0) : (row.afterScore ?? 0);
  return (
    <li
      className="rs-li"
      data-collapsed={collapsed ? "true" : "false"}
      data-hl={row.kind === "new" ? "true" : "false"}
      data-motion={row.kind}
      data-testid="rs-import-row"
      aria-hidden={collapsed ? true : undefined}
    >
      <div className="rs-li-in">
        <span className="rs-vb" {...chartTierAttrs(shownScore)} aria-hidden="true" />
        <span className="rs-rk">{rank}</span>
        <span className="rs-nm2">
          <span className="rs-nm2-t">{row.title}</span>
          <span className="rs-nm2-m">
            <span data-part={row.part} className="rs-pt [color:var(--part)]">
              {partLabel(row.part)}
            </span>
            <span>{t(row.group === "single" ? "single" : "other")}</span>
            {row.kind === "new" ? <span className="rs-tag">{t("newTag")}</span> : null}
            {row.kind === "gone" ? <span className="rs-tag">{t("goneTag")}</span> : null}
          </span>
        </span>
        {row.delta !== null ? (
          <span className="rs-dl" data-on={moved ? "true" : "false"}>
            +{formatScore(row.delta)}
          </span>
        ) : null}
        {row.kind === "up" ? (
          <span className="rs-sc rs-sc-x" data-upd={moved ? "true" : "false"}>
            <span className="s0">{formatScore(row.beforeScore ?? 0)}</span>
            <span className="s1">{formatScore(row.afterScore ?? 0)}</span>
          </span>
        ) : (
          <span className="rs-sc">{formatScore(shownScore)}</span>
        )}
      </div>
    </li>
  );
}
