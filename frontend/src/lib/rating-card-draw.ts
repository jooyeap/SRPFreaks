import {
  accentColor,
  CARD_FRAME,
  type CardModel,
  type CardTierStyle,
  type CardTileView,
  fitTitle,
  PART_TEXT_COLORS,
  truncateText,
} from "@/lib/rating-card";
import { TIER_CHIP_SIZES, type TierChipSpec, tierChipDarkens, tierChipHighlight, tierChipLabel, tierChipOf, tierChipWidth } from "@/lib/tier-chip";

/**
 * 레이팅 카드 모델(lib/rating-card.ts)을 캔버스에 그린다. 위치·문구·색은 모델이 이미 정했으므로 여기서는 "그리기"만 한다.
 * 카드는 사이트 테마와 상관없이 다크 고정이다.
 */

export const BG = "#0f1218";
/** 곡 타일 바탕(다크 고정). 타일 안 글자색 대비는 이 값 기준이다 */
export const CARD_PANEL = "#171c26";
export const LINE = "#2a3142";
export const TEXT = "#eef0f6";
export const TEXT_SUB = "#c5cbda";
export const TEXT_MUTED = "#a0a9bc";
export const DIFF_TEXT = "#12151c";

export interface CardFonts {
  sans: string;
  num: string;
}

/** 사이트에서 쓰는 글꼴 이름(next/font가 붙인 이름)을 CSS 변수에서 읽는다. 못 읽으면 시스템 글꼴. */
export function readCardFonts(): CardFonts {
  const style = typeof document !== "undefined" ? getComputedStyle(document.documentElement) : null;
  const sans = style?.getPropertyValue("--font-sans").trim();
  const num = style?.getPropertyValue("--font-num").trim();
  return { sans: sans || "system-ui, sans-serif", num: num || "system-ui, sans-serif" };
}

/**
 * 카드에 나오는 글자가 쓰는 글꼴 조각(subset)을 미리 받아 둔다. next/font는 글자가 화면에 처음 나올 때 조각을 받기 때문에,
 * 카드에만 있는 글자(곡명의 일본어 등)는 아직 안 받았을 수 있다. 실제 글자를 넘겨 `load`하면 필요한 조각만 받는다.
 * 실패해도 시스템 글꼴로 그려지므로 던지지 않는다.
 */
export async function loadCardFonts(model: CardModel, fonts: CardFonts): Promise<void> {
  const texts = new Set<string>();
  texts.add(model.header.brand);
  texts.add(model.footerLeft);
  for (const section of model.sections) {
    texts.add(section.title);
    for (const tile of section.tiles) {
      texts.add(tile.title);
      texts.add(tile.patternText);
      texts.add(tile.partText);
    }
  }
  await loadFontsFor(texts, fonts);
}

/** 넘긴 글자가 쓰는 글꼴 조각을 받는다. 카드 이미지 두 가지(지금 시즌, 다음 시즌 모드)가 함께 쓴다. */
export async function loadFontsFor(texts: Iterable<string>, fonts: CardFonts): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) {
    return;
  }
  const sample = Array.from(texts).join(" ");
  try {
    await Promise.all([
      document.fonts.load(`500 20px ${fonts.sans}`, sample),
      document.fonts.load(`700 20px ${fonts.sans}`, sample),
      document.fonts.load(`700 20px ${fonts.num}`, "0123456789.·MAXEFCSGBA"),
      document.fonts.load(`600 20px ${fonts.num}`, "0123456789.·MAXEFCSGBA"),
    ]);
  } catch {
    // 글꼴을 못 받아도 기본 글꼴로 그린다
  }
}

type Ctx = CanvasRenderingContext2D;

