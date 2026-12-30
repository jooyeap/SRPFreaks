"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useOptionalUser } from "@/components/AuthProvider";
import type { Translator } from "@/i18n/translator";
import type { SkillResponse } from "@/lib/api-types";
import { buildCardModel, CARD_LAYOUTS, cardFileName, type CardLayout, type CardOptions } from "@/lib/rating-card";
import { renderRatingCard } from "@/lib/rating-card-draw";
import { useJackets } from "@/lib/jackets";
import { useHistoryClose } from "@/lib/use-history-close";
import { useExitPresence, type ExitPresence, ownEvent } from "@/lib/use-exit-presence";

/**
 * 레이팅 카드 이미지 저장 (D44). 버튼을 누르면 창이 열리고, 브라우저 캔버스로 PNG를 만들어 미리 보여 준다. 서버로 아무것도 보내지 않는다.
 *
 * 미리보기는 `toDataURL`(data: 주소)로 보인다 — CSP가 `img-src 'self' data:`라 blob: 주소는 막히기 때문이다.
 * 저장은 `toBlob` + 임시 <a download> 클릭이다. iOS Safari처럼 download가 안 먹는 브라우저를 위해 "이미지를 길게 눌러 저장" 안내를 둔다.
 */
export function RatingCardButton({ skill, className, label }: { skill: SkillResponse; className?: string; label?: string }) {
  const render = useCallback<CardRenderer>((layout, t, options) => renderRatingCard(buildCardModel(layout, skill, t, options)), [skill]);
  if (skill.single.length + skill.other.length === 0) {
    return null;
  }
  return (
    <CardImageButton className={className} label={label}>
      {(dialog) => <RatingCardDialog render={render} {...dialog} />}
    </CardImageButton>
  );
}

/** 고른 배치와 옵션으로 카드를 그린다. 값이 같으면 같은 함수여야 한다(바뀌면 다시 그린다). */
type CardRenderer = (layout: CardLayout, t: Translator, options: CardOptions) => Promise<HTMLCanvasElement>;

/** 버튼이 여는 창에 넘기는 값. 창은 CardDialogShell에 그대로 넘긴다 */
export interface CardDialogProps {
  open: boolean;
  dialogProps: ExitPresence["dialogProps"];
  onClose: () => void;
}

/** 버튼과 창 여닫기. 지금 시즌 카드와 다음 시즌 모드의 카드(D133)가 함께 쓰고, 창의 내용만 다르다. */
export function CardImageButton({ children, className, label }: { children: (dialog: CardDialogProps) => ReactNode; className?: string; label?: string }) {
  const t = useTranslations("RatingCard");
  const [open, setOpen] = useState(false);
  // 닫힘 모션(D82, 모션 PR 4): 닫아도 나가는 모션이 끝날 때까지 창을 남긴다(Hook은 early return 앞에서 부른다)
  const exit = useExitPresence(open, { onRequestClose: () => setOpen(false) });
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className ?? "h-11 self-start rounded-xl border border-ctl px-4 text-sm font-bold text-fg-sub hover:text-fg"}
      >
        {label ?? t("open")}
      </button>
      {exit.present ? children({ open, dialogProps: exit.dialogProps, onClose: () => setOpen(false) }) : null}
    </>
  );
}

/** 창의 틀(제목, 뒤로 가기·바깥 누르기로 닫기). 지금 시즌과 다음 시즌 모드의 카드 창이 함께 쓴다. */
export function CardDialogShell({ open, dialogProps, onClose, children }: CardDialogProps & { children: ReactNode }) {
  const t = useTranslations("RatingCard");
  const ref = useRef<HTMLDialogElement>(null);
  // 이 컴포넌트는 창이 열려 있는 동안(그리고 닫히는 모션 동안)만 그려진다. open이 false가 되면 모션 중이라도 history 칸을 바로 걷어낸다. 뒤로 가기를 누르면 이 창만 닫힌다(lib/history-layers.ts)
  useHistoryClose(open, onClose);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // 일부 환경(테스트용 가짜 브라우저)에는 showModal이 없어서 open 속성으로 대신한다
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="rating-card-title"
      onClose={ownEvent(onClose)}
      {...dialogProps}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className="m-auto max-h-[92dvh] w-[min(56rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-line bg-card p-4 text-fg backdrop:bg-black/60 sm:p-5"
    >
      <h2 id="rating-card-title" className="text-lg font-extrabold">
        {t("dialogTitle")}
      </h2>

      {children}
    </dialog>
  );
}

/** PNG를 내려받는다. */
export function saveCardBlob(blob: Blob, now: Date): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = cardFileName(now);
  a.click();
  // 클릭 직후 바로 해제하면 일부 브라우저가 저장을 못 하므로 조금 뒤에 해제한다
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

