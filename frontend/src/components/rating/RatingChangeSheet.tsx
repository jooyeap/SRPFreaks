"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { TierChip } from "@/components/rating/TierChip";
import { chartTierAttrs } from "@/lib/chart-tier";
import { formatRate, formatScore, partLabel } from "@/lib/format";
import {
  DRUM_DIGIT_EM,
  DRUM_FIXED_EM,
  drumCells,
  gaugeFill,
  gaugeModel,
  ratingSheetMotionVars,
  ratingSheetPhaseTimes,
  rollSchedule,
  untilLine,
  type DrumCell,
  type RatingSheetCore,
  type RatingSheetData,
  type SheetListRow,
  type UntilLine,
} from "@/lib/rating-sheet";
import { tierChipLabel } from "@/lib/tier-chip";
import { prefersReducedMotion, ownEvent } from "@/lib/use-exit-presence";
import { useHistoryClose } from "@/lib/use-history-close";

/**
 * 기록 저장 직후 "레이팅 변화 결과 시트"(D119). 값은 모두 lib/rating-sheet.ts의 RatingSheetData로 받아 그리기만 한다(점수·티어를 여기서 새로 계산하지 않는다).
 * 단계(phase)는 시간이 지나며 0→4로 올라가고, CSS 전환이 단계 값에 따라 움직인다:
 *   0 시트 나타남 / 1 리스트 편입 / 2 숫자·게이지 움직임 / 3 착지(델타·칩·띠·테두리) / 4 마무리(카드 티어 색·안내 줄 최종).
 * 움직임 줄이기(prefers-reduced-motion)이면 처음부터 4단계(최종 상태)이고 CSS도 전환을 끈다.
 * 한 번만 뜬다: ✕·확인·바깥 클릭·Esc는 모두 바로 닫는다(닫는 모션 없음). 소리·진동 없음. 숫자 칸은 화면 읽기에서 숨기고(aria-hidden) 최종 문장을 한 번만 읽어 준다.
 * <dialog>(showModal)를 쓴다: 기록 창(<dialog>) 위에 겹쳐 열려도 되고 포커스 가두기·Esc를 브라우저가 처리한다(ConfirmDialog와 같은 방식).
 */
export function RatingChangeSheet({
  data,
  onClose,
  onViewRating,
}: {
  data: RatingSheetData;
  /** 시트만 닫는다(기록 창의 결과 카드는 남는다) */
  onClose: () => void;
  /** `레이팅 보기`: 시트와 기록 창을 닫고 마이페이지 레이팅 탭으로 간다 */
  onViewRating: () => void;
}) {
  const t = useTranslations("RatingSheet");
  const { song, delta, group } = data;
  return (
    <RatingSheetShell
      data={data}
      title={t("title")}
      liveSubject={song.title}
      onClose={onClose}
      onViewRating={onViewRating}
      summary={
        <>
          <div className="min-w-0 flex-1">
            <b className="block truncate text-[13px] font-bold text-fg">
              {song.title}
              <span data-part={song.part} className="ml-1 rounded-full border border-current px-1.5 text-[11px] font-normal [color:var(--part)]">
                {partLabel(song.part)}
              </span>
            </b>
            {t("savedLine", { rate: formatRate(song.rate) })}
          </div>
          <span className="font-num whitespace-nowrap text-right font-semibold text-fg">▲ +{formatScore(delta)}</span>
        </>
      }
      renderList={(phase) => (
        <div>
          <p className="m-0 mb-1 text-xs text-fg-dim">{t(group === "single" ? "listSingle" : "listOther", { limit: data.limit })}</p>
          <ul className="rs-list m-0 list-none p-0" data-testid="rs-list">
            {data.list.map((item) =>
              item.kind === "gap" ? (
                <li key={item.key} className="rs-li" data-gap="true" aria-hidden="true">
                  <div className="rs-li-in">
                    <span>⋯</span>
                  </div>
                </li>
              ) : (
                <ListRow key={item.key} row={item} phase={phase} />
              ),
            )}
          </ul>
        </div>
      )}
    />
  );
}

