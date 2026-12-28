"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { AdminBackLink } from "@/components/admin/AdminBackLink";
import { Collapse } from "@/components/Collapse";
import { ErrorRetry } from "@/components/ErrorRetry";
import { Skeleton } from "@/components/Skeleton";
import { SongJacket } from "@/components/SongJacket";
import { ChartBadge } from "@/components/table/Badges";
import { StageRatePill } from "@/components/table/StageRatePill";
import { ApiError } from "@/lib/api";
import { formatScore, formatTier } from "@/lib/format";
import { useJackets } from "@/lib/jackets";
import {
  fetchNextSeasonRating,
  NEXT_SEASON_GROUPS,
  nextSeasonKeys,
  rewardText,
  type NextSeasonGroup,
  type NextSeasonGroupKey,
  type NextSeasonItem,
  type NextSeasonRatingResponse,
  type NextSeasonRules,
  type NextSeasonSummary,
} from "@/lib/next-season";
import { formatSigned, formatTotalScore } from "@/lib/play-result";

const CARD = "rounded-2xl border border-line bg-card";
const num = (chunks: ReactNode) => <span className="font-num">{chunks}</span>;

/**
 * 다음 시즌 레이팅 미리보기 (D131, ROOT·ADMIN, 시안 season-3 C안).
 *
 * 지금 레이팅에는 영향이 없는 시험 화면이다. 점수와 차이는 서버 값을 그대로 보여 준다.
 * 새 점수에는 플레이어 티어 색을 입히지 않는다. 티어 색 기준은 지금 점수에 맞춘 값이라 뜻이 달라진다.
 */
export function NextSeasonView({
  viewerId,
  group,
  onGroupChange,
}: {
  viewerId: number;
  group: NextSeasonGroupKey;
  onGroupChange: (group: NextSeasonGroupKey) => void;
}) {
  const t = useTranslations("NextSeason");
  const query = useQuery({
    queryKey: nextSeasonKeys.preview(viewerId),
    queryFn: ({ signal }) => fetchNextSeasonRating(signal),
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <AdminBackLink />
        <h1 className="text-xl font-semibold text-fg">{t("title")}</h1>
        <p className="break-keep text-xs text-fg-sub">{t("lead")}</p>
      </div>
      {query.data ? (
        <Body data={query.data} group={group} onGroupChange={onGroupChange} />
      ) : query.isError ? (
        <ErrorRetry onRetry={() => void query.refetch()} retrying={query.isFetching}>
          {query.error instanceof ApiError ? query.error.message : t("loadFailed")}
        </ErrorRetry>
      ) : (
        <Skeleton label={t("loading")} className="h-96" />
      )}
    </div>
  );
}

function Body({ data, group, onGroupChange }: { data: NextSeasonRatingResponse; group: NextSeasonGroupKey; onGroupChange: (group: NextSeasonGroupKey) => void }) {
  const t = useTranslations("NextSeason");
  const tAll = useTranslations();
  const selected = data.groups.find((g) => g.key === group);
  const labelOf = (key: NextSeasonGroupKey) => {
    const found = NEXT_SEASON_GROUPS.find((g) => g.key === key);
    return found ? tAll(found.labelKey) : key;
  };

  return (
    <>
      <div className="grid gap-3 lg:grid-cols-2">
        <section aria-label={t("summaryAria")} className={`${CARD} p-4`}>
          <div className="grid grid-cols-2 gap-3">
            <Total label={t.rich("currentLabel", { n: num, count: data.current.chartCount })} summary={data.current} />
            <Total label={t.rich("nextLabel", { n: num, count: data.next.chartCount, limit: data.next.limit })} summary={data.next} />
          </div>
          <p className="mt-3 flex items-baseline justify-between gap-3 border-t border-row-line pt-2.5 text-[13px] text-fg-sub">
            <span>{t("totalDiff")}</span>
            <span className="font-num font-bold text-fg">
              {/* 화살표는 장식이다. 늘고 줆은 숫자의 부호가 전한다 */}
              {data.totalDiff !== 0 ? <span aria-hidden="true">{data.totalDiff > 0 ? "▲ " : "▼ "}</span> : null}
              {formatSigned(data.totalDiff)}
            </span>
          </p>
        </section>

        <section aria-label={t("groupsAria")} className={`${CARD} grid grid-cols-3 items-center py-3`}>
          {data.groups.map((g, i) => (
            <div key={g.key} className={`min-w-0 px-3 max-[359px]:px-2 ${i > 0 ? "border-l border-row-line" : "pl-4 max-[359px]:pl-3"}`}>
              <p className="whitespace-nowrap text-xs text-fg-sub">{labelOf(g.key)}</p>
              <p className="font-num text-[15px] font-bold text-fg">{formatTotalScore(g.score)}</p>
              <p className="text-xs text-fg-sub">{t.rich("groupCount", { n: num, count: g.chartCount, limit: g.limit })}</p>
            </div>
          ))}
        </section>
      </div>

      <div role="group" aria-label={t("groupSelectAria")} className="flex gap-0.5 rounded-xl border border-line bg-table-head p-1">
        {data.groups.map((g) => {
          const on = g.key === group;
          return (
            <button
              key={g.key}
              type="button"
              aria-pressed={on}
              onClick={() => onGroupChange(g.key)}
              className={`min-h-11 flex-auto whitespace-nowrap rounded-lg px-1 text-[13px] ${on ? "bg-chip-on-bg font-bold text-chip-on-fg" : "text-fg-sub hover:text-fg"}`}
            >
              {labelOf(g.key)} <span className="font-num">{g.limit}</span>
            </button>
          );
        })}
      </div>

      <p className="break-keep text-xs text-fg-sub">{t("diffNote", { percent: data.rules.comparePercent })}</p>
      {selected ? <GroupList key={selected.key} group={selected} label={labelOf(selected.key)} rules={data.rules} /> : null}
    </>
  );
}

function Total({ label, summary }: { label: ReactNode; summary: NextSeasonSummary }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-fg-sub">{label}</p>
      <p className="font-num text-[22px] font-bold leading-[1.3] text-fg max-[359px]:text-xl">{formatTotalScore(summary.totalScore)}</p>
      {summary.tier ? <p className="text-xs text-fg-sub">{summary.tier.displayName}</p> : null}
    </div>
  );
}

