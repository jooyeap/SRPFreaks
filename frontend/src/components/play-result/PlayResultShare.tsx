"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useOptionalUser } from "@/components/AuthProvider";
import { useToast } from "@/components/Toast";
import { useShowJacketsSetting, useSiteJacketUrlOf } from "@/lib/jackets";
import type { PlaySettlement } from "@/lib/play-result";
import {
  buildShareModel,
  buildShareText,
  defaultShareOptions,
  selectShareRows,
  SHARE_SCOPES,
  shareFileName,
  type ShareOptions,
  type ShareScope,
} from "@/lib/play-result-share";
import {
  canCopyImage,
  canCopyText,
  canShareImageFile,
  canvasToBlob,
  copyImageToClipboard,
  isShareCancelled,
} from "@/lib/play-result-share-actions";
import { renderShareCard } from "@/lib/play-result-share-draw";
import { useHistoryClose } from "@/lib/use-history-close";
import { ownEvent } from "@/lib/use-exit-presence";

type Status = "preparing" | "ready" | "failed";

/**
 * 플레이 결산 공유 시트(D130). 범위·표시 항목을 고르면 브라우저 캔버스로 이미지를 만들어 미리 보여 준다.
 * 서버로 보내는 것은 없다. 이전에 고른 값은 기억하지 않아서 열 때마다 기본값(레이팅이 변한 곡만, 닉네임·곡 정보 켜짐)으로 시작한다.
 * 미리보기는 `toDataURL`(CSP가 `img-src 'self' data:`라 blob: 주소는 막힌다), 저장·공유·복사는 `toBlob`이다(D44와 같다).
 */
