"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { RecordChart } from "@/components/record/RecordForm";
import { chartTierAttrs } from "@/lib/chart-tier";
import { EMPTY_MARK, formatScore } from "@/lib/format";
import { fetchNextSeasonPreview, nextSeasonKeys } from "@/lib/next-season";
import { ratingPreviewText } from "@/lib/rating-preview";
import type { RecordResponse } from "@/lib/records";

/** 입력을 멈추고 이 시간(ms)이 지나야 서버에 묻는다(곡 상세의 목표 달성률과 같다). */
const DEBOUNCE_MS = 400;

/**
 * 입력 중 예상 점수의 다음 시즌 모드(D133). 지금 시즌은 화면에서 바로 계산하지만 여기서는 서버 값만 쓴다.
 * 답을 기다리는 동안에는 이전 값을 흐리게 둔다. 자리가 비었다 차면 줄이 흔들린다.
 */
export function SeasonRecordPreview({
  userId,
  chart,
  rate,
  fullCombo,
  record,
}: {
  userId: number;
  chart: RecordChart;
  rate: number | null;
  fullCombo: boolean;
  record?: RecordResponse;
}) {
  const t = useTranslations();
  const [settled, setSettled] = useState({ rate, fullCombo });
  useEffect(() => {
    const id = setTimeout(() => setSettled({ rate, fullCombo }), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [rate, fullCombo]);
  const query = useQuery({
    queryKey: nextSeasonKeys.recordPreview(userId, chart.songDifficultyId, settled.rate ?? 0, settled.fullCombo),
    queryFn: ({ signal }) => fetchNextSeasonPreview(chart.songDifficultyId, settled.rate ?? 0, settled.fullCombo, signal),
    enabled: settled.rate !== null,
    placeholderData: keepPreviousData,
  });

  const data = rate === null || settled.rate === null ? null : (query.data ?? null);
  const waiting = query.isPlaceholderData || settled.rate !== rate || settled.fullCombo !== fullCombo;
  // 최고 기록을 낮게 고치면 다음으로 높은 기록이 대신 쓰인다. 서버의 예상은 "더하는 기록" 기준이라 이때는 말하지 않는다
  const loweringBest =
    record !== undefined &&
    data !== null &&
    data.currentRate === record.achievementRate &&
    rate !== null &&
    (rate < record.achievementRate || (record.fullCombo && !fullCombo));

  return (
    <div aria-live="polite" aria-busy={waiting} className={`flex min-h-7 flex-wrap items-center gap-x-2 gap-y-0.5 ${waiting ? "opacity-60" : ""}`}>
      <span className="text-[13px] text-fg-sub">{t("Season.expected")}</span>
      {data !== null && data.score !== null ? (
        <span {...chartTierAttrs(data.score, data.chartCount)} className="tier-score font-num text-2xl font-extrabold leading-none">
          {formatScore(data.score)}
        </span>
      ) : (
        <span className="text-fg-faint">{EMPTY_MARK}</span>
      )}
      {data !== null && data.change !== null && !loweringBest ? (
        <p className="ml-auto break-keep text-right text-xs font-bold text-fg">
          {ratingPreviewText({ change: data.change, inList: data.inList, entered: data.entered }, t)}
        </p>
      ) : null}
    </div>
  );
}
