import { accentColor, CARD_FRAME, PART_TEXT_COLORS, truncateText } from "@/lib/rating-card";
import {
  BG,
  CARD_PANEL,
  type CardFonts,
  DIFF_TEXT,
  drawTile,
  drawTierChip,
  gradient,
  JACKET_COLOR,
  LINE,
  loadCardJackets,
  loadFontsFor,
  readCardFonts,
  roundRect,
  text,
  TEXT,
  TEXT_MUTED,
  TEXT_SUB,
} from "@/lib/rating-card-draw";
import type { SeasonCardModel, SeasonCardSection, SeasonCardTile } from "@/lib/season-card";
import { tierChipOf, tierChipWidth } from "@/lib/tier-chip";

/**
 * 다음 시즌 모드의 50곡 카드(lib/season-card.ts의 모델)를 캔버스에 그린다. 다크 고정이다.
 * 도형·글자·티어 칩과 기본 디자인의 타일은 지금 시즌 카드와 같은 함수를 쓴다.
 */

type Ctx = CanvasRenderingContext2D;
type Images = Map<string, HTMLImageElement>;

/** 글자가 가장 넓은 달성 단계 */
const WIDEST_STAGE = "EXC";

/** 세로 이미지의 두 칸 바탕 */
const PART_BG = "#1d2230";

/**
 * 재킷 위의 어두운 막: [세로 위치(0=위, 1=아래), 진하기]. 흰 재킷에서도 위쪽 줄과 아래쪽 글자가 읽히는 진하기다(테스트가 대비를 계산).
 */
export const JACKET_SHADE = [
  [0, 0.5],
  [0.3, 0],
  [0.58, 0.82],
  [0.75, 0.93],
  [1, 0.96],
] as const;
const SHADE_RGB = "10 12 18";
/** 위쪽 난이도·파트 글자의 바탕 */
export const TAG_BG = `rgb(${SHADE_RGB} / 0.8)`;

function width(ctx: Ctx, value: string, font: string): number {
  ctx.font = font;
  return ctx.measureText(value).width;
}

/** 곡 점수: 정수부 크게 + 소수부 작게, 같은 기준선. x는 align 쪽 끝이다 */
function drawScore(ctx: Ctx, tile: SeasonCardTile, x: number, base: number, size: number, align: "left" | "right", f: CardFonts): void {
  const intFont = `700 ${size}px ${f.num}`;
  const decFont = `700 ${Math.round(size * 0.6)}px ${f.num}`;
  const iw = width(ctx, tile.scoreIntText, intFont);
  const left = align === "left" ? x : x - iw - width(ctx, tile.scoreDecText, decFont);
  const fill = gradient(ctx, tile.tier, left, base, left + iw + width(ctx, tile.scoreDecText, decFont), base);
  text(ctx, tile.scoreIntText, left, base, intFont, fill);
  text(ctx, tile.scoreDecText, left + iw, base, decFont, fill);
}

/** 단계 칩의 폭: 가장 넓은 `EXC`가 들어가는 폭. 단계마다 폭이 다르면 옆과 아래의 달성률이 칸마다 어긋난다 */
const stageChipWidth = (ctx: Ctx, size: number, f: CardFonts) => width(ctx, WIDEST_STAGE, `700 ${size}px ${f.num}`) + 12;

/** 달성 단계 글자 칩. 오른쪽 끝이 right이고 폭은 w로 모든 단계가 같다. 재킷 위에서도 읽히게 불투명한 바탕을 먼저 깐다 */
function drawStageChip(ctx: Ctx, tile: SeasonCardTile, right: number, y: number, w: number, h: number, size: number, f: CardFonts): void {
  const font = `700 ${size}px ${f.num}`;
  roundRect(ctx, right - w, y, w, h, 5);
  ctx.fillStyle = BG;
  ctx.fill();
  ctx.save();
  ctx.globalAlpha = 0.24;
  ctx.fillStyle = tile.stageColor;
  ctx.fill();
  ctx.restore();
  text(ctx, tile.stageText, right - w / 2, y + h / 2 + size * 0.36, font, tile.stageColor, "center");
}

/** 난이도 알약 `MAS 9.50`. 폭을 돌려준다 */
function drawDiffPill(ctx: Ctx, tile: SeasonCardTile, x: number, y: number, h: number, size: number, pad: number, f: CardFonts): number {
  const font = `700 ${size}px ${f.num}`;
  const w = width(ctx, tile.diffText, font) + pad * 2;
  roundRect(ctx, x, y, w, h, 5);
  ctx.fillStyle = tile.diffColor;
  ctx.fill();
  text(ctx, tile.diffText, x + pad, y + h / 2 + size * 0.36, font, DIFF_TEXT);
  return w;
}

