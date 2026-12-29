import type { Translator } from "@/i18n/translator";
import { formatScore } from "@/lib/format";
import { SEASON_SUMMARY_PARTS, seasonSummaryParts, type NextSeasonGroupKey, type NextSeasonRatingResponse } from "@/lib/next-season";
import {
  CARD_FRAME,
  cardDateLabel,
  countStages,
  tierStyleOf,
  tileView,
  type CardCountView,
  type CardLayout,
  type CardOptions,
  type CardTierStyle,
  type CardTileView,
} from "@/lib/rating-card";
import { siteUrl } from "@/lib/site";

/**
 * 다음 시즌 모드(D133)의 50곡 카드 이미지에서 "무엇을 어디에 그릴지"를 정하는 순수 계산. 그리기는 lib/season-card-draw.ts다.
 * 지금 시즌의 40곡 카드(lib/rating-card.ts)와 배치가 달라 파일을 나눴다. 색 표·글자 만들기·줄임은 그쪽 것을 쓴다.
 *
 *  - 가로(1920): 재킷 타일. 왼쪽 판은 단일 + 복합(단일), 오른쪽 판은 복합·이중·삼중이고 한 줄에 5칸이다.
 *  - 세로(1080): 좌우 목록. 머리의 두 칸이 목록의 제목을 겸한다.
 * 두 쪽의 높이는 목록이 모두 찼을 때만 오른쪽 칸을 조금 높여 맞춘다. 덜 찼을 때 맞추면 칸이 과하게 늘어난다.
 * 한쪽에 곡이 하나도 없으면 다른 쪽이 전체 폭을 쓴다(절반이 빈 이미지가 되지 않게).
 */

/** 재킷 원본의 한 변(px, D54). 타일은 이보다 크게 그리지 않는다 */
export const JACKET_SOURCE = 200;

export const SEASON_CARD = {
  landscape: {
    width: 1920,
    padX: 48,
    padTop: 34,
    /** 안쪽 위에서 첫 구역 제목까지 */
    headerH: 150,
    colGap: 36,
    /** 한쪽 판의 칸 수. 한쪽만 있으면 두 배다 */
    cols: 5,
    itemH: 166,
    itemGap: 9,
    /** 구역 제목 줄(아래 간격 포함)과 구역 사이 */
    titleH: 39,
    sectionGap: 20,
    /** 머리의 두 칸 */
    part: { w: 304, h: 86, gap: 12, y: 24 },
    footH: 66,
  },
  portrait: {
    width: 1080,
    padX: 48,
    padTop: 34,
    headerH: 194,
    colGap: 16,
    cols: 1,
    itemH: 54,
    itemGap: 5,
    titleH: 26,
    sectionGap: 6,
    part: { w: 0, h: 50, gap: 16, y: 138 },
    footH: 61,
  },
} as const;

export interface SeasonCardTile extends CardTileView {
  rank: number;
}

export interface SeasonCardSection {
  key: NextSeasonGroupKey;
  /** 구역 제목. 세로 오른쪽 목록은 머리의 칸이 제목이라 null이다 */
  title: string | null;
  sumText: string;
  x: number;
  y: number;
  w: number;
  tiles: SeasonCardTile[];
}

