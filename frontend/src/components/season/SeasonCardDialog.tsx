"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useOptionalUser } from "@/components/AuthProvider";
import { CardDialogShell, type CardDialogProps, saveCardBlob } from "@/components/rating/RatingCardDialog";
import { useJackets } from "@/lib/jackets";
import type { NextSeasonRatingResponse } from "@/lib/next-season";
import { buildSeasonCardModel, SEASON_CARD_DESIGNS, seasonCardLayouts, seasonCardStyle } from "@/lib/season-card";
import { readSeasonCardChoice, saveSeasonCardChoice, type SeasonCardChoice } from "@/lib/season-card-choice";
import { renderSeasonCard } from "@/lib/season-card-draw";

const DESIGN_KEYS = { basic: "RatingCard.designBasic", jacket: "RatingCard.designJacket", list: "RatingCard.designList" } as const;
const LAYOUT_KEYS = { landscape: "RatingCard.layoutLandscape", portrait: "RatingCard.layoutPortrait" } as const;
const PNG_PREFIX = "data:image/png;base64,";

/** 그린 PNG(data: 주소). 재료(목록, 재킷 주소)가 바뀌면 모두 버린다 */
interface Drawn {
  data: NextSeasonRatingResponse;
  urlOf: (songId: number) => string | null;
  images: Readonly<Record<string, string>>;
}

/**
 * 다음 시즌 모드의 카드 이미지 창(D133). 디자인과 방향을 고를 때마다 본인 데이터로 다시 그린다.
 *
 * 이미 그린 것은 창이 열려 있는 동안 다시 쓴다. 이때 캔버스가 아니라 압축된 PNG만 들고 있고 캔버스는 바로 비운다
 * (1080×2915 캔버스 한 장이 약 12MB라 여러 장이면 휴대폰에서 부담이 된다). 저장도 이 PNG로 한다.
 */