/** 재킷을 칸에 꽉 채운다(비율 유지, 넘치는 쪽은 가운데 기준으로 자른다). 없으면 단색이다 */
function drawJacket(ctx: Ctx, tile: SeasonCardTile, x: number, y: number, w: number, h: number, images: Images): void {
  const img = tile.jacketUrl ? images.get(tile.jacketUrl) : undefined;
  if (!img || !img.naturalWidth || !img.naturalHeight) {
    ctx.fillStyle = JACKET_COLOR;
    ctx.fillRect(x, y, w, h);
    return;
  }
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

const partColor = (tile: SeasonCardTile) => (tile.partText.startsWith("B") ? PART_TEXT_COLORS.BASS : PART_TEXT_COLORS.GUITAR);

/** 재킷 디자인: 재킷이 칸 전체인 타일 */
function drawJacketTile(ctx: Ctx, tile: SeasonCardTile, f: CardFonts, images: Images): void {
  const { x, y, w, h } = tile;
  const bottom = y + h;
  ctx.save();
  roundRect(ctx, x, y, w, h, 12);
  ctx.clip();
  drawJacket(ctx, tile, x, y, w, h, images);
  const shade = ctx.createLinearGradient(x, y, x, bottom);
  JACKET_SHADE.forEach(([at, alpha]) => shade.addColorStop(at, `rgb(${SHADE_RGB} / ${alpha})`));
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, w, h);
  // 아래 띠: 곡 점수의 티어 색
  ctx.fillStyle = gradient(ctx, tile.tier, x, bottom, x + w, bottom);
  ctx.fillRect(x, bottom - 5, w, 5);
  ctx.restore();

  // 윗줄: 난이도 알약, 서열표 난이도 / 파트 한 글자와 속성
  const tagH = 18;
  const tagY = y + 9;
  const pillW = drawDiffPill(ctx, tile, x + 8, tagY, tagH, 12, 5, f);
  const tierFont = `700 12px ${f.num}`;
  const tierW = width(ctx, tile.tierText, tierFont) + 10;
  const tierX = x + 8 + pillW + 4;
  roundRect(ctx, tierX, tagY, tierW, tagH, 5);
  ctx.fillStyle = TAG_BG;
  ctx.fill();
  text(ctx, tile.tierText, tierX + 5, tagY + 13.3, tierFont, TEXT);

  const partFont = `700 12px ${f.num}`;
  const patternFont = `700 12px ${f.sans}`;
  const partW = width(ctx, tile.partText, partFont);
  const patternW = tile.patternText ? 4 + width(ctx, tile.patternText, patternFont) : 0;
  const partX = x + w - 8 - 12 - partW - patternW;
  roundRect(ctx, partX, tagY, partW + patternW + 12, tagH, 5);
  ctx.fillStyle = TAG_BG;
  ctx.fill();
  text(ctx, tile.partText, partX + 6, tagY + 13.3, partFont, partColor(tile));
  if (tile.patternText) {
    text(ctx, tile.patternText, partX + 6 + partW + 4, tagY + 13.3, patternFont, partColor(tile));
  }

  // 아래: 곡명 / 점수(왼쪽), 단계와 달성률(오른쪽)
  const titleFont = `700 16px ${f.sans}`;
  const title = truncateText(tile.title, w - 20, (value) => width(ctx, value, titleFont));
  text(ctx, title, x + 10, bottom - 56, titleFont, TEXT);
  drawScore(ctx, tile, x + 10, bottom - 20, 29, "left", f);
  // 단계와 달성률은 폭이 같은 한 칸이고 둘 다 가운데에 맞춘다. 칸 폭은 달성률 다섯 글자(`88.88`)와 EXC 칩 중 넓은 쪽이다
  const rateFont = `700 15px ${f.num}`;
  const colW = Math.max(width(ctx, "88.88", rateFont), stageChipWidth(ctx, 12, f));
  drawStageChip(ctx, tile, x + w - 9, bottom - 47, colW, 17, 12, f);
  text(ctx, tile.rateText, x + w - 9 - colW / 2, bottom - 15, rateFont, tile.stageColor, "center");
}

