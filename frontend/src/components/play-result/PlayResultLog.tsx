"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { PlayResultSheet } from "@/components/play-result/PlayResultSheet";
import {
  elapsedMinutes,
  formatSigned,
  formatTotalScore,
  groupByMonth,
  settlementDayKey,
  tierWentUp,
  weekdayOf,
  type PlaySettlement,
} from "@/lib/play-result";
import { usePlayLog } from "@/lib/play-result-store";
import { playDayKey } from "@/lib/play-day";

/**
 * 마이페이지 › 레이팅 › `플레이 결산` 탭(D126). 이 기기에 저장된 결산 기록(최근 30건)을 월별로 묶어 보인다.
 * 서버에 있는 기록이 아니라서, 브라우저 데이터를 지우거나 기기를 바꾸면 보이지 않는다(맨 위 안내).
 * `카드 보기`는 결산 시트를 그대로 다시 연다.
 */
export function PlayResultLog({ userId }: { userId: number }) {
  const t = useTranslations("PlayResult");
  const log = usePlayLog(userId);
  const [opened, setOpened] = useState<PlaySettlement | null>(null);
  const groups = groupByMonth(log);
  const thisYear = Number(playDayKey(new Date()).slice(0, 4));

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-fg-dim">{t("logNote")}</p>

      {groups.length === 0 ? <p className="py-6 text-center text-sm text-fg-sub">{t("logEmpty")}</p> : null}

      {groups.map((group) => (
        <section key={group.monthKey} aria-label={group.monthKey} className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-base font-bold text-fg">
              {group.year === thisYear ? t("monthTitle", { month: group.month }) : t("monthTitleYear", { year: group.year, month: group.month })}
            </h3>
            <p className="font-num text-xs text-fg-sub">{t("monthSummary", { count: group.count, delta: formatSigned(group.totalDelta) })}</p>
          </div>
          <ul className="flex flex-col gap-2">
            {group.items.map((item) => (
              <LogRow key={item.startedAt} item={item} onOpen={() => setOpened(item)} />
            ))}
          </ul>
        </section>
      ))}

      {opened ? <PlayResultSheet settlement={opened} onClose={() => setOpened(null)} /> : null}
    </div>
  );
}

function LogRow({ item, onOpen }: { item: PlaySettlement; onOpen: () => void }) {
  const t = useTranslations("PlayResult");
  const day = settlementDayKey(item);
  const date = t("logDate", { month: day.slice(5, 7), day: day.slice(8, 10), weekday: t(`wd${weekdayOf(day)}` as "wd0") });
  const up = tierWentUp(item);
  return (
    <li className="flex items-start justify-between gap-3 rounded-2xl border border-line bg-card p-3">
      <div className="min-w-0">
        <p className="font-num text-sm font-semibold text-fg">{date}</p>
        <p className="mt-0.5 font-num text-xs text-fg-sub">
          {t("logLine", { count: item.improvedCount, minutes: elapsedMinutes(item.startedAt, item.endedAt), total: formatTotalScore(item.endTotal) })}
        </p>
        {up ? (
          <p className="mt-1.5 text-xs font-bold text-fg">{t("tierUp", { from: item.startTier.displayName, to: item.endTier.displayName })}</p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <p className="font-num text-lg font-semibold text-done-text">
          {item.delta < 0 ? "▼" : "▲"} {formatSigned(item.delta).replace(/^[+]/, "")}
        </p>
        <button
          type="button"
          onClick={onOpen}
          aria-label={t("viewCardAria", { date })}
          className="min-h-9 rounded-lg border border-ctl px-3 text-xs font-semibold text-fg"
        >
          {t("viewCard")}
        </button>
      </div>
    </li>
  );
}
