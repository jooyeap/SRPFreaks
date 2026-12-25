"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { ErrorRetry } from "@/components/ErrorRetry";
import { SONG_CARD, SONG_CARD_TITLE } from "@/components/song/card-style";
import { ChartBadge } from "@/components/table/Badges";
import { formatScore, rateFromInput } from "@/lib/format";
import {
  achievementFromInput,
  fetchRatingSimulation,
  gapSizeWithUnit,
  initialInput,
  makeSimulationSchema,
  QUICK_RATES,
  rateWithUnit,
  simulationKeys,
  type RatingSimulationResponse,
  type SimulationFormValues,
  type SimulationGroup,
  type SimulationNotRatedReason,
} from "@/lib/rating-simulation";
import { formatScoreDiff } from "@/lib/rivals";

/** 입력을 멈추고 이 시간(ms)이 지나야 서버에 묻는다. 한 글자마다 요청이 나가지 않게 한다. */
const DEBOUNCE_MS = 400;

/**
 * 곡 상세 `레이팅` 탭의 `레이팅 보더 · 목표 달성률` 카드 (D71, 2026-12-25 탭으로 옮기고 줄임). 로그인한 사용자만 그린다(호출하는 쪽에서 거른다).
 *
 * 숫자(레이팅 보더, 필요 달성률, 순위, 총점 변화)는 모두 서버(GET /skills/me/simulate)가 계산한 값이고, 여기서는 수식을 쓰지 않는다.
 * 네 가지 상태: 이미 목록 안 / 목록 밖 / 기록 없음 / 레이팅 대상 아님(카드를 숨기고 안내 한 줄만 보인다).
 *
 * - 이 탭에는 이 카드뿐이라 불러오는 중에는 안내 한 줄을 둔다(빈 탭으로 보이지 않게).
 * - 시뮬레이션 입력은 기록 입력과 같은 방식이다: 소수점 없는 정수(9650 = 96.50%).
 */
