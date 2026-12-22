import {
  BG,
  type CardFonts,
  CARD_PANEL,
  drawTierChip,
  JACKET_COLOR,
  LINE,
  readCardFonts,
  TEXT,
  TEXT_MUTED,
  TEXT_SUB,
} from "@/lib/rating-card-draw";
import { fitTitle, PART_TEXT_COLORS, truncateText } from "@/lib/rating-card";
import { SHARE_FOOT_LINE_Y, SHARE_ROW_H, SHARE_TILE, type ShareModel, type ShareRowView } from "@/lib/play-result-share";
import { tierChipOf, tierChipWidth } from "@/lib/tier-chip";

/**
 * 플레이 결산 공유 이미지(D130)를 캔버스에 그린다. 위치·문구·색은 모델(lib/play-result-share.ts)이 정했고 여기서는 그리기만 한다.
 * D44와 같이 다크 고정이고, 바탕·글자색·티어 칩은 rating-card-draw.ts의 것을 그대로 쓴다.
 * 점수 글자에 빛·그림자·반짝임 효과는 쓰지 않는다(D119). 늘어남은 `▲ +`, 줄어듦은 `▼ -` 글자로도 전한다.
 */

/** 늘어남 글자색: globals.css 다크 테마의 `--done-text`와 같다(테스트가 비교). */
export const SHARE_GAIN = "#86efac";
/** 줄어듦 글자색: 다크 테마의 `--stage-sp-text`(연한 빨강)와 같은 계열. 글자 `▼ -`가 같이 있다 */
export const SHARE_LOSS = "#fca5a5";

type Ctx = CanvasRenderingContext2D;

function text(ctx: Ctx, value: string, x: number, y: number, font: string, fill: string, align: CanvasTextAlign = "left"): void {
  ctx.font = font;
  ctx.fillStyle = fill;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(value, x, y);
}

function width(ctx: Ctx, value: string, font: string): number {
  ctx.font = font;
  return ctx.measureText(value).width;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** 글꼴 조각을 미리 받아 둔다(D44와 같은 이유: 곡명의 일본어 등은 아직 안 받았을 수 있다). 실패해도 시스템 글꼴로 그린다. */
export async function loadShareFonts(model: ShareModel, fonts: CardFonts): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) {
    return;
  }
  const texts = [model.brand, model.nickname ?? "", model.dateLine, model.tierUp?.text ?? "", model.emptyText ?? "", model.moreText ?? "", model.footerLeft];
  for (const row of model.rows) {
    texts.push(row.label, row.initial, row.chartText ?? "", row.ratingText, row.fromText, row.changeText);
  }
  const sample = texts.join(" ");
  try {
    await Promise.all([
      document.fonts.load(`500 20px ${fonts.sans}`, sample),
      document.fonts.load(`700 20px ${fonts.sans}`, sample),
      document.fonts.load(`700 20px ${fonts.num}`, "0123456789.·+-▲▼±%→"),
      document.fonts.load(`600 20px ${fonts.num}`, "0123456789.·+-▲▼±%→"),
    ]);
  } catch {
    // 글꼴을 못 받아도 기본 글꼴로 그린다
  }
}

