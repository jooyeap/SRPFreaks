"use client";

import type { TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import { ArrivalBefore, ArrivalChip } from "@/components/song/ArrivalMarks";
import { patternLabel, recommendLabel } from "@/lib/chart-labels";
import { EMPTY_MARK, formatLevel, formatTier } from "@/lib/format";
import { ratingConstant } from "@/lib/rating-guide";
import type { TierArrival } from "@/lib/tier-arrival";
import { useTranslations } from "next-intl";

/** 서열표의 `레이팅 제외` 속성 값(서버·시트와 같은 한글 값) */
const RATING_EXCLUDED = "레이팅 제외";

/**
 * 곡 상세의 서열표 요약 줄(D117, 시안 Detail4): 헤더·버튼 줄 바로 아래, `내 기록` 카드 위에 `기준 · 상수 · 추천 · 레벨 · 속성` 한 줄.
 * 서열표에서 들어왔고 이 채보가 서열표에 있을 때만 그린다(호출하는 쪽이 `found`가 있을 때만 부른다). 값은 이미 받아 둔 서열표 항목(group·entry)에서 읽고 새 계산은 없다:
 * 기준 = 묶음의 기준 난이도(소수 1자리, 미정이면 `미정`), 상수 = 레이팅상수(rating-guide의 ratingConstant와 같은 공식, 소수 2자리, 미정이면 `–`).
 * 레이팅 제외 채보는 속성 칸이 붉은 `✕`(title·읽는 이름 `레이팅 제외`)이고 추천은 `–`다. 속성이 비어 있으면 `–`. `복합(단일)`은 이름 그대로 쓴다.
 * 색은 CSS 변수(`text-danger`·`text-done-text`)만 쓴다. `✕`는 글자(모양)라서 색만으로 전달하지 않는다.
 * 서열표 변경 알림(D61)에서 왔으면 `기준` 칸에 이전 값(취소선)과 `변경` 칩을 붙이고 줄 전체를 잠깐 강조한다.
 * 알림 뒤에 또 바뀌었으면(후 값 ≠ 지금 값) 이전 값이 맞지 않으므로 강조하지 않는다.
 * 칸 값은 줄 끝에서 쪼개지지 않게 whitespace-nowrap, 좁으면 칸 단위로 줄이 바뀐다(flex-wrap).
 */
export function TableSummaryStrip({ group, entry, arrival = null }: { group: TierGroupResponse; entry: TableEntryResponse; arrival?: TierArrival | null }) {
  const t = useTranslations();
  const changed = arrival !== null && arrival.afterTier === group.tier && arrival.beforeTier !== arrival.afterTier;
  const excluded = entry.pattern === RATING_EXCLUDED;
  const constant = group.tier === null ? EMPTY_MARK : ratingConstant(Math.round(group.tier * 10)).toFixed(2);
  // 레이팅 제외 채보는 추천을 쓰지 않는다(`–`)
  const recommend = excluded || !entry.recommend ? null : entry.recommend;

  const label = "whitespace-nowrap text-[10.5px] text-fg-faint";
  const value = "whitespace-nowrap text-[15px] font-bold";
  return (
    <dl
      aria-label={t("Song.summaryAria")}
      className={`flex flex-wrap justify-between gap-x-2.5 gap-y-1.5 rounded-xl border border-line bg-card px-3 py-2 ${changed ? "arrive-glow" : ""}`}
    >
      <div className="flex flex-col gap-0.5">
        <dt className={label}>{t("Song.summaryTier")}</dt>
        <dd className={`font-num text-fg ${value}`}>
          {changed ? (
            <>
              <ArrivalBefore text={formatTier(arrival.beforeTier, t)} />{" "}
            </>
          ) : null}
          {formatTier(group.tier, t)}
          {changed ? <ArrivalChip /> : null}
        </dd>
      </div>
      <div className="flex flex-col gap-0.5">
        <dt className={label}>{t("Song.summaryConstant")}</dt>
        <dd className={`font-num text-fg ${value}`}>{constant}</dd>
      </div>
      <div className="flex flex-col gap-0.5">
        <dt className={label}>{t("Song.recommend")}</dt>
        <dd className={`${value} ${recommend === "상" ? "text-done-text" : "text-fg"}`}>{recommend ? recommendLabel(recommend, t) : EMPTY_MARK}</dd>
      </div>
      <div className="flex flex-col gap-0.5">
        <dt className={label}>{t("Song.fieldLevel")}</dt>
        <dd className={`font-num text-fg ${value}`}>{formatLevel(entry.level)}</dd>
      </div>
      <div className="flex flex-col gap-0.5">
        <dt className={label}>{t("Table.colPattern")}</dt>
        <dd className={`${value} text-fg`}>
          {excluded ? (
            <span role="img" aria-label={t("Chart.patternExcluded")} title={t("Chart.patternExcluded")} className="text-danger">
              ✕
            </span>
          ) : entry.pattern ? (
            patternLabel(entry.pattern, t)
          ) : (
            EMPTY_MARK
          )}
        </dd>
      </div>
    </dl>
  );
}