export function gradient(ctx: Ctx, tier: CardTierStyle, x0: number, y0: number, x1: number, y1: number): string | CanvasGradient {
  if (tier.stops.length === 1) {
    return tier.stops[0];
  }
  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  tier.stops.forEach((color, i) => grad.addColorStop(i / (tier.stops.length - 1), color));
  return grad;
}

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function text(ctx: Ctx, value: string, x: number, y: number, font: string, fill: string | CanvasGradient, align: CanvasTextAlign = "left"): void {
  ctx.font = font;
  ctx.fillStyle = fill;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(value, x, y);
}

/** 알약 또는 육각형 윤곽. 육각은 좌우가 뾰족하고 위아래가 평평하다(시안의 notch 모양). */
function chipPath(ctx: Ctx, shape: "pill" | "hex", x: number, y: number, w: number, h: number, notch = h * 0.4): void {
  if (shape === "pill") {
    roundRect(ctx, x, y, w, h, h / 2);
    return;
  }
  const mid = y + h / 2;
  const k = notch; // 뾰족한 끝의 가로 크기. 안쪽으로 줄인 윤곽도 같은 값을 넘겨 모양이 겹친다
  ctx.beginPath();
  ctx.moveTo(x, mid);
  ctx.lineTo(x + k, y);
  ctx.lineTo(x + w - k, y);
  ctx.lineTo(x + w, mid);
  ctx.lineTo(x + w - k, y + h);
  ctx.lineTo(x + k, y + h);
  ctx.closePath();
}

/** 여러 색을 균등 간격 그라데이션으로 만든다(lib/tier-chip.ts의 면·테두리 색). 세로면 위→아래, 아니면 왼쪽→오른쪽 */
function stopsGradient(ctx: Ctx, stops: readonly string[], x: number, y: number, w: number, h: number, vertical: boolean): CanvasGradient {
  const grad = vertical ? ctx.createLinearGradient(x, y, x, y + h) : ctx.createLinearGradient(x, y, x + w, y);
  stops.forEach((color, i) => grad.addColorStop(i / (stops.length - 1), color));
  return grad;
}

/**
 * 티어 칩(D95). 사이트의 TierChip.tsx(SVG)와 같은 순서·같은 표(lib/tier-chip.ts)로 겹쳐 그린다:
 * 아래 그림자 -> 면 -> (가로 면이면 어두운 덧칠) -> 위쪽 흰 하이라이트 -> 테두리 + 안쪽 흰 테두리(없으면 얇은 흰 테두리) -> 이름 글자.
 * 빛(번짐)은 없다. 선 굵기·그림자는 글자 크기 14px(큰 배지) 기준 값에 fs/14을 곱해 키운다.
 */
export function drawTierChip(ctx: Ctx, spec: TierChipSpec, name: string, x: number, y: number, w: number, h: number, fs: number, f: CardFonts): void {
  const k = fs / TIER_CHIP_SIZES.lg.fs;
  // 육각의 뾰족한 끝 크기: 사이트 SVG와 같이 칩 높이의 0.42배, 최대 9px(큰 배지 기준)
  const notch = Math.min(9 * k, h * 0.42);
  const inset = (d: number, hh?: number) => ({ x: x + d, y: y + d, w: w - 2 * d, h: hh ?? h - 2 * d });
  const path = (d: number, hh?: number) => {
    const r = inset(d * k, hh);
    chipPath(ctx, spec.shape, r.x, r.y, r.w, r.h, notch);
  };

  ctx.save();
  ctx.translate(0, 1.2 * k);
  path(0);
  ctx.globalAlpha = 0.4;
  ctx.fillStyle = "#000";
  ctx.fill();
  ctx.restore();

  path(0);
  ctx.fillStyle = stopsGradient(ctx, spec.fill, x, y, w, h, spec.vertical);
  ctx.fill();

  if (tierChipDarkens(spec)) {
    const dark = ctx.createLinearGradient(x, y, x, y + h);
    dark.addColorStop(0, "rgb(0 0 0 / 0)");
    dark.addColorStop(1, "rgb(0 0 0 / 0.16)");
    path(0);
    ctx.fillStyle = dark;
    ctx.fill();
  }

  const shine = ctx.createLinearGradient(x, y, x, y + h * 0.48);
  shine.addColorStop(0, `rgb(255 255 255 / ${tierChipHighlight(spec)})`);
  shine.addColorStop(1, "rgb(255 255 255 / 0)");
  path(1.5, h * 0.48);
  ctx.fillStyle = shine;
  ctx.fill();

  ctx.save();
  if (spec.border) {
    path(0);
    ctx.lineWidth = 1.5 * k;
    ctx.strokeStyle = stopsGradient(ctx, spec.border, x, y, w, h, false);
    ctx.stroke();
    path(2.2);
    ctx.lineWidth = k;
    ctx.strokeStyle = "rgb(255 255 255 / 0.28)";
    ctx.stroke();
  } else {
    path(0.5);
    ctx.lineWidth = k;
    ctx.strokeStyle = "rgb(255 255 255 / 0.4)";
    ctx.stroke();
  }
  ctx.restore();

  // 칩 글자는 줄임말(Gradient -> Gr., D102). 폭은 이름과 상관없이 고정이다(tierChipWidth)
  text(ctx, tierChipLabel(name), x + w / 2, y + h / 2 + fs * 0.36, `700 ${fs}px ${f.num}`, spec.text, "center");
}