/** 머리의 두 칸: 이름, 곡 수, 합산 */
export interface SeasonCardPart {
  label: string;
  countText: string;
  sumText: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SeasonCardModel {
  layout: CardLayout;
  width: number;
  height: number;
  contentX: number;
  contentW: number;
  headerY: number;
  header: {
    title: string;
    nickname: string | null;
    /** 구간표가 비어 있으면 null이고 칩을 그리지 않는다 */
    tierChip: { key: string; name: string } | null;
    tier: CardTierStyle;
    totalText: string;
    counts: CardCountView[];
  };
  parts: SeasonCardPart[];
  sections: SeasonCardSection[];
  footerLeft: string;
  footerRight: string;
}

const TITLE_KEYS = {
  SINGLE: "RatingCard.sectionSingle",
  COMPOSITE_SINGLE: "RatingCard.sectionCompositeSingle",
  OTHER: "RatingCard.sectionOther",
} as const;

export function buildSeasonCardModel(layout: CardLayout, data: NextSeasonRatingResponse, t: Translator, options: CardOptions): SeasonCardModel {
  const g = SEASON_CARD[layout];
  const landscape = layout === "landscape";
  const contentX = CARD_FRAME + g.padX;
  const contentW = g.width - 2 * contentX;
  const headerY = CARD_FRAME + g.padTop;
  const columnW = (contentW - g.colGap) / 2;
  const startY = headerY + g.headerH;

  const filled = data.groups.filter((group) => group.items.length > 0);
  const full = data.groups.every((group) => group.items.length >= group.limit);
  const leftKeys: readonly NextSeasonGroupKey[] = SEASON_SUMMARY_PARTS.single.groups;
  const sides = [filled.filter((group) => leftKeys.includes(group.key)), filled.filter((group) => !leftKeys.includes(group.key))];
  const alone = sides.some((side) => side.length === 0);

  /** 한쪽을 위에서부터 쌓는다. itemH를 바꿔 두 번 부를 수 있게 부수 효과 없이 끝 y를 함께 돌려준다 */
  const stack = (side: number, itemH: number): { sections: SeasonCardSection[]; bottom: number } => {
    const x = alone ? contentX : contentX + side * (columnW + g.colGap);
    const w = alone ? contentW : columnW;
    const cols = landscape && alone ? g.cols * 2 : g.cols;
    const itemW = (w - (cols - 1) * g.itemGap) / cols;
    let y = startY;
    const sections = sides[side].map((group, index): SeasonCardSection => {
      // 세로 오른쪽 목록은 머리의 칸이 바로 위에 있어 제목을 겸한다. 전체 폭을 쓰면 어느 칸의 목록인지 모르므로 제목을 둔다
      const titled = landscape || side === 0 || alone;
      y += index > 0 ? g.sectionGap : 0;
      const sectionY = y;
      y += titled ? g.titleH : 3;
      const top = y;
      const rows = Math.ceil(group.items.length / cols);
      y += rows * itemH + (rows - 1) * g.itemGap;
      return {
        key: group.key,
        title: titled ? t(TITLE_KEYS[group.key], { n: group.items.length }) : null,
        sumText: formatScore(group.score),
        x,
        y: sectionY,
        w,
        tiles: group.items.map((item, i) => {
          const box = { x: x + (i % cols) * (itemW + g.itemGap), y: top + Math.floor(i / cols) * (itemH + g.itemGap), w: itemW, h: itemH };
          const tile = tileView(item, box, t, options, data.next.limit);
          return {
            ...tile,
            rank: item.rank,
            partText: landscape ? tile.partText.slice(0, 1) : tile.partText,
            // 단일과 복합(단일)은 구역 이름이 곧 속성이다
            patternText: group.key === "OTHER" ? tile.patternText : "",
          };
        }),
      };
    });
    return { sections, bottom: y };
  };

  const left = stack(0, g.itemH);
  let right = stack(1, g.itemH);
  if (full && !alone) {
    const rows = Math.ceil(sides[1][0].items.length / g.cols);
    right = stack(1, g.itemH + (left.bottom - right.bottom) / rows);
  }

  const partW = landscape ? g.part.w : columnW;
  const partX = landscape ? contentX + (contentW - 2 * partW - g.part.gap) / 2 : contentX;
  const tier = data.next.tier;
  return {
    layout,
    width: g.width,
    height: Math.round(Math.max(left.bottom, right.bottom)) + g.footH + CARD_FRAME,
    contentX,
    contentW,
    headerY,
    header: {
      title: t("RatingCard.title"),
      nickname: options.nickname,
      tierChip: tier ? { key: tier.key, name: tier.displayName } : null,
      tier: tierStyleOf(tier?.key ?? "WHITE"),
      totalText: formatScore(data.next.totalScore),
      counts: countStages(data.groups.flatMap((group) => group.items)),
    },
    parts: seasonSummaryParts(data.groups).map((part, index) => ({
      label: t(SEASON_SUMMARY_PARTS[part.key].labelKey),
      countText: t("RatingCard.songCount", { n: part.count }),
      sumText: formatScore(part.score),
      x: partX + index * (partW + g.part.gap),
      y: headerY + g.part.y,
      w: partW,
      h: g.part.h,
    })),
    sections: [...left.sections, ...right.sections],
    footerLeft: t("RatingCard.footer"),
    footerRight: `${new URL(siteUrl()).host} · ${cardDateLabel(options.now)}`,
  };
}