/**
 * 시트의 연출 본체(D119, 가져오기 D120과 공유). 합계 카드(숫자 드럼·게이지·티어 상승 연출)와 단계(phase) 시계, 닫기·접근성은 여기 한 곳에 둔다.
 * 위쪽 요약 줄(summary)과 아래 목록(renderList)만 쓰는 쪽이 끼운다: 기록 저장은 저장한 곡 한 줄 + 그룹 목록, 가져오기는 저장 곡 수 + 바뀐 곡 목록.
 * renderList는 현재 단계(0~4)를 받아 목록 줄의 열림·접힘을 같은 시계로 맞춘다.
 */
export function RatingSheetShell({
  data,
  title,
  liveSubject,
  summary,
  renderList,
  onClose,
  onViewRating,
}: {
  data: RatingSheetCore;
  /** 머리글(티어가 오르면 `티어가 올랐습니다`로 바뀐다) */
  title: string;
  /** 스크린리더 최종 문장에 넣는 대상(기록 저장은 곡 이름, 가져오기는 저장 곡 수 문장) */
  liveSubject: string;
  summary: ReactNode;
  renderList: (phase: number) => ReactNode;
  onClose: () => void;
  onViewRating: () => void;
}) {
  const t = useTranslations("RatingSheet");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  const [reduced] = useState(() => prefersReducedMotion());
  const [phase, setPhase] = useState(reduced ? 4 : 0);
  const [open, setOpen] = useState(reduced);
  const [live, setLive] = useState("");
  useHistoryClose(true, onClose);

  // 열기: showModal 뒤 확인 버튼에 포커스. 일부 환경(테스트용 가짜 브라우저)에는 showModal이 없어 open 속성으로 대신한다
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    okRef.current?.focus();
  }, []);

  // 단계 시계. 첫 그림이 나온 뒤(다음 프레임) 시트가 나타나고, 이후 단계는 ratingSheetPhaseTimes 시각에 올라간다
  useEffect(() => {
    if (reduced) return;
    const timers: number[] = [];
    timers.push(window.setTimeout(() => setOpen(true), 20));
    ratingSheetPhaseTimes().forEach((at, i) => {
      timers.push(window.setTimeout(() => setPhase(i + 1), at + 20));
    });
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [reduced]);

  const {
    tierBefore,
    tierAfter,
    tierUp,
    totalBefore,
    totalAfter,
    delta,
    group,
  } = data;
  const gauge = useMemo(() => gaugeModel(tierBefore, tierAfter), [tierBefore, tierAfter]);
  const rolling = phase >= 2;
  const landed = phase >= 3;
  const settled = phase >= 4;
  const crossed = tierUp;
  const totalNow = rolling ? totalAfter : totalBefore;
  const fill = gaugeFill(gauge, totalNow);
  const untilBefore = untilLine(tierBefore, totalBefore);
  const untilAfter = untilLine(tierAfter, totalAfter);
  const swapAt = crossed ? settled : landed;

  // 스크린리더용 최종 문장: 시트가 뜬 뒤 한 번만 채운다(role="status"). 숫자 칸이 구르는 동안 여러 번 읽히지 않게 숫자 칸은 aria-hidden이다
  useEffect(() => {
    const text = t("liveSummary", {
      title: tierUp ? t("titleTierUp") : title,
      song: liveSubject,
      before: formatScore(totalBefore),
      after: formatScore(totalAfter),
      delta: formatScore(delta),
      tier: tierAfter.displayName,
    });
    const id = window.setTimeout(() => setLive(text), 50);
    return () => window.clearTimeout(id);
  }, [t, tierUp, title, liveSubject, totalBefore, totalAfter, delta, tierAfter.displayName]);

  const vars = useMemo(() => ratingSheetMotionVars() as CSSProperties, []);
  // 어느 그룹의 소계가 굴러가는가(기록 저장은 한 그룹, 가져오기는 둘 다일 수 있다)
  const changedSingle = group !== "other";
  const changedOther = group !== "single";
  const cardTierKey = crossed && !settled ? tierBefore.key : tierAfter.key;
  const scoreTierKey = crossed && !landed ? tierBefore.key : tierAfter.key;

  return (
    <dialog
      ref={dialogRef}
      aria-label={t("aria")}
      className="rs-dialog"
      style={vars}
      onClose={ownEvent(onClose)}
      onClick={(event) => {
        // 시트 바깥(::backdrop·여백) 클릭: 시트 패널 밖이면 닫는다
        if (!(event.target instanceof Node)) return;
        if (!panelContains(event.target)) onClose();
      }}
    >
      <div className="rs-tint" data-tier={tierAfter.key} data-on={crossed && landed ? "true" : "false"} aria-hidden="true" />
      <div className="rs-wrap" data-rs-outside="true">
        <section className="rs-panel" data-open={open ? "true" : "false"} data-tier={tierAfter.key} data-testid="rating-sheet-panel">
          <div className="rs-ring" data-on={crossed && landed && !settled ? "true" : "false"} aria-hidden="true" />
          <div role="status" className="sr-only">
            {live}
          </div>
          <div className="flex items-center justify-between gap-3">
            <h2 className="rs-title text-[13px] font-medium text-fg-sub" data-up={crossed && landed ? "true" : "false"}>
              <span className="rs-title-a">{title}</span>
              {crossed ? (
                <span className="rs-title-b font-num" data-tier={tierAfter.key} aria-hidden={!landed}>
                  <i className="rs-score-text not-italic">{t("titleTierUp")}</i>
                </span>
              ) : null}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("close")}
              className="-m-1.5 flex size-11 shrink-0 items-center justify-center"
            >
              <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-full border border-ctl text-fg-dim">
                ✕
              </span>
            </button>
          </div>

          <div className="rs-body">
            <div className="flex items-center gap-2.5 rounded-xl bg-table-head px-2.5 py-2 text-xs text-fg-sub">{summary}</div>

            <div className="rs-card tier-card" data-tier={cardTierKey} data-pop={crossed && landed && !settled ? "true" : "false"}>
              <div className="rs-edge" data-tier={tierAfter.key} data-on={crossed && landed && !settled ? "true" : "false"} aria-hidden="true" />
              <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-2">
                <div className="min-w-min flex-1 basis-0">
                  <p className="m-0 text-xs text-fg-dim">{t("totalLabel")}</p>
                  <div className="flex flex-wrap items-baseline gap-2" data-tier={scoreTierKey}>
                    <DrumNumber from={formatScore(totalBefore)} to={formatScore(totalAfter)} rolling={rolling} tinted data-testid="rs-total" />
                    <span className="rs-delta" data-on={landed ? "true" : "false"}>
                      ▲ +{formatScore(delta)}
                    </span>
                  </div>
                </div>
                <div className="rs-chipbox" aria-hidden={undefined}>
                  <span className="rs-chip" data-role="old" data-out={crossed && landed ? "true" : "false"}>
                    <TierChip tier={tierBefore} size="lg" />
                  </span>
                  {crossed ? (
                    <span className="rs-chip" data-role="new" data-in={landed ? "true" : "false"} data-pop={landed ? "true" : "false"}>
                      <TierChip tier={tierAfter} size="lg" />
                    </span>
                  ) : null}
                  {crossed ? (
                    <>
                      <span className="rs-rip" data-tier={tierAfter.key} data-n="1" data-go={landed ? "true" : "false"} aria-hidden="true" />
                      <span className="rs-rip" data-tier={tierAfter.key} data-n="2" data-go={landed ? "true" : "false"} aria-hidden="true" />
                    </>
                  ) : null}
                </div>
              </div>

              <p className="m-0 flex flex-wrap gap-x-4 text-sm text-fg-sub">
                <span>
                  {t("single")}{" "}
                  {changedSingle ? (
                    <DrumNumber from={formatScore(data.singleBefore)} to={formatScore(data.singleAfter)} rolling={rolling} sub />
                  ) : (
                    <b className="font-num font-semibold text-fg">{formatScore(data.singleAfter)}</b>
                  )}
                </span>
                <span>
                  {t("other")}{" "}
                  {changedOther ? (
                    <DrumNumber from={formatScore(data.otherBefore)} to={formatScore(data.otherAfter)} rolling={rolling} sub />
                  ) : (
                    <b className="font-num font-semibold text-fg">{formatScore(data.otherAfter)}</b>
                  )}
                </span>
              </p>

              {gauge.kind !== "none" ? (
                <div className="rs-gauge">
                  <div className="rs-track">
                    <div className="rs-seg" data-seg="a" data-tier={tierBefore.key}>
                      <div style={{ width: `${fill.left * 100}%` }} />
                    </div>
                    <div className="rs-seg" data-seg="b" data-tier={tierAfter.key} data-late={gauge.kind === "range" && gauge.crossed ? "true" : "false"}>
                      <div style={{ width: `${fill.right * 100}%` }} />
                    </div>
                    {gauge.kind === "range" ? <i className="rs-dot" data-pulse={crossed && landed ? "true" : "false"} aria-hidden="true" /> : null}
                  </div>
                  <div className="rs-ticks" aria-hidden="true">
                    <span className="l">
                      {tierChipLabel(gauge.kind === "range" ? gauge.leftName : gauge.name)}
                      <b>{gauge.lo.toLocaleString("en-US")}</b>
                    </span>
                    {gauge.kind === "range" ? (
                      <span className="m">
                        {tierChipLabel(gauge.nextName)}
                        <b>{gauge.hi.toLocaleString("en-US")}</b>
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="rs-until" data-swap={swapAt ? "true" : "false"} data-tier={scoreTierKey}>
                <span className="a" aria-hidden={swapAt}>
                  <UntilText line={untilBefore} />
                </span>
                <span className="b" aria-hidden={!swapAt}>
                  <UntilText line={untilAfter} />
                </span>
              </div>
            </div>

            {crossed ? (
              <div className="rs-band" data-on={landed ? "true" : "false"} data-tier={tierAfter.key}>
                <div className="rs-band-in">
                  <div className="rs-band-body">
                    <span className="rs-band-tt">{t("tierUpBand")}</span>
                    <span className="rs-band-tr">
                      <span className="o">
                        <TierChip tier={tierBefore} size="lg" />
                      </span>
                      <span className="font-num text-fg-dim" aria-hidden="true">
                        →
                      </span>
                      <span className="n">
                        <TierChip tier={tierAfter} size="lg" />
                      </span>
                    </span>
                  </div>
                </div>
              </div>
            ) : null}

            {renderList(phase)}
          </div>

          <div className="rs-foot">
            <button
              ref={okRef}
              type="button"
              onClick={onClose}
              className="min-h-11 flex-1 rounded-xl border border-ctl bg-transparent text-sm text-fg"
            >
              {t("ok")}
            </button>
            <Link
              href="/me?tab=rating"
              onClick={onViewRating}
              className="flex min-h-11 flex-1 items-center justify-center rounded-xl border border-fg bg-fg text-sm font-medium text-page"
            >
              {t("viewRating")}
            </Link>
          </div>
        </section>
      </div>
    </dialog>
  );

  /** 클릭한 곳이 시트 패널 안인가. 패널 밖(여백·배경)이면 false */
  function panelContains(node: Node): boolean {
    const panel = dialogRef.current?.querySelector("section.rs-panel");
    return panel ? panel.contains(node) : false;
  }
}

function UntilText({ line }: { line: UntilLine }) {
  const t = useTranslations("RatingSheet");
  if (line.kind === "top") {
    return (
      <>
        {t("untilTop")} · <b>+{formatScore(line.excess)}</b>
      </>
    );
  }
  return <>{t.rich("untilNext", { name: line.name, n: formatScore(line.remaining), b: (c) => <b>{c}</b> })}</>;
}

/**
 * 자릿수 드럼. 바뀐 칸만 `from` 숫자에서 `to` 숫자까지 세로로 굴러간다(칸마다 70ms씩 늦게 시작, 가장 왼쪽 바뀐 칸은 한 바퀴를 더 돈다, lib/rating-sheet.ts drumCells).
 * 칸 안에는 from → to까지 숫자를 차례로 쌓은 띠가 있고, 구를 때(rolling) 띠를 위로 steps칸 옮긴다. 안 바뀐 칸은 그대로다.
 * tinted: 티어 색 그라데이션을 숫자 전체에 이어 쓴다(칸마다 같은 배경을 칸 위치만큼 밀어 놓는다). 소계(sub)는 보통 글자색이다.
 * 화면 읽기에는 숨긴다(aria-hidden): 최종 값은 시트의 role="status"가 한 번 읽어 준다.
 */
function DrumNumber({
  from,
  to,
  rolling,
  tinted = false,
  sub = false,
  ...rest
}: {
  from: string;
  to: string;
  rolling: boolean;
  tinted?: boolean;
  sub?: boolean;
  "data-testid"?: string;
}) {
  const cells = useMemo(() => drumCells(from, to), [from, to]);
  const schedule = useMemo(() => rollSchedule(cells), [cells]);
  const layout = useMemo(() => cellLayout(cells), [cells]);
  return (
    <span
      className={`${sub ? "rs-sub" : "rs-score"} ${tinted ? "" : "rs-plain"}`}
      aria-hidden="true"
      data-value={rolling ? to : from}
      {...rest}
    >
      {cells.map((cell, i) => (
        <span key={i} className="rs-cell" data-fixed={cell.kind === "fixed" ? "true" : "false"}>
          <span
            className="rs-strip"
            style={stripStyle(cell, schedule[i], rolling)}
          >
            {glyphs(cell).map((g, k) => (
              <i key={k} className="rs-glyph not-italic" style={{ "--gx": layout.x[i], "--gw": layout.total } as CSSProperties}>
                {g}
              </i>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

/** 칸 폭(em)을 CSS(.rs-cell, DRUM_DIGIT_EM·DRUM_FIXED_EM)와 같게 두고 칸 왼쪽 위치와 전체 폭을 구한다(그라데이션을 숫자 전체에 이어 주려는 값) */
function cellLayout(cells: readonly DrumCell[]): { x: number[]; total: number } {
  let x = 0;
  const xs = cells.map((c) => {
    const at = x;
    x += c.kind === "fixed" ? DRUM_FIXED_EM : DRUM_DIGIT_EM;
    return at;
  });
  return { x: xs, total: x };
}

function glyphs(cell: DrumCell): string[] {
  if (cell.kind === "fixed" || cell.steps === 0) return [cell.to];
  const start = Number(cell.from);
  return Array.from({ length: cell.steps + 1 }, (_, k) => String((start + k) % 10));
}

function stripStyle(cell: DrumCell, slot: { delay: number; duration: number } | null, rolling: boolean): CSSProperties {
  if (!slot) return {};
  return {
    transform: rolling ? `translateY(${-cell.steps * 1.2}em)` : "translateY(0)",
    transitionDuration: `${slot.duration}ms`,
    transitionDelay: `${slot.delay}ms`,
  };
}

/** 리스트 한 줄. new = 처음엔 접혀 있다가 1단계에서 열린다, gone = 1단계에서 접힌다. 순위는 1단계에서 저장 후 값으로 바뀐다. */
function ListRow({ row, phase }: { row: SheetListRow; phase: number }) {
  const t = useTranslations("RatingSheet");
  const moved = phase >= 1;
  const collapsed = row.motion === "new" ? !moved : row.motion === "gone" ? moved : false;
  const rank = moved ? (row.afterRank ?? row.beforeRank) : (row.beforeRank ?? row.afterRank);
  return (
    <li
      className="rs-li"
      data-collapsed={collapsed ? "true" : "false"}
      data-hl={row.saved && row.motion !== "gone" ? "true" : "false"}
      data-motion={row.motion}
      aria-hidden={collapsed ? true : undefined}
    >
      <div className="rs-li-in">
        <span className="rs-vb" {...chartTierAttrs(row.score)} aria-hidden="true" />
        <span className="rs-rk">{rank}</span>
        <span className="rs-nm">{row.title}</span>
        {row.entered && row.motion === "new" ? <span className="rs-tag">{t("newTag")}</span> : null}
        <span className="rs-sc">{formatScore(row.score)}</span>
      </div>
    </li>
  );
}