/** 목록 디자인: 한 줄 */
function drawRow(ctx: Ctx, tile: SeasonCardTile, f: CardFonts, images: Images): void {
  const { x, w, h } = tile;
  ctx.save();
  roundRect(ctx, x, tile.y, w, h, 8);
  ctx.clip();
  ctx.fillStyle = CARD_PANEL;
  ctx.fillRect(x, tile.y, w, h);
  ctx.fillStyle = gradient(ctx, tile.tier, x, tile.y, x, tile.y + h);
  ctx.fillRect(x, tile.y, 5, h);
  ctx.restore();

  // 줄이 54보다 높아지면(오른쪽 목록) 내용은 가운데에 둔다
  const y = tile.y + (h - 54) / 2;
  text(ctx, String(tile.rank), x + 23, y + 32, `500 15px ${f.num}`, TEXT_MUTED, "center");
  ctx.save();
  roundRect(ctx, x + 42, y + 7, 40, 40, 5);
  ctx.clip();
  drawJacket(ctx, tile, x + 42, y + 7, 40, 40, images);
  ctx.restore();

  const right = x + w - 10;
  const scoreW = width(ctx, tile.scoreIntText, `700 23px ${f.num}`) + width(ctx, tile.scoreDecText, `700 14px ${f.num}`);
  drawScore(ctx, tile, right, y + 23, 23, "right", f);
  const chipW = stageChipWidth(ctx, 11, f);
  drawStageChip(ctx, tile, right, y + 31, chipW, 16, 11, f);
  text(ctx, tile.rateText, right - chipW - 5, y + 43.5, `700 13px ${f.num}`, tile.stageColor, "right");

  const left = x + 91;
  const titleFont = `500 16px ${f.sans}`;
  const title = truncateText(tile.title, right - scoreW - 12 - left, (value) => width(ctx, value, titleFont));
  text(ctx, title, left, y + 22, titleFont, TEXT);
  let cx = left + drawDiffPill(ctx, tile, left, y + 29, 17, 11, 7, f) + 6;
  const put = (value: string, font: string, color: string) => {
    text(ctx, value, cx, y + 42, font, color);
    cx += width(ctx, value, font) + 6;
  };
  put(tile.tierText, `700 13px ${f.num}`, TEXT);
  put(tile.partText, `700 12px ${f.num}`, partColor(tile));
  if (tile.patternText) put(tile.patternText, `500 12px ${f.sans}`, TEXT_SUB);
}

function drawHeader(ctx: Ctx, m: SeasonCardModel, f: CardFonts): void {
  const { header: h, contentX: x0, headerY: y0 } = m;
  const landscape = m.layout === "landscape";
  const right = x0 + m.contentW;

  const brandBase = y0 + (landscape ? 52 : 30);
  const brandFont = `700 29px ${f.num}`;
  text(ctx, "SRPFreaks", x0, brandBase, brandFont, TEXT);
  text(ctx, h.title, x0 + width(ctx, "SRPFreaks", brandFont) + 12, brandBase, `500 21px ${f.sans}`, TEXT_MUTED);

  const totalFont = `700 ${landscape ? 72 : 76}px ${f.num}`;
  const totalBase = y0 + (landscape ? 61 : 110);
  const totalW = width(ctx, h.totalText, totalFont);
  text(ctx, h.totalText, right, totalBase, totalFont, gradient(ctx, h.tier, right - totalW, totalBase, right, totalBase), "right");

  // 닉네임 + 티어 칩. 닉네임은 칩까지 넣고도 옆(가로는 두 칸, 세로는 총점)에 닿지 않게 줄인다
  const chipW = h.tierChip ? tierChipWidth(22) : 0;
  const nameBase = y0 + (landscape ? 102 : 99);
  let chipX = x0;
  if (h.nickname) {
    const font = `700 42px ${f.sans}`;
    const limit = landscape ? m.parts[0].x : right - totalW;
    const name = truncateText(h.nickname, limit - 24 - (chipW ? chipW + 20 : 0) - x0, (value) => width(ctx, value, font));
    text(ctx, name, x0, nameBase, font, TEXT);
    chipX = x0 + width(ctx, name, font) + 20;
  }
  if (h.tierChip) {
    drawTierChip(ctx, tierChipOf(h.tierChip.key), h.tierChip.name, chipX, nameBase - 35, chipW, 40, 22, f);
  }

  // 단계별 곡 수: 오른쪽 끝에 맞춘다. 가로는 총점 아래, 세로는 맨 윗줄
  const countBase = y0 + (landscape ? 104 : 27);
  const labelFont = `500 20px ${f.sans}`;
  const numFont = `700 20px ${f.num}`;
  let cx = right;
  for (const c of [...h.counts].reverse()) {
    const label = `${c.label} `;
    const lw = width(ctx, label, labelFont);
    const nw = width(ctx, String(c.count), numFont);
    cx -= lw + nw;
    text(ctx, label, cx, countBase, labelFont, TEXT_SUB);
    text(ctx, String(c.count), cx + lw, countBase, numFont, c.color);
    cx -= 22;
  }

  for (const part of m.parts) {
    roundRect(ctx, part.x, part.y, part.w, part.h, landscape ? 13 : 10);
    ctx.fillStyle = landscape ? CARD_PANEL : PART_BG;
    ctx.fill();
    if (landscape) {
      text(ctx, part.label, part.x + 17, part.y + 31, `500 17px ${f.sans}`, TEXT_SUB);
      text(ctx, part.countText, part.x + part.w - 17, part.y + 31, `500 17px ${f.sans}`, TEXT_SUB, "right");
      text(ctx, part.sumText, part.x + 17, part.y + 68, `700 33px ${f.num}`, TEXT);
    } else {
      const font = `700 19px ${f.sans}`;
      text(ctx, part.label, part.x + 15, part.y + 32, font, TEXT);
      text(ctx, part.countText, part.x + 15 + width(ctx, part.label, font) + 6, part.y + 32, `500 16px ${f.sans}`, TEXT_SUB);
      text(ctx, part.sumText, part.x + part.w - 15, part.y + 35, `700 27px ${f.num}`, TEXT, "right");
    }
  }
  if (landscape) {
    ctx.fillStyle = LINE;
    ctx.fillRect(x0, y0 + 126, m.contentW, 1);
  }
}