function drawHeader(ctx: Ctx, m: CardModel, f: CardFonts): void {
  const { header: h, contentX: x0, contentW: w, headerY: y0 } = m;
  const right = x0 + w;
  const portrait = m.layout === "portrait";
  const tierFill = (x: number, y: number, ww: number) => gradient(ctx, h.tier, x, y, x + ww, y);

  text(ctx, "SRPFreaks", x0, y0 + 30, `700 30px ${f.num}`, TEXT);
  const brandW = ctx.measureText("SRPFreaks").width;
  text(ctx, h.brand.replace("SRPFreaks · ", ""), x0 + brandW + 16, y0 + 30, `500 22px ${f.sans}`, TEXT_MUTED);

  // 합계 점수(크게)
  // 가로는 왼쪽 두 줄(SRPFreaks~닉네임)의 높이에 가깝게 72px, 세로는 기존 크기 (2026-10-22 피드백: 가로 합계가 너무 큼)
  const totalSize = portrait ? 104 : 72;
  ctx.font = `700 ${totalSize}px ${f.num}`;
  const totalW = ctx.measureText(h.totalText).width;
  const totalBase = y0 + (portrait ? 148 : 76); // 가로는 닉네임과 같은 기준선(글자 높이가 왼쪽 두 줄과 같도록 크기를 맞춤)
  text(ctx, h.totalText, right, totalBase, `700 ${totalSize}px ${f.num}`, tierFill(right - totalW, totalBase, totalW), "right");

  // 닉네임 + 티어 칩
  const nameY = y0 + (portrait ? 96 : 76);
  let chipX = x0;
  if (h.nickname) {
    const name = truncateText(h.nickname, portrait ? w * 0.5 : 520, (s) => {
      ctx.font = `700 44px ${f.sans}`;
      return ctx.measureText(s).width;
    });
    text(ctx, name, x0, nameY, `700 44px ${f.sans}`, TEXT);
    chipX = x0 + ctx.measureText(name).width + 22;
  }
  // 티어 칩(D95): 사이트의 큰 배지와 같은 표·같은 고정 폭(D102). 글자 22px에 높이 40px(비율은 14px : 26px)
  const chipSpec = tierChipOf(h.tierKey);
  const chipFs = 22;
  const chipH = 40;
  const chipW = tierChipWidth(chipFs);
  const chipY = nameY - 32;
  if (!h.nickname) {
    chipX = x0;
  }
  drawTierChip(ctx, chipSpec, h.tierName, chipX, chipY, chipW, chipH, chipFs, f);

  // 단계별 곡 수 (가로: 합계 아래 오른쪽, 세로: 닉네임 줄 아래 왼쪽)
  let cx = portrait ? x0 : right;
  const countY = y0 + (portrait ? 176 : 100);
  const items = portrait ? h.counts : [...h.counts].reverse();
  for (const c of items) {
    const label = `${c.label} `;
    const num = String(c.count);
    ctx.font = `500 20px ${f.sans}`;
    const lw = ctx.measureText(label).width;
    ctx.font = `700 20px ${f.num}`;
    const nw = ctx.measureText(num).width;
    const itemW = lw + nw;
    if (portrait) {
      text(ctx, label, cx, countY, `500 20px ${f.sans}`, TEXT_SUB);
      text(ctx, num, cx + lw, countY, `700 20px ${f.num}`, c.color);
      cx += itemW + 22;
    } else {
      cx -= itemW;
      text(ctx, label, cx, countY + 24, `500 20px ${f.sans}`, TEXT_SUB);
      text(ctx, num, cx + lw, countY + 24, `700 20px ${f.num}`, c.color);
      cx -= 22;
    }
  }

  // 머리글 아래 구분선
  ctx.fillStyle = LINE;
  ctx.fillRect(x0, y0 + m.geometry.headerH - 4, w, 1);
}