type Status = "preparing" | "ready" | "failed";

function RatingCardDialog({ render, open, dialogProps, onClose }: CardDialogProps & { render: CardRenderer }) {
  const t = useTranslations();
  const user = useOptionalUser();
  const [layout, setLayout] = useState<CardLayout>("landscape");
  const [showName, setShowName] = useState(true);
  // 그린 결과는 "어떤 옵션으로 그렸는지(key)"와 함께 보관한다. 옵션이 바뀌면 key가 달라져 자동으로 "만드는 중"이 된다
  // (effect 안에서 setState로 상태를 되돌리지 않아도 된다).
  const [result, setResult] = useState<{ key: string; dataUrl: string | null } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // 날짜는 창을 연 시점으로 고정한다(옵션을 바꿀 때마다 시각이 바뀌지 않게)
  const [now] = useState(() => new Date());

  const nickname = showName ? (user?.nickname ?? null) : null;
  const { visible: jacketsVisible, urlOf: jacketUrlOf } = useJackets();
  const key = `${layout}|${nickname ?? ""}|${jacketsVisible ? "j" : ""}`;
  const status: Status = result?.key !== key ? "preparing" : result.dataUrl ? "ready" : "failed";
  const dataUrl = status === "ready" ? result?.dataUrl : null;
  // t는 렌더마다 새로 만들어질 수 있어 창을 연 때의 것을 고정한다(창이 열린 동안 언어는 바뀌지 않는다).
  // 그림은 key(배치·닉네임)가 바뀔 때만 다시 만든다.
  const [translate] = useState(() => t);

  useEffect(() => {
    let cancelled = false;
    // 재킷(D54): 화면에 재킷이 보이는 설정일 때만 카드에도 그린다
    render(layout, translate, { nickname, now, jacketUrlOf: jacketsVisible ? jacketUrlOf : undefined })
      .then((canvas) => {
        if (cancelled) return;
        canvasRef.current = canvas;
        setResult({ key, dataUrl: canvas.toDataURL("image/png") });
      })
      .catch(() => {
        if (!cancelled) setResult({ key, dataUrl: null });
      });
    return () => {
      cancelled = true;
    };
  }, [key, layout, nickname, render, now, translate, jacketsVisible, jacketUrlOf]);

  function download() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) {
        setResult({ key, dataUrl: null });
        return;
      }
      saveCardBlob(blob, now);
    }, "image/png");
  }

  return (
    <CardDialogShell open={open} dialogProps={dialogProps} onClose={onClose}>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="radiogroup" aria-label={t("RatingCard.layoutLabel")} className="flex gap-2">
          {CARD_LAYOUTS.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={layout === value}
              onClick={() => setLayout(value)}
              className={`h-10 rounded-xl border px-4 text-sm font-bold ${
                layout === value ? "border-fg text-fg" : "border-ctl text-fg-sub hover:text-fg"
              }`}
            >
              {value === "landscape" ? t("RatingCard.layoutLandscape") : t("RatingCard.layoutPortrait")}
            </button>
          ))}
        </div>
        {user?.nickname ? (
          <label className="flex items-center gap-2 text-sm text-fg-sub">
            <input type="checkbox" checked={showName} onChange={(event) => setShowName(event.target.checked)} />
            {t("RatingCard.showNickname")}
          </label>
        ) : null}
      </div>

      <div className="mt-3 flex min-h-40 items-center justify-center rounded-xl bg-bg p-2">
        {status === "failed" ? (
          <p role="alert" className="text-sm text-danger">
            {t("RatingCard.failed")}
          </p>
        ) : dataUrl && status === "ready" ? (
          // eslint-disable-next-line @next/next/no-img-element -- data: 주소의 미리보기라 next/image가 필요 없다
          <img src={dataUrl} alt={t("RatingCard.previewAlt")} className="max-h-[60dvh] w-auto max-w-full object-contain" />
        ) : (
          <p role="status" className="text-sm text-fg-sub">
            {t("RatingCard.preparing")}
          </p>
        )}
      </div>

      <p className="break-keep mt-2 text-xs text-fg-sub">{t("RatingCard.hint")}</p>

      <div className="mt-4 flex gap-2.5">
        <button
          type="button"
          onClick={onClose}
          className="h-11 flex-1 rounded-xl border border-ctl text-sm font-bold text-fg-sub hover:text-fg"
        >
          {t("RatingCard.close")}
        </button>
        <button
          type="button"
          onClick={download}
          disabled={status !== "ready"}
          className="h-11 flex-1 rounded-xl border border-fg text-sm font-bold disabled:opacity-60"
        >
          {t("RatingCard.download")}
        </button>
      </div>
    </CardDialogShell>
  );
}