/** 고른 그룹의 목록. 모자란 칸 수는 목록 아래 한 줄로 알린다(빈 줄을 그리지 않는다). */
function GroupList({ group, label, rules }: { group: NextSeasonGroup; label: string; rules: NextSeasonRules }) {
  const t = useTranslations("NextSeason");
  const emptySlots = group.limit - group.chartCount;
  return (
    <>
      {group.items.length > 0 ? (
        // items-start: PC 2열에서 한 줄을 펼쳐도 옆 줄의 카드가 같이 늘어나지 않게 한다
        <ul aria-label={t("listAria", { group: label })} className="grid gap-3 lg:grid-cols-2 lg:items-start">
          {group.items.map((item) => (
            <Row key={item.songDifficultyId} item={item} rules={rules} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-fg-sub">{t("empty")}</p>
      )}
      {emptySlots > 0 ? <p className="text-xs text-fg-sub">{t("emptySlots", { count: emptySlots })}</p> : null}
    </>
  );
}

/**
 * 채보 한 줄. 곡명 버튼의 눌리는 영역을 ::after로 줄 전체에 넓힌다.
 * 줄 전체를 <button>으로 감싸지 않는 이유: 버튼 이름이 줄의 모든 숫자가 되어 화면 읽기가 길어진다.
 *
 * 360px 미만에서는 재킷을 줄이고 화살표를 순위 아래로 옮긴다.
 * 그래야 채보 칩(약 114px)이 점수 칸과 겹치지 않는다.
 */
function Row({ item, rules }: { item: NextSeasonItem; rules: NextSeasonRules }) {
  const t = useTranslations("NextSeason");
  const tAll = useTranslations();
  const jackets = useJackets();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <li className={`${CARD} min-w-0`}>
      <div className="relative flex items-center gap-2 px-3 py-2 max-[359px]:gap-1.5 max-[359px]:px-2">
        <span className="flex w-[18px] shrink-0 flex-col items-center gap-1 max-[359px]:w-4">
          <span className="font-num text-xs text-fg-sub">
            <span aria-hidden="true">{item.rank}</span>
            <span className="sr-only">{t("rankAria", { rank: item.rank })}</span>
          </span>
          <Chevron open={open} className="min-[360px]:hidden" />
        </span>
        {jackets.visible ? (
          <SongJacket url={jackets.urlOf(item.songId)} title={item.title} className="size-11 rounded-lg max-[359px]:size-9" />
        ) : null}
        <div className="min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen(!open)}
            className="block w-full truncate text-left text-[13px] text-fg after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-check-line"
          >
            {item.title}
          </button>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <ChartBadge part={item.part} difficulty={item.difficulty} level={item.level} />
            {item.inCurrentList ? null : (
              <span className="shrink-0 rounded-md border border-ctl px-1.5 text-[10px] font-semibold leading-4 text-fg">{t("newlyIncluded")}</span>
            )}
          </div>
          <p className="mt-1 whitespace-nowrap text-xs text-fg-sub">
            {t.rich("basis", { n: num, tier: formatTier(item.tier, tAll), constant: item.ratingConstant.toFixed(1) })}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <p className="font-num text-lg font-bold leading-[22px] tabular-nums text-fg">
            <span className="sr-only">{t("scoreAria")} </span>
            {formatScore(item.score)}
          </p>
          <StageRatePill stage={item.stage} rate={item.achievementRate} align="end" />
          <p className="whitespace-nowrap text-xs text-fg-sub">{t.rich("diff", { n: num, value: formatSigned(item.diff) })}</p>
        </div>
        <Chevron open={open} className="max-[359px]:hidden" />
      </div>
      <Collapse open={open} id={panelId}>
        {() => <Breakdown item={item} rules={rules} />}
      </Collapse>
    </li>
  );
}

function Chevron({ open, className }: { open: boolean; className: string }) {
  return (
    <svg className={`size-4 shrink-0 text-fg-sub ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={open ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
    </svg>
  );
}

/** 계산 내역. 기본 + 초과 + 보상 = 새 점수이고, 마지막 줄은 차이를 낼 때 뺀 값이다. */
function Breakdown({ item, rules }: { item: NextSeasonItem; rules: NextSeasonRules }) {
  const t = useTranslations("NextSeason");
  const base = { cap: rules.capRate, constant: item.ratingConstant.toFixed(1), multiplier: rules.baseMultiplier };
  const rewards = item.rewards.map((r) => rewardText(r, t("rewardBelowA"))).join(" · ") || t("rewardNone");
  const lines = [
    {
      key: "base",
      // 80%에 못 미치면 그만큼 비례해서 줄었다는 것을 식에 보여 준다
      label: item.baseRate < rules.capRate ? t("basePartial", { ...base, rate: item.baseRate.toFixed(2) }) : t("baseFull", base),
      value: formatScore(item.base),
    },
    { key: "over", label: t("over", { cap: rules.capRate, rate: item.overRate.toFixed(2), multiplier: rules.overMultiplier }), value: formatSigned(item.over) },
    { key: "reward", label: t("reward", { items: rewards }), value: formatSigned(item.reward) },
    { key: "current", label: t("currentScaled", { score: formatScore(item.currentScore), percent: rules.comparePercent }), value: formatScore(item.currentScaled) },
  ];
  return (
    <div className="px-3 pb-2 max-[359px]:px-2">
      <dl className="flex flex-col gap-1 rounded-[10px] bg-table-head px-3 py-2 text-xs">
        {lines.map((line) => (
          <div key={line.key} className="flex items-baseline justify-between gap-3">
            <dt className="min-w-0 break-keep text-fg-sub">{line.label}</dt>
            <dd className="font-num shrink-0 font-bold tabular-nums text-fg">{line.value}</dd>
          </div>
        ))}
      </dl>
      {item.floored ? <p className="mt-2 break-keep text-xs text-fg">{t("floored")}</p> : null}
      <Link
        href={`/songs/${item.songId}?from=table&chart=${item.songDifficultyId}`}
        className="mt-1 inline-flex min-h-11 items-center text-xs text-fg-sub underline underline-offset-2 hover:text-fg"
      >
        {t("songLink")}
      </Link>
    </div>
  );
}