export function RatingCutlineCard({ chartId, userId }: { chartId: number; userId: number }) {
  const t = useTranslations("Cutline");
  const tAll = useTranslations();
  const groupLabel = useGroupLabel();
  const query = useQuery({
    queryKey: simulationKeys.chart(userId, chartId, null),
    queryFn: ({ signal }) => fetchRatingSimulation(chartId, null, signal),
    staleTime: 60_000,
  });

  if (query.isPending) {
    return <p className="px-1 text-sm text-fg-sub">{tAll("Common.loading")}</p>;
  }
  if (query.isError) {
    return (
      <section aria-label={t("title")} className={`flex flex-col gap-2.5 ${SONG_CARD}`}>
        <h2 className={SONG_CARD_TITLE}>{t("title")}</h2>
        <ErrorRetry onRetry={() => void query.refetch()} retrying={query.isFetching}>
          {t("loadFailed")}
        </ErrorRetry>
      </section>
    );
  }

  const data = query.data;
  if (data.status === "NOT_RATED") {
    // 카드는 숨기고 이유만 한 줄로 알린다
    return <p className="break-keep px-1 text-sm text-fg-sub">{t(notRatedKey(data.notRatedReason))}</p>;
  }

  return (
    <section aria-label={t("title")} className={`flex flex-col gap-3 ${SONG_CARD}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h2 className={SONG_CARD_TITLE}>{t("title")}</h2>
        <p className="font-num text-xs text-fg-sub">
          {groupLabel(data.group)} {t("groupCount", { size: data.groupSize, limit: data.groupLimit })}
        </p>
      </div>
      <CutlineSummary data={data} />
      {/* key: 채보가 바뀌면(좌우 이동) 입력칸 값도 새로 시작한다 */}
      <SimulationForm key={chartId} chartId={chartId} userId={userId} cutline={data} />
    </section>
  );
}

function notRatedKey(reason: SimulationNotRatedReason | null): "notRatedTierUndecided" | "notRatedExcluded" {
  return reason === "TIER_UNDECIDED" ? "notRatedTierUndecided" : "notRatedExcluded";
}

/** 그룹 이름(단일 / 그 외). 라이벌 화면과 같은 번역을 쓴다. */
function useGroupLabel() {
  const t = useTranslations("Rival");
  return (group: SimulationGroup | null) => (group === "SINGLE" ? t("groupSingle") : t("groupOther"));
}

/** 결론 한 문장과 근거 한 줄(`단일 3위 · 내 점수 391.98 · 보더 점수 372.10`). 내 달성률은 위의 내 기록 카드에 있어 되풀이하지 않는다. */
function CutlineSummary({ data }: { data: RatingSimulationResponse }) {
  const t = useTranslations("Cutline");
  const tAll = useTranslations();
  const groupLabel = useGroupLabel();
  const cutline = data.cutline;
  const required = cutline?.requiredRate ?? null;
  const gap = cutline?.rateGap ?? null;
  const place =
    data.currentRate === null ? t("noRecord") : data.currentRank === null ? t("outOfList") : t("rankInList", { rank: data.currentRank });
  const facts = [
    `${groupLabel(data.group)} ${place}`,
    ...(data.currentRate === null ? [] : [`${tAll("Song.arriveScore")} ${formatScore(data.currentScore)}`]),
    cutline?.lastScore != null ? `${t("lastScore")} ${formatScore(cutline.lastScore)}` : t("groupNotFull"),
  ];

  return (
    <div className="flex flex-col gap-1">
      {/* 필요 달성률 한 줄: 글자로 말하므로 색에 기대지 않는다. (진행 막대는 항상 거의 가득 차 뜻을 알 수 없다는 피드백으로 삭제했다) */}
      <p className="break-phrase break-keep text-sm font-semibold text-fg">
        {cutline === null || required === null
          ? t("unreachable")
          : data.status === "IN_LIST"
            ? t("margin", { rate: rateWithUnit(required), margin: gapSizeWithUnit(gap ?? 0) })
            : data.status === "OUT_OF_LIST" && gap !== null
              ? t("requiredOut", { rate: rateWithUnit(required), gap: gapSizeWithUnit(gap) })
              : !cutline.groupFull
                ? t("freeSlot")
                : t("requiredNo", { rate: rateWithUnit(required) })}
      </p>
      <p className="break-keep text-xs text-fg-sub">
        {facts.map((fact, index) => (
          <span key={fact}>
            {index > 0 ? " · " : null}
            <span className="whitespace-nowrap">{fact}</span>
          </span>
        ))}
      </p>
    </div>
  );
}

function SimulationForm({
  chartId,
  userId,
  cutline,
}: {
  chartId: number;
  userId: number;
  cutline: RatingSimulationResponse;
}) {
  const tAll = useTranslations();
  const t = useTranslations("Cutline");
  const groupLabel = useGroupLabel();
  const schema = useMemo(() => makeSimulationSchema(tAll), [tAll]);
  const initial = initialInput(cutline);

  const {
    register,
    setValue,
    control,
    formState: { errors },
  } = useForm<SimulationFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { achievementRate: initial },
    mode: "onChange",
  });
  const rate = useWatch({ control, name: "achievementRate" });
  const rateField = register("achievementRate");

  // 입력을 멈춘 뒤에만 서버에 묻는다. 칩을 누르면 기다리지 않고 바로 묻는다.
  const [settled, setSettled] = useState(initial);
  useEffect(() => {
    const id = setTimeout(() => setSettled(rate), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [rate]);

  const achievement = achievementFromInput(settled);
  const hundredths = achievement === null ? null : Math.round(achievement * 100);
  const sim = useQuery({
    queryKey: simulationKeys.chart(userId, chartId, hundredths),
    queryFn: ({ signal }) => fetchRatingSimulation(chartId, achievement, signal),
    enabled: achievement !== null,
    staleTime: 60_000,
    placeholderData: keepPreviousData, // 값을 바꾸는 동안 이전 결과를 두어 화면이 깜빡이지 않게 한다
  });

  const typed = rateFromInput(rate);
  const result = achievement === null ? null : (sim.data?.simulation ?? null);
  const change = result ? formatScoreDiff(result.totalChange) : null;

  return (
    <div className="flex flex-col gap-2">
      {/* 입력칸 하나와 빠른 버튼 세 개가 한 줄이다. 칸 안의 글자는 잘리지 않게 `달성률`로 짧게 두고, 화면 읽기용 이름(label)은 `목표 달성률` 그대로다.
          360px 미만에서는 친 숫자와 `= 96.50%`가 겹치므로 버튼을 다음 줄로 내린다 */}
      <div className="flex items-center gap-2 max-[359px]:flex-wrap">
        <label htmlFor={`target-rate-${chartId}`} className="sr-only">
          {t("targetLabel")}
        </label>
        <div className="relative min-w-0 flex-1 max-[359px]:basis-full">
          <input
            id={`target-rate-${chartId}`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-invalid={errors.achievementRate ? true : undefined}
            aria-describedby={`target-rate-hint-${chartId}${errors.achievementRate ? ` target-rate-error-${chartId}` : ""}`}
            placeholder={t("targetPlaceholder")}
            className="h-11 w-full rounded-xl border border-ctl bg-card pl-3 pr-[66px] font-num text-base text-fg placeholder:font-sans placeholder:text-[13px] placeholder:text-fg-dim"
            {...rateField}
            // 숫자 이외의 글자(소수점 포함)는 칸에 들어가지 못하게 지우고 5자리(10000)까지만 받는다(기록 입력 칸과 같은 방식)
            onChange={(event) => {
              event.target.value = event.target.value.replace(/\D/g, "").slice(0, 5);
              return rateField.onChange(event);
            }}
          />
          {typed !== null ? <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-num text-sm text-fg-sub">= {rateWithUnit(typed)}</span> : null}
        </div>
        <div role="group" aria-label={t("quickAria")} className="flex shrink-0 gap-2">
          {QUICK_RATES.map((chip) => (
            <button
              key={chip.input}
              type="button"
              aria-pressed={rate === chip.input}
              onClick={() => {
                setValue("achievementRate", chip.input, { shouldValidate: true, shouldDirty: true });
                setSettled(chip.input);
              }}
              className={`h-11 min-w-11 rounded-xl border px-3 font-num text-[13px] font-semibold ${
                rate === chip.input ? "border-transparent bg-chip-on-bg text-chip-on-fg" : "border-ctl text-fg hover:bg-table-head"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>
      <p id={`target-rate-hint-${chartId}`} className="text-[11px] text-fg-faint">
        {tAll("Record.rateHint")}
      </p>
      {errors.achievementRate ? (
        <p id={`target-rate-error-${chartId}`} role="alert" className="text-xs text-fg">
          {errors.achievementRate.message}
        </p>
      ) : null}

      <div aria-live="polite" className="flex flex-col gap-1.5 text-[13px]">
        {achievement !== null && sim.isError ? (
          <ErrorRetry onRetry={() => void sim.refetch()} retrying={sim.isFetching}>
            {t("simFailed")}
          </ErrorRetry>
        ) : result && sim.data ? (
          <>
            <p className="text-sm font-semibold text-fg">
              {result.entered && result.rank !== null
                ? cutline.status === "IN_LIST"
                  ? t("rankAt", { group: groupLabel(sim.data.group), rank: result.rank })
                  : t("enteredAt", { group: groupLabel(sim.data.group), rank: result.rank })
                : t("notEntered")}
            </p>
            {result.belowBest ? <p className="text-xs text-fg-dim">{t("belowBest")}</p> : null}
            <dl className="flex flex-col gap-1.5">
              <Row
                label={t("totalChange")}
                value={`${change?.text ?? "–"} (${formatScore(result.totalBefore)} → ${formatScore(result.totalAfter)})`}
                emphasize
              />
              {result.pushedOut ? (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-xs text-fg-dim">{t("pushedOut")}</dt>
                  <dd className="flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1 text-right">
                    <span className="min-w-0 break-words font-bold text-fg">{result.pushedOut.title}</span>
                    <ChartBadge part={result.pushedOut.part} difficulty={result.pushedOut.difficulty} level={result.pushedOut.level} />
                    <span className="font-num text-fg-sub">{formatScore(result.pushedOut.score)}</span>
                  </dd>
                </div>
              ) : null}
            </dl>
          </>
        ) : null}
      </div>
    </div>
  );
}

function Row({ label, value, emphasize = false }: { label: string; value: string; emphasize?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-xs text-fg-dim">{label}</dt>
      <dd className={`min-w-0 break-words text-right font-num font-bold ${emphasize ? "text-done-text" : "text-fg"}`}>{value}</dd>
    </div>
  );
}