/** 재킷 칸 크기(D54, 세로): 칸 띠(8px)에서 8px 띄운 둥근 썸네일. 칸 높이 84px는 그대로다 */
export const CARD_JACKET = 64;
/** 가로 5열(좁은 타일)의 재킷 크기 */
export const CARD_JACKET_COMPACT = 56;
export const JACKET_COLOR = "#3b4660";

/** 카드에 쓸 재킷 이미지를 미리 불러온다(같은 출처라 캔버스에 그려도 내려받기가 막히지 않는다). 못 불러온 것은 빠진다 */
export async function loadCardJackets(model: { sections: readonly { tiles: readonly Pick<CardTileView, "jacketUrl">[] }[] }): Promise<Map<string, HTMLImageElement>> {
  const urls = new Set<string>();
  for (const section of model.sections) {
    for (const tile of section.tiles) {
      if (tile.jacketUrl) urls.add(tile.jacketUrl);
    }
  }
  const images = new Map<string, HTMLImageElement>();
  await Promise.all(
    [...urls].map(
      (url) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            images.set(url, img);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = url;
        }),
    ),
  );
  return images;
}

/** 곡 타일 하나. 다음 시즌 카드의 기본 디자인(lib/season-card-draw.ts)도 쓴다 */
export function drawTile(ctx: Ctx, tile: CardTileView, f: CardFonts, compact: boolean, images: Map<string, HTMLImageElement>, chipWidthText = tile.stageText): void {
  const { x, y, w, h } = tile;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = CARD_PANEL;
  ctx.fill();

  // 왼쪽 띠: 곡 레이팅 티어 색 (위→아래 그라데이션)
  ctx.save();
  roundRect(ctx, x, y, w, h, 10);
  ctx.clip();
  ctx.fillStyle = gradient(ctx, tile.tier, x, y, x, y + h);
  ctx.fillRect(x, y, 8, h);
  ctx.restore();

  // 재킷 칸(D54): 사이트 줄과 같이 띠에서 8px 띄운 둥근 썸네일(2026-11-01). 좁은 타일(가로 5열)은 56px, 세로는 CARD_JACKET.
  // 이미지를 못 불러왔으면 단색 칸
  const jSize = compact ? CARD_JACKET_COMPACT : CARD_JACKET;
  if (tile.jacket) {
    const jx = x + 8 + 8;
    const jy = y + (h - jSize) / 2;
    ctx.save();
    roundRect(ctx, jx, jy, jSize, jSize, 8);
    ctx.clip();
    const img = tile.jacketUrl ? images.get(tile.jacketUrl) : undefined;
    if (img) {
      ctx.drawImage(img, jx, jy, jSize, jSize);
    } else {
      ctx.fillStyle = JACKET_COLOR;
      ctx.fillRect(jx, jy, jSize, jSize);
    }
    ctx.restore();
  }

  const left = tile.jacket ? x + 8 + 8 + jSize + 12 : x + 24;
  const right = x + w - 16;

  // ── 2안(2026-11-09) 배치. 타일 350×84 기준이고 폭만 달라지는 세로(2열)도 같은 구조다 ──
  // 곡명 줄: [곡명 …………… 달성률 단계칩]  (속성은 곡명 줄에 두지 않는다)
  // 왼쪽 아래: 윗줄 난이도 알약 / 아랫줄 `Guitar · 속성` 글자   오른쪽(오른쪽 정렬): 서열표 난이도 숫자 / 점수(소수부는 작게)
  const titleBase = y + 27;

  // 달성률 + 단계 칩. 칩 안에 단계 글자를 그대로 쓰고 색은 단계 색 표를 따른다(색만으로 전달하지 않는다)
  ctx.font = `700 11px ${f.num}`;
  const chipW = ctx.measureText(chipWidthText).width + 12;
  const chipH = 17;
  const chipX = right - chipW;
  const chipY = titleBase - 13;
  ctx.save();
  roundRect(ctx, chipX, chipY, chipW, chipH, 4);
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = tile.stageColor;
  ctx.fill();
  ctx.restore();
  text(ctx, tile.stageText, chipX + chipW / 2, chipY + 12.5, `700 11px ${f.num}`, tile.stageColor, "center");
  ctx.font = `600 17px ${f.num}`;
  const rateW = ctx.measureText(tile.rateText).width;
  text(ctx, tile.rateText, chipX - 8, titleBase, `600 17px ${f.num}`, tile.stageColor, "right");

  // 곡명: 칸마다 글자 크기가 들쭉날쭉하지 않게 고정 크기(세로 22px, 가로 5열 20px)로 쓰고, 넘으면 `…`로 줄인다. 오른쪽 달성률+칩 폭만 비운다
  const titleSize = compact ? 20 : 22;
  const textMax = chipX - 8 - rateW - 8 - left;
  const fit = fitTitle(
    tile.title,
    textMax,
    (size, value) => {
      ctx.font = `500 ${size}px ${f.sans}`;
      return ctx.measureText(value).width;
    },
    { max: titleSize, min: titleSize },
  );
  text(ctx, fit.text, left, titleBase, `500 ${fit.size}px ${f.sans}`, TEXT);

  // 윗줄: 난이도 알약 하나(`MAS 9.50`, 파트는 넣지 않는다). 높이 18, 글자 12
  const pillH = 18;
  const pillY = y + h - 42;
  const pillPad = 16;
  ctx.font = `700 12px ${f.num}`;
  const diffW = ctx.measureText(tile.diffText).width + pillPad;
  roundRect(ctx, left, pillY, diffW, pillH, 5);
  ctx.fillStyle = tile.diffColor;
  ctx.fill();
  text(ctx, tile.diffText, left + pillPad / 2, pillY + 13.5, `700 12px ${f.num}`, DIFF_TEXT);

  // 아랫줄: 상자 없는 글자 `Guitar · 복합(단일)`. 파트 글자만 파트 색, 가운데점과 속성은 보조 글자색. 12px
  const lineBase = y + h - 11;
  const partColor = tile.partText === "Bass" ? PART_TEXT_COLORS.BASS : PART_TEXT_COLORS.GUITAR;
  ctx.font = `700 12px ${f.num}`;
  const partW = ctx.measureText(tile.partText).width;
  text(ctx, tile.partText, left, lineBase, `700 12px ${f.num}`, partColor);
  let lineEnd = left + partW;
  if (tile.patternText) {
    const rest = ` · ${tile.patternText}`;
    ctx.font = `500 12px ${f.sans}`;
    const restW = ctx.measureText(rest).width;
    text(ctx, rest, left + partW, lineBase, `500 12px ${f.sans}`, TEXT_SUB);
    lineEnd = left + partW + restW;
  }
  const leftEnd = Math.max(left + diffW, lineEnd);

  // 오른쪽 열: 위에 서열표 난이도 숫자(라벨 없음, 12px), 아래에 점수. 점수는 정수부 크게 + 소수부 60%를 같은 기준선에 붙인다.
  // 점수가 왼쪽 열(알약·아랫줄)과 10px 이상 떨어지도록 32px(좁으면 30px)에서 22px까지만 줄인다. 왼쪽 글자는 줄이지 않는다.
  text(ctx, tile.tierText, right, y + 47, `600 12px ${f.num}`, TEXT_MUTED, "right");
  const scoreBase = y + h - 13;
  let scoreSize = compact ? 30 : 32;
  let decSize = Math.round(scoreSize * 0.6);
  const measureScore = () => {
    ctx.font = `700 ${scoreSize}px ${f.num}`;
    const iw = ctx.measureText(tile.scoreIntText).width;
    ctx.font = `700 ${decSize}px ${f.num}`;
    const dw = ctx.measureText(tile.scoreDecText).width;
    return { iw, dw };
  };
  let { iw, dw } = measureScore();
  while (scoreSize > 22 && leftEnd + 10 > right - iw - dw) {
    scoreSize -= 1;
    decSize = Math.round(scoreSize * 0.6);
    ({ iw, dw } = measureScore());
  }
  const scoreFill = gradient(ctx, tile.tier, right - iw - dw, scoreBase, right, scoreBase);
  text(ctx, tile.scoreDecText, right, scoreBase, `700 ${decSize}px ${f.num}`, scoreFill, "right");
  text(ctx, tile.scoreIntText, right - dw, scoreBase, `700 ${scoreSize}px ${f.num}`, scoreFill, "right");
}