/** 재킷 이미지를 미리 불러온다(같은 출처 주소라 캔버스에 그려도 내려받기가 막히지 않는다). 못 불러온 것은 빠지고 생성 타일로 대신한다. */
export async function loadShareJackets(model: ShareModel): Promise<Map<string, HTMLImageElement>> {
  const urls = new Set<string>();
  for (const row of model.rows) {
    if (row.jacketUrl) urls.add(row.jacketUrl);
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

function toneColor(tone: "up" | "down" | "flat"): string {
  return tone === "up" ? SHARE_GAIN : tone === "down" ? SHARE_LOSS : TEXT_SUB;
}

function drawHeader(ctx: Ctx, m: ShareModel, f: CardFonts): void {
  const x0 = m.pad;
  const right = m.width - m.pad;

  text(ctx, "SRPFreaks", x0, 96, `700 30px ${f.num}`, TEXT);
  const brandW = width(ctx, "SRPFreaks", `700 30px ${f.num}`);
  text(ctx, `· ${m.brand}`, x0 + brandW + 14, 96, `500 24px ${f.sans}`, TEXT_MUTED);

  if (m.nickname) {
    const name = truncateText(m.nickname, 360, (s) => width(ctx, s, `700 28px ${f.sans}`));
    text(ctx, name, right, 96, `700 28px ${f.sans}`, TEXT, "right");
  }
  text(ctx, m.dateLine, x0, 148, `500 26px ${f.sans}`, TEXT_SUB);

  // 총점 변화: 기호와 숫자를 한 글자열로 한 번에 그려 줄바꿈으로 떨어질 수 없다. 넓으면 글자 크기만 줄인다
  let size = 128;
  while (size > 64 && width(ctx, m.deltaText, `700 ${size}px ${f.num}`) > m.width - 2 * m.pad) {
    size -= 4;
  }
  text(ctx, m.deltaText, x0, 292, `700 ${size}px ${f.num}`, toneColor(m.deltaTone));
  text(ctx, m.totalsText, x0, 346, `600 32px ${f.num}`, TEXT_SUB);

  if (m.tierUp) {
    const fs = 20;
    const chipH = 34;
    const chipW = tierChipWidth(fs);
    const y = 372;
    drawTierChip(ctx, tierChipOf(m.tierUp.fromKey), m.tierUp.fromName, x0, y, chipW, chipH, fs, f);
    text(ctx, "→", x0 + chipW + 14, y + 25, `700 24px ${f.num}`, TEXT_SUB);
    const toX = x0 + chipW + 14 + 30;
    drawTierChip(ctx, tierChipOf(m.tierUp.toKey), m.tierUp.toName, toX, y, chipW, chipH, fs, f);
    text(ctx, m.tierUp.text, toX + chipW + 16, y + 26, `700 26px ${f.sans}`, TEXT);
  }
}

/** 재킷 칸. 이미지가 있으면 그리고, 없거나 못 불러왔으면 생성 타일(곡명 첫 글자, 곡명을 껐으면 번호)로 대신한다. */
function drawTile(ctx: Ctx, row: ShareRowView, x: number, y: number, f: CardFonts, images: Map<string, HTMLImageElement>): void {
  const img = row.jacketUrl ? images.get(row.jacketUrl) : undefined;
  ctx.save();
  roundRect(ctx, x, y, SHARE_TILE, SHARE_TILE, 8);
  ctx.clip();
  if (img) {
    ctx.drawImage(img, x, y, SHARE_TILE, SHARE_TILE);
  } else {
    ctx.fillStyle = JACKET_COLOR;
    ctx.fillRect(x, y, SHARE_TILE, SHARE_TILE);
  }
  ctx.restore();
  if (!img) {
    text(ctx, row.initial, x + SHARE_TILE / 2, y + SHARE_TILE / 2 + 11, `700 30px ${f.sans}`, TEXT, "center");
  }
}

function drawRow(ctx: Ctx, m: ShareModel, row: ShareRowView, f: CardFonts, images: Map<string, HTMLImageElement>): void {
  const x = m.pad;
  const w = m.width - 2 * m.pad;
  const y = row.y;
  const right = x + w - 16;

  roundRect(ctx, x, y, w, SHARE_ROW_H, 10);
  ctx.fillStyle = CARD_PANEL;
  ctx.fill();
  drawTile(ctx, row, x + 8, y + (SHARE_ROW_H - SHARE_TILE) / 2, f, images);
  const left = x + 8 + SHARE_TILE + 14;

  // 오른쪽 윗줄: `레이팅 +7.02` (비대상은 `레이팅 제외`)
  const ratingFont = row.ratingExcluded ? `700 24px ${f.sans}` : `700 30px ${f.num}`;
  text(ctx, row.ratingText, right, y + 34, ratingFont, row.ratingTone === "up" ? SHARE_GAIN : TEXT_SUB, "right");
  const ratingW = width(ctx, row.ratingText, ratingFont);
  text(ctx, m.ratingLabel, right - ratingW - 10, y + 33, `500 16px ${f.sans}`, TEXT_MUTED, "right");
  const ratingBlock = ratingW + 10 + width(ctx, m.ratingLabel, `500 16px ${f.sans}`);

  // 왼쪽 윗줄: 곡명(칸에 맞춰 줄임) + 상위 진입 배지
  const badgeW = row.entered ? width(ctx, m.enteredText, `700 15px ${f.sans}`) + 16 : 0;
  const titleMax = right - ratingBlock - 20 - left - (row.entered ? badgeW + 10 : 0);
  const fit = fitTitle(row.label, titleMax, (size, value) => width(ctx, value, `500 ${size}px ${f.sans}`), { max: 24, min: 24 });
  text(ctx, fit.text, left, y + 31, `500 ${fit.size}px ${f.sans}`, TEXT);
  if (row.entered) {
    const bx = left + width(ctx, fit.text, `500 ${fit.size}px ${f.sans}`) + 10;
    roundRect(ctx, bx, y + 13, badgeW, 24, 12);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = SHARE_GAIN;
    ctx.stroke();
    text(ctx, m.enteredText, bx + badgeW / 2, y + 30, `700 15px ${f.sans}`, SHARE_GAIN, "center");
  }

  // 왼쪽 아랫줄: `Guitar MAS 9.45 · 서열표 5.7 · 단일` (곡 정보를 껐으면 없음)
  if (row.partText !== null && row.chartText !== null) {
    const partColor = row.partText === "Bass" ? PART_TEXT_COLORS.BASS : PART_TEXT_COLORS.GUITAR;
    text(ctx, row.partText, left, y + 60, `700 17px ${f.num}`, partColor);
    const partW = width(ctx, row.partText, `700 17px ${f.num}`);
    const rest = truncateText(` ${row.chartText}`, 380 - partW, (s) => width(ctx, s, `500 17px ${f.sans}`));
    text(ctx, rest, left + partW, y + 60, `500 17px ${f.sans}`, TEXT_SUB);
  }

  // 오른쪽 아랫줄: `87.50 → 95.10 [SS] ▲ +7.60%`. 오른쪽 끝부터 거꾸로 놓는다
  let cursor = right;
  if (row.changeText) {
    const font = row.changeText.startsWith("▲") ? `700 18px ${f.num}` : `700 18px ${f.sans}`;
    text(ctx, row.changeText, cursor, y + 62, font, row.changeText.startsWith("▲") ? SHARE_GAIN : TEXT_SUB, "right");
    cursor -= width(ctx, row.changeText, font) + 12;
  }
  // 단계 칩: 칩 안 글자(S, SS, FC…)로 단계를 전한다(색만으로 전달하지 않는다)
  const stageFont = `700 14px ${f.num}`;
  const chipW = width(ctx, row.stageText, stageFont) + 12;
  roundRect(ctx, cursor - chipW, y + 47, chipW, 20, 4);
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = row.stageColor;
  ctx.fill();
  ctx.restore();
  text(ctx, row.stageText, cursor - chipW / 2, y + 62, stageFont, row.stageColor, "center");
  cursor -= chipW + 10;
  const toFont = `700 20px ${f.num}`;
  text(ctx, row.toText, cursor, y + 62, toFont, TEXT, "right");
  cursor -= width(ctx, row.toText, toFont) + 8;
  text(ctx, "→", cursor, y + 62, `500 18px ${f.num}`, TEXT_MUTED, "right");
  cursor -= width(ctx, "→", `500 18px ${f.num}`) + 8;
  const fromFont = row.fromIsRate ? `500 20px ${f.num}` : `500 17px ${f.sans}`;
  text(ctx, row.fromText, cursor, y + 62, fromFont, TEXT_SUB, "right");
}

/** 카드 전체를 그린다. 캔버스 크기는 호출하는 쪽이 model.width × model.height로 맞춰 둔다. */
export function drawShareCard(ctx: Ctx, m: ShareModel, fonts: CardFonts, images: Map<string, HTMLImageElement> = new Map()): void {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, m.width, m.height);

  drawHeader(ctx, m, fonts);

  for (const row of m.rows) {
    drawRow(ctx, m, row, fonts, images);
  }
  if (m.emptyText) {
    text(ctx, m.emptyText, m.width / 2, m.rowsTop + 44, `500 26px ${fonts.sans}`, TEXT_SUB, "center");
  }
  if (m.moreText) {
    text(ctx, m.moreText, m.width / 2, m.moreY, `700 24px ${fonts.sans}`, TEXT_SUB, "center");
  }

  ctx.fillStyle = LINE;
  ctx.fillRect(m.pad, SHARE_FOOT_LINE_Y, m.width - 2 * m.pad, 1);
  const footY = SHARE_FOOT_LINE_Y + 42;
  text(ctx, m.footerLeft, m.pad, footY, `500 19px ${fonts.sans}`, TEXT_MUTED);
  text(ctx, m.footerRight, m.width - m.pad, footY, `500 19px ${fonts.num}`, TEXT_MUTED, "right");
}

/** 캔버스를 만들어 그린 뒤 돌려준다. 브라우저에서만 호출한다. */
export async function renderShareCard(model: ShareModel): Promise<HTMLCanvasElement> {
  const fonts = readCardFonts();
  await loadShareFonts(model, fonts);
  const images = await loadShareJackets(model);
  const canvas = document.createElement("canvas");
  canvas.width = model.width;
  canvas.height = model.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("canvas 2d is not available");
  }
  drawShareCard(ctx, model, fonts, images);
  return canvas;
}