function drawSectionTitle(ctx: Ctx, section: SeasonCardSection, large: boolean, accent: string, f: CardFonts): void {
  if (section.title === null) return;
  if (large) {
    const font = `700 23px ${f.sans}`;
    text(ctx, section.title, section.x, section.y + 23, font, TEXT);
    text(ctx, section.sumText, section.x + width(ctx, section.title, font) + 14, section.y + 23, `700 21px ${f.num}`, accent);
    return;
  }
  text(ctx, section.title, section.x + 4, section.y + 18, `500 15px ${f.sans}`, TEXT_SUB);
  text(ctx, section.sumText, section.x + section.w - 10, section.y + 18, `500 15px ${f.num}`, TEXT_SUB, "right");
}

export function drawSeasonCard(ctx: Ctx, m: SeasonCardModel, f: CardFonts, images: Images = new Map()): void {
  ctx.fillStyle = gradient(ctx, m.header.tier, 0, 0, m.width, m.height);
  ctx.fillRect(0, 0, m.width, m.height);
  roundRect(ctx, CARD_FRAME, CARD_FRAME, m.width - 2 * CARD_FRAME, m.height - 2 * CARD_FRAME, 22);
  ctx.fillStyle = BG;
  ctx.fill();

  drawHeader(ctx, m, f);
  for (const section of m.sections) {
    drawSectionTitle(ctx, section, m.design !== "list", accentColor(m.header.tier), f);
    for (const tile of section.tiles) {
      if (m.design === "basic") drawTile(ctx, tile, f, m.layout === "landscape", images, WIDEST_STAGE);
      else if (m.design === "jacket") drawJacketTile(ctx, tile, f, images);
      else drawRow(ctx, tile, f, images);
    }
  }

  const footY = m.height - CARD_FRAME - 26;
  text(ctx, m.footerLeft, m.contentX, footY, `500 17px ${f.sans}`, TEXT_MUTED);
  text(ctx, m.footerRight, m.contentX + m.contentW, footY, `500 17px ${f.num}`, TEXT_MUTED, "right");
}

/**
 * 캔버스를 만들어 그린 뒤 돌려준다. 브라우저에서만 호출한다.
 * 글꼴·재킷을 받는 동안 signal이 취소되면(다른 디자인을 고름) 큰 캔버스를 만들지 않고 던진다.
 */
export async function renderSeasonCard(model: SeasonCardModel, signal?: AbortSignal): Promise<HTMLCanvasElement> {
  const fonts = readCardFonts();
  const texts = new Set<string>([model.header.title, model.header.nickname ?? "", model.footerLeft]);
  for (const part of model.parts) texts.add(part.label).add(part.countText);
  for (const section of model.sections) {
    texts.add(section.title ?? "");
    for (const tile of section.tiles) texts.add(tile.title).add(tile.patternText);
  }
  const [images] = await Promise.all([loadCardJackets(model), loadFontsFor(texts, fonts)]);
  if (signal?.aborted) {
    throw new Error("season card render aborted");
  }
  const canvas = document.createElement("canvas");
  canvas.width = model.width;
  canvas.height = model.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("canvas 2d is not available");
  }
  drawSeasonCard(ctx, model, fonts, images);
  return canvas;
}
