"use client";

import { useEffect, useId, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { bandRangeText } from "@/lib/chart-stats-bands";

/**
 * 서열표 분석의 `읽는 법` 시트(D122, 시안 ⑦). 숫자·막대가 무엇을 뜻하는지 정의를 이 한 곳에 둔다.
 * 문구는 시안 그대로다. 마지막 항목(`집계 기준`)은 곡 목록 이전부터 있던 설명이라 그대로 이어 붙였다.
 * 기호(막대·박스·점선 …)는 색이 아니라 모양으로 구분하고, 색은 토큰만 쓴다.
 */

type SymKind = "bar" | "box" | "median" | "mean" | "fold" | "dbox" | "dbar" | "dot";

const SYM_CLASS: Record<SymKind, string> = {
  bar: "h-2 w-[34px] rounded bg-fg-dim",
  box: "h-4 w-[34px] rounded-[3px] border-2 border-fg-dim bg-table-head",
  median: "h-4 w-[3px] rounded-[1px] bg-fg",
  mean: "h-2.5 w-2.5 rotate-45 bg-fg-sub",
  fold: "h-4 w-0 border-l-2 border-dotted border-fg",
  dbox: "h-4 w-[34px] rounded-[3px] border-2 border-dashed border-fg-dim opacity-75",
  dbar: "h-2 w-[34px] rounded border-[1.5px] border-dashed border-fg-dim",
  dot: "h-[9px] w-[9px] rounded-full bg-fg-dim",
};

function Sym({ kind }: { kind: SymKind }) {
  return (
    <span aria-hidden="true" className="inline-flex h-4 min-w-[34px] items-center justify-center">
      <span className={`inline-block ${SYM_CLASS[kind]}`} />
    </span>
  );
}

function Item({ symbols, title, children }: { symbols?: ReactNode; title: ReactNode; children: ReactNode }) {
  return (
    <>
      <dt className="mt-[11px] flex items-center gap-2 text-[13px] font-semibold text-fg first:mt-0">
        {symbols}
        {title}
      </dt>
      <dd className="mt-[3px] text-xs text-fg-dim">{children}</dd>
    </>
  );
}

/** 시트 설명에 쓰는 구간 범위 글자: `~7,000 · 7,000~10,000 · 10,000~`(티어 표에서 읽은 경계). */
function bandRangesText(): string {
  return (["low", "mid", "high"] as const).map((band) => bandRangeText(band)).join(" · ");
}

/** 머리의 `?` 버튼. 눌러서 시트를 열고 닫는다. */
export function ChartStatsHelpButton({ open, onToggle, controls }: { open: boolean; onToggle: () => void; controls: string }) {
  const t = useTranslations("ChartStats");
  return (
    <button
      type="button"
      aria-label={t("helpOpenAria")}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className="relative inline-grid h-5 w-5 place-items-center rounded-full border border-ctl text-[11px] font-semibold text-fg-dim after:absolute after:-inset-3 after:content-['']"
    >
      <span aria-hidden="true">?</span>
    </button>
  );
}

/** 시트의 항목 이름. `focus`로 하나를 주면 그 항목이 맨 위로 온다(화면마다 `?`가 자기 숫자의 설명을 먼저 보이게, D123). */
export type HelpItemKey = "bar" | "box" | "median" | "folder" | "n" | "low" | "bands" | "basis";

const ITEM_ORDER: readonly HelpItemKey[] = ["bar", "box", "median", "folder", "n", "low", "bands", "basis"];

export function ChartStatsHelpSheet({
  id,
  onClose,
  meta,
  focus,
}: {
  id: string;
  onClose: () => void;
  meta: { minPlayers: number; minFolderCharts: number };
  focus?: HelpItemKey;
}) {
  const t = useTranslations("ChartStats");
  const titleId = useId();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const items: Record<HelpItemKey, ReactNode> = {
    bar: (
      <Item key="bar" symbols={<Sym kind="bar" />} title={t("sheetBarTitle")}>
        {t("sheetBarBody")}
      </Item>
    ),
    box: (
      <Item key="box" symbols={<Sym kind="box" />} title={t("sheetBoxTitle")}>
        {t("sheetBoxBody")}
      </Item>
    ),
    median: (
      <Item
        key="median"
        symbols={<Sym kind="median" />}
        title={
          <>
            {t("sheetMedianTitle")} <Sym kind="mean" />
            {t("sheetMeanTitle")}
          </>
        }
      >
        {t("sheetMedianBody")}
      </Item>
    ),
    folder: (
      <Item key="folder" symbols={<Sym kind="fold" />} title={t("sheetFolderTitle")}>
        {t("sheetFolderBody")}
      </Item>
    ),
    n: (
      <Item key="n" title={t("sheetNTitle")}>
        {t("sheetNBody")}
      </Item>
    ),
    low: (
      <Item
        key="low"
        symbols={
          <>
            <Sym kind="dbox" />
            <Sym kind="dbar" />
            <Sym kind="dot" />
          </>
        }
        title={t("sheetLowTitle")}
      >
        {t("sheetLowBody")}
      </Item>
    ),
    bands: (
      <Item key="bands" title={t("sheetBandsTitle")}>
        {t("sheetBandsBody", { range: bandRangesText(), min: meta.minPlayers })}
      </Item>
    ),
    basis: (
      <Item key="basis" title={t("helpTitle")}>
        {t("helpBody", { min: meta.minPlayers, minFolder: meta.minFolderCharts })}
      </Item>
    ),
  };
  const order = focus ? [focus, ...ITEM_ORDER.filter((key) => key !== focus)] : ITEM_ORDER;

  return (
    <section id={id} aria-labelledby={titleId} className="rounded-xl border border-line bg-card p-3">
      <h2 className="mb-2 flex items-center justify-between text-sm font-bold text-fg">
        <span id={titleId}>{t("sheetTitle")}</span>
        <button
          type="button"
          aria-label={t("sheetCloseAria")}
          onClick={onClose}
          className="relative inline-grid h-5 w-5 place-items-center rounded-full border border-ctl text-[11px] font-semibold text-fg-dim after:absolute after:-inset-3 after:content-['']"
        >
          <span aria-hidden="true">✕</span>
        </button>
      </h2>
      <dl>{order.map((key) => items[key])}</dl>
      <p className="mt-3 rounded-lg border border-line bg-table-head p-2 text-xs text-fg-dim">{t("sheetWarn")}</p>
    </section>
  );
}