export function PlayResultShare({ settlement, onClose }: { settlement: PlaySettlement; onClose: () => void }) {
  const t = useTranslations();
  const toast = useToast();
  const user = useOptionalUser();
  const dialogRef = useRef<HTMLDialogElement>(null);
  useHistoryClose(true, onClose);

  const personalJacket = useShowJacketsSetting();
  // 사이트 설정이 꺼져 있으면 undefined: 재킷 스위치를 보이지 않고 이미지에도 그리지 않는다
  const siteJacketUrlOf = useSiteJacketUrlOf();
  const siteJacketsOn = siteJacketUrlOf !== undefined;

  const [options, setOptions] = useState<ShareOptions>(() => defaultShareOptions(personalJacket));
  const nickname = user?.nickname ?? null;
  const [result, setResult] = useState<{ key: string; dataUrl: string | null; canvas: HTMLCanvasElement | null } | null>(null);
  // 브라우저 기능 확인은 화면이 뜬 뒤에 한다(서버 그림과 어긋나지 않게)
  const [support, setSupport] = useState({ share: false, copyImage: false, copyText: false });

  // t는 렌더마다 새로 만들어질 수 있어 시트를 연 때의 것을 고정한다(열려 있는 동안 언어는 바뀌지 않는다)
  const [translate] = useState(() => t);

  const model = useMemo(
    () => buildShareModel({ settlement, options, nickname, jacketUrlOf: siteJacketUrlOf, t: translate }),
    [settlement, options, nickname, siteJacketUrlOf, translate],
  );
  // 모델의 내용이 같으면 다시 그리지 않도록 그림의 열쇠는 값으로 만든다
  const key = JSON.stringify(model);
  const status: Status = result?.key !== key ? "preparing" : result.dataUrl ? "ready" : "failed";
  const dataUrl = status === "ready" ? result?.dataUrl : null;
  const empty = selectShareRows(settlement, options.scope).length === 0;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // 일부 환경(테스트용 가짜 브라우저)에는 showModal이 없어서 open 속성으로 대신한다
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    setSupport({ share: canShareImageFile(), copyImage: canCopyImage(), copyText: canCopyText() });
  }, []);

  useEffect(() => {
    let cancelled = false;
    renderShareCard(model)
      .then((canvas) => {
        if (cancelled) return;
        setResult({ key, dataUrl: canvas.toDataURL("image/png"), canvas });
      })
      .catch(() => {
        if (!cancelled) setResult({ key, dataUrl: null, canvas: null });
      });
    return () => {
      cancelled = true;
    };
    // model은 key(값)가 같으면 같은 그림이라 key만 본다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const setOption = <K extends keyof ShareOptions>(name: K, value: ShareOptions[K]) => setOptions((prev) => ({ ...prev, [name]: value }));
  // 그린 캔버스는 상태에 함께 둔다(렌더 중에 ref를 읽지 않기 위해)
  const canvas = status === "ready" ? (result?.canvas ?? null) : null;
  const ready = canvas !== null;

  async function save() {
    if (!canvas) return;
    try {
      const blob = await canvasToBlob(canvas);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = shareFileName(settlement.startedAt);
      a.click();
      // 클릭 직후 바로 해제하면 일부 브라우저가 저장을 못 하므로 조금 뒤에 해제한다
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast(t("PlayShare.saved"));
    } catch {
      toast(t("PlayShare.saveFailed"), { kind: "error" });
    }
  }

  async function share() {
    if (!canvas) return;
    try {
      const blob = await canvasToBlob(canvas);
      await navigator.share({ files: [new File([blob], shareFileName(settlement.startedAt), { type: "image/png" })] });
    } catch (error) {
      // 공유 창을 그냥 닫은 것은 실패가 아니다
      if (!isShareCancelled(error)) toast(t("PlayShare.shareFailed"), { kind: "error" });
    }
  }

  async function copyImage() {
    if (!canvas) return;
    try {
      await copyImageToClipboard(canvasToBlob(canvas));
      toast(t("PlayShare.imageCopied"));
    } catch {
      toast(t("PlayShare.imageCopyFailed"), { kind: "error" });
    }
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(buildShareText({ settlement, options, t: translate }));
      toast(t("PlayShare.textCopied"));
    } catch {
      toast(t("PlayShare.textCopyFailed"), { kind: "error" });
    }
  }

  const buttonClass = "h-11 min-w-0 flex-1 basis-[45%] rounded-xl border border-ctl px-3 text-sm font-bold text-fg disabled:opacity-60";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="play-share-title"
      onClose={ownEvent(onClose)}
      onClick={(event) => {
        // 창 바깥(::backdrop) 클릭은 dialog 자신이 target이 된다
        if (event.target === dialogRef.current) onClose();
      }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 mx-auto max-h-[92dvh] w-full max-w-[34rem] overflow-y-auto rounded-t-2xl border border-line bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-fg backdrop:bg-black/60"
    >
      <h2 id="play-share-title" className="text-base font-bold text-fg">
        {t("PlayShare.title")}
      </h2>

      <div role="radiogroup" aria-label={t("PlayShare.scopeLabel")} className="mt-3 flex gap-1 rounded-xl bg-table-head p-1">
        {SHARE_SCOPES.map((scope: ShareScope) => (
          <button
            key={scope}
            type="button"
            role="radio"
            aria-checked={options.scope === scope}
            onClick={() => setOption("scope", scope)}
            className={`min-h-11 min-w-0 flex-1 rounded-lg px-2 text-sm font-bold ${options.scope === scope ? "border border-fg bg-card text-fg" : "text-fg-sub"}`}
          >
            {scope === "changed" ? t("PlayShare.scopeChanged") : t("PlayShare.scopeAll")}
          </button>
        ))}
      </div>
      {empty ? (
        <p role="status" className="mt-2 text-xs text-fg-sub">
          {t("PlayShare.emptyHint")}
        </p>
      ) : null}

      <div className="mt-3 flex min-h-40 items-center justify-center rounded-xl bg-bg p-2">
        {status === "failed" ? (
          <p role="alert" className="text-sm text-danger">
            {t("PlayShare.failed")}
          </p>
        ) : dataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- data: 주소의 미리보기라 next/image가 필요 없다
          <img src={dataUrl} alt={t("PlayShare.previewAlt")} className="max-h-[50dvh] w-auto max-w-full object-contain" />
        ) : (
          <p role="status" className="text-sm text-fg-sub">
            {t("PlayShare.preparing")}
          </p>
        )}
      </div>

      <fieldset className="mt-3 flex flex-col">
        <legend className="sr-only">{t("PlayShare.optionsLabel")}</legend>
        {nickname ? <SwitchRow label={t("PlayShare.nickname")} checked={options.nickname} onChange={(v) => setOption("nickname", v)} /> : null}
        <SwitchRow label={t("PlayShare.songInfo")} checked={options.songInfo} onChange={(v) => setOption("songInfo", v)} />
        {siteJacketsOn ? (
          <>
            {/* 곡 정보를 끄면 재킷으로 곡을 알 수 있어서 재킷도 함께 막는다 */}
            <SwitchRow
              label={t("PlayShare.jacket")}
              checked={options.jacket && options.songInfo}
              disabled={!options.songInfo}
              onChange={(v) => setOption("jacket", v)}
            />
            <p className="pb-1 text-xs text-fg-dim">{t("PlayShare.jacketWarn")}</p>
          </>
        ) : null}
      </fieldset>

      <div role="group" aria-label={t("PlayShare.actionsLabel")} className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void save()} disabled={!ready} className="h-11 w-full rounded-xl bg-chip-on-bg px-3 text-sm font-bold text-chip-on-fg disabled:opacity-60">
          {t("PlayShare.save")}
        </button>
        {support.share ? (
          <button type="button" onClick={() => void share()} disabled={!ready} className={buttonClass}>
            {t("PlayShare.share")}
          </button>
        ) : null}
        {support.copyImage ? (
          <button type="button" onClick={() => void copyImage()} disabled={!ready} className={buttonClass}>
            {t("PlayShare.copyImage")}
          </button>
        ) : null}
        {support.copyText ? (
          <button type="button" onClick={() => void copyText()} className={buttonClass}>
            {t("PlayShare.copyText")}
          </button>
        ) : null}
      </div>

      <p className="mt-2 text-center text-xs text-fg-dim">{t("PlayShare.hint")}</p>
      <button type="button" onClick={onClose} className="mt-3 h-11 w-full rounded-xl border border-ctl text-sm font-bold text-fg-sub hover:text-fg">
        {t("PlayShare.close")}
      </button>
    </dialog>
  );
}

/**
 * 라벨이 붙은 스위치 한 줄. 모양은 설정 화면(JacketDisplayForm)과 같다.
 * 스위치가 작아서 줄 전체(높이 44px)를 label로 감싼다: 어디를 눌러도 바뀐다.
 * 켜짐/꺼짐은 role="switch"의 aria-checked로 전한다.
 */
function SwitchRow({ label, checked, disabled = false, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (value: boolean) => void }) {
  const labelId = useId();
  return (
    <label className={`flex min-h-11 items-center justify-between gap-3 text-sm ${disabled ? "text-fg-dim" : "cursor-pointer text-fg"}`}>
      <span id={labelId} className="min-w-0">
        {label}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-lg border border-ctl motion-switch-track disabled:opacity-60 ${checked ? "bg-chip-on-bg" : "bg-table-head"}`}
      >
        <span
          aria-hidden="true"
          className={`absolute top-0.5 left-0.5 h-4.5 w-4.5 rounded-full motion-switch-thumb ${checked ? "translate-x-5 bg-chip-on-fg" : "bg-fg-dim"}`}
        />
      </button>
    </label>
  );
}