/** 카드 전체를 그린다. 캔버스 크기는 호출하는 쪽이 model.width × model.height로 맞춰 둔다. */
export function drawRatingCard(ctx: Ctx, m: CardModel, fonts: CardFonts, images: Map<string, HTMLImageElement> = new Map()): void {
  const { width, height } = m;

  // 바깥 테두리: 티어 색 (빛 없음, D95)
  ctx.fillStyle = gradient(ctx, m.header.tier, 0, 0, width, height);
  ctx.fillRect(0, 0, width, height);
  roundRect(ctx, CARD_FRAME, CARD_FRAME, width - 2 * CARD_FRAME, height - 2 * CARD_FRAME, 20);
  ctx.fillStyle = BG;
  ctx.fill();

  drawHeader(ctx, m, fonts);

  for (const section of m.sections) {
    const titleBase = section.y + 26;
    text(ctx, section.title, m.contentX, titleBase, `700 24px ${fonts.sans}`, TEXT);
    ctx.font = `700 24px ${fonts.sans}`;
    const tw = ctx.measureText(section.title).width;
    text(ctx, section.sumText, m.contentX + tw + 14, titleBase, `700 22px ${fonts.num}`, accentColor(m.header.tier));
    for (const tile of section.tiles) {
      drawTile(ctx, tile, fonts, m.layout === "landscape", images);
    }
  }

  const footY = height - CARD_FRAME - 22;
  text(ctx, m.footerLeft, m.contentX, footY, `500 17px ${fonts.sans}`, TEXT_MUTED);
  text(ctx, m.footerRight, m.contentX + m.contentW, footY, `500 17px ${fonts.num}`, TEXT_MUTED, "right");
}

/** 캔버스를 만들어 그린 뒤 돌려준다. 브라우저에서만 호출한다. */
export async function renderRatingCard(model: CardModel): Promise<HTMLCanvasElement> {
  const fonts = readCardFonts();
  await loadCardFonts(model, fonts);
  const images = await loadCardJackets(model);
  const canvas = document.createElement("canvas");
  canvas.width = model.width;
  canvas.height = model.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("canvas 2d is not available");
  }
  drawRatingCard(ctx, model, fonts, images);
  return canvas;
}
