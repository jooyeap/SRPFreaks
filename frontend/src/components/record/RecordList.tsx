"use client";

import { useId, useState } from "react";
import { StageBadge } from "@/components/table/StageBadge";
import { formatPlayedDate, formatRate, MINUS, toHundredths } from "@/lib/format";
import { bestRecordOf, isEdited, recordOriginText, type RecordResponse } from "@/lib/records";
import { useTranslations } from "next-intl";

/** `94.10%`. 100.00은 다른 화면과 같이 `MAX` */
export function ratePercent(rate: number): string {
  const text = formatRate(rate);
  return text === "MAX" ? text : `${text}%`;
}

/**
 * 기록 창의 `내 기록` 줄.
 * 접혀 있을 때는 최고 기록과 지금 입력한 값의 차이만 보이고, 누르면 이 채보에 남긴 기록이 펼쳐져 고칠 기록을 고른다.
 * 기록이 없으면 아무것도 그리지 않는다.
 */
export function RecordList({
  records,
  editingId,
  rate,
  onEdit,
}: {
  records: readonly RecordResponse[];
  editingId: number | null;
  /** 지금 입력한 달성률. 빈칸이거나 범위 밖이면 null이라 차이를 보이지 않는다 */
  rate: number | null;
  onEdit: (record: RecordResponse) => void;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const best = bestRecordOf(records);
  if (best === null) {
    return null;
  }
  // 소수 오차가 없게 100배 정수끼리 뺀다
  const diff = rate === null ? 0 : (toHundredths(rate) ?? 0) - (toHundredths(best.achievementRate) ?? 0);
  return (
    <div className="border-b border-row-line">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-[46px] w-full items-center justify-between gap-2 text-left text-sm text-fg"
      >
        <span className="shrink-0">{t("Song.myRecord")}</span>
        <span className="flex flex-wrap items-center justify-end gap-x-1.5 text-[13px] text-fg-sub">
          <b className="font-num text-fg">{ratePercent(best.achievementRate)}</b>
          <StageBadge stage={best.stage} />
          {diff !== 0 ? (
            <b className={`font-num ${diff > 0 ? "text-done-text" : "text-danger"}`}>
              <span aria-hidden="true">{diff > 0 ? "▲ " : "▼ "}</span>
              <span>{`${diff > 0 ? "+" : MINUS}${(Math.abs(diff) / 100).toFixed(2)}`}</span>
            </b>
          ) : null}
          {records.length > 1 ? <span>{t("Record.moreRecords", { count: records.length - 1 })}</span> : null}
          <span aria-hidden="true" className="text-[11px]">
            {open ? "▴" : "▾"}
          </span>
        </span>
      </button>
      {open ? (
        <section id={panelId} aria-label={t("Record.listAria")} className="motion-reveal mb-2.5">
          <ul className="rounded-xl bg-table-head px-3">
            {records.map((record) => {
              const editing = editingId === record.id;
              return (
                <li key={record.id} className="flex min-h-11 items-center gap-2 border-b border-row-line text-[13px] last:border-b-0">
                  <b className="w-11 shrink-0 font-num text-[15px] text-fg">{formatRate(record.achievementRate)}</b>
                  <StageBadge stage={record.stage} />
                  {/* 플레이 날짜(내가 입력한 값)와 서버에 등록·수정한 날짜는 다르므로 두 줄로 나눠 보여 준다 */}
                  <span className="flex min-w-0 flex-col py-1 font-num text-xs leading-tight text-fg-dim">
                    <span>{t("Record.playedOn", { date: formatPlayedDate(record.playedAt) })}</span>
                    <span className="text-[11px]">
                      {isEdited(record) ? <span className="font-bold text-fg-sub">{t("Record.editedMark")}</span> : null}
                      {recordOriginText(record, t)}
                    </span>
                  </span>
                  {editing ? (
                    <span className="ml-auto shrink-0 pl-2 font-semibold text-fg-dim">{t("Record.editingNow")}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onEdit(record)}
                      aria-label={t("Record.editRateAria", { rate: formatRate(record.achievementRate) })}
                      className="-mr-3 ml-auto min-h-11 min-w-11 shrink-0 px-3 font-semibold text-fg"
                    >
                      {t("Record.edit")}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="break-keep mt-2 text-xs text-fg-dim">{t("Record.editNote")}</p>
        </section>
      ) : null}
    </div>
  );
}