export function SeasonCardDialog({ data, ...dialog }: CardDialogProps & { data: NextSeasonRatingResponse }) {
  const t = useTranslations();
  const user = useOptionalUser();
  const { visible: jacketsVisible, urlOf } = useJackets();
  const [choice, setChoice] = useState(readSeasonCardChoice);
  const [showName, setShowName] = useState(true);
  const [drawn, setDrawn] = useState<Drawn>({ data, urlOf, images: {} });
  const [failedKey, setFailedKey] = useState<string | null>(null);
  // 날짜와 번역기는 창을 연 시점의 것으로 고정한다(지금 시즌 창과 같다)
  const [now] = useState(() => new Date());
  const [translate] = useState(() => t);

  const nickname = showName ? (user?.nickname ?? null) : null;
  const style = seasonCardStyle(choice.design, choice.layout);
  const layouts = seasonCardLayouts(choice.design);
  const key = `${style}|${jacketsVisible ? "j" : ""}|${nickname ?? ""}`;
  const image = drawn.data === data && drawn.urlOf === urlOf ? drawn.images[key] : undefined;
  const failed = !image && failedKey === key;

  useEffect(() => {
    if (image) return;
    // 다른 것을 고르면 앞의 그리기는 취소되고 결과도 버린다. 그래서 늘 마지막에 고른 것만 보인다
    const abort = new AbortController();
    renderSeasonCard(buildSeasonCardModel(style, data, translate, { nickname, now, jacketUrlOf: jacketsVisible ? urlOf : undefined }), abort.signal)
      .then((canvas) => {
        if (abort.signal.aborted) return;
        const png = canvas.toDataURL("image/png");
        canvas.width = 0;
        canvas.height = 0;
        // 캔버스가 브라우저 한도를 넘으면 던지지 않고 빈 주소(`data:,`)를 준다
        if (!png.startsWith(PNG_PREFIX)) throw new Error("canvas is too large");
        setDrawn((prev) => ({ data, urlOf, images: { ...(prev.data === data && prev.urlOf === urlOf ? prev.images : {}), [key]: png } }));
      })
      .catch(() => {
        if (!abort.signal.aborted) setFailedKey(key);
      });
    return () => abort.abort();
  }, [image, key, style, data, nickname, now, translate, jacketsVisible, urlOf]);

  function choose(next: SeasonCardChoice) {
    setChoice(next);
    setFailedKey(null);
    saveSeasonCardChoice(next);
  }

  function download() {
    if (!image) return;
    // CSP의 connect-src가 data: 주소의 fetch를 막으므로 직접 푼다
    const bytes = Uint8Array.from(atob(image.slice(PNG_PREFIX.length)), (ch) => ch.charCodeAt(0));
    saveCardBlob(new Blob([bytes], { type: "image/png" }), now);
  }

  return (
    <CardDialogShell {...dialog}>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <RadioRow
          label={t("RatingCard.designLabel")}
          options={SEASON_CARD_DESIGNS.map((value) => ({ value, text: t(DESIGN_KEYS[value]) }))}
          value={choice.design}
          onChange={(design) => choose({ ...choice, design })}
        />
        <RadioRow
          label={t("RatingCard.directionLabel")}
          options={layouts.map((value) => ({ value, text: t(LAYOUT_KEYS[value]) }))}
          value={layouts.length === 1 ? layouts[0] : choice.layout}
          onChange={(layout) => {
            // 목록의 하나뿐인 `세로`는 눌러도 재킷·기본에서 고른 방향을 바꾸지 않는다
            if (layouts.length > 1) choose({ ...choice, layout });
          }}
        />
      </div>
      {user?.nickname ? (
        <label className="mt-3 flex w-fit items-center gap-2 text-sm text-fg-sub">
          <input
            type="checkbox"
            checked={showName}
            onChange={(event) => {
              setShowName(event.target.checked);
              setFailedKey(null);
            }}
          />
          {t("RatingCard.showNickname")}
        </label>
      ) : null}

      {/* 높이를 고정해 고를 때마다 창이 출렁이지 않게 한다. 뺀 값은 이 칸을 뺀 창의 높이라 저장 버튼까지 한 화면에 들어온다 */}
      <div className="mt-3 flex h-[clamp(11rem,calc(92dvh-23.5rem),40rem)] items-center justify-center rounded-xl bg-page p-2 sm:h-[clamp(11rem,calc(92dvh-18.5rem),40rem)]">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- data: 주소의 미리보기라 next/image가 필요 없다
          <img src={image} alt={t("RatingCard.previewAlt")} className="max-h-full max-w-full object-contain" />
        ) : failed ? (
          <p role="alert" className="text-sm text-danger">
            {t("RatingCard.failed")}
          </p>
        ) : (
          <p role="status" className="text-sm text-fg-sub">
            {t("RatingCard.preparing")}
          </p>
        )}
      </div>

      <p className="mt-2 break-keep text-xs text-fg-sub">{t("RatingCard.hint")}</p>
      <div className="mt-3 flex gap-2.5">
        <button type="button" onClick={dialog.onClose} className="h-11 flex-1 rounded-xl border border-ctl text-sm font-bold text-fg-sub hover:text-fg">
          {t("RatingCard.close")}
        </button>
        <button type="button" onClick={download} disabled={!image} className="h-11 flex-1 rounded-xl border border-fg text-sm font-bold disabled:opacity-60">
          {t("RatingCard.download")}
        </button>
      </div>
    </CardDialogShell>
  );
}

function RadioRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; text: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <p aria-hidden className="mb-1.5 text-xs text-fg-sub">
        {label}
      </p>
      <div role="radiogroup" aria-label={label} className="flex gap-2">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            onClick={() => onChange(option.value)}
            className={`h-11 min-w-0 flex-1 rounded-xl border text-[13px] font-bold ${
              option.value === value ? "border-fg bg-fg text-page" : "border-ctl text-fg-sub hover:text-fg"
            }`}
          >
            {option.text}
          </button>
        ))}
      </div>
    </div>
  );
}
