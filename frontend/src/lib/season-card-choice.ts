import { CARD_LAYOUTS, type CardLayout } from "@/lib/rating-card";
import { SEASON_CARD_DESIGNS, type SeasonCardDesign } from "@/lib/season-card";

/**
 * 다음 시즌 모드의 카드 이미지에서 마지막으로 고른 디자인과 방향(D133). 이 기기(localStorage)에만 `jacket:landscape` 모양으로 남긴다.
 * 방향은 목록을 고른 동안에도 재킷·기본에서 고른 값을 지킨다(목록은 세로만 있다). 저장소를 못 쓰거나 모르는 값이면 기본값이다.
 */
export interface SeasonCardChoice {
  design: SeasonCardDesign;
  layout: CardLayout;
}

export const SEASON_CARD_CHOICE_KEY = "srp.seasonCard";
export const DEFAULT_SEASON_CARD_CHOICE: SeasonCardChoice = { design: "jacket", layout: "landscape" };

export function readSeasonCardChoice(): SeasonCardChoice {
  try {
    const parts = (localStorage.getItem(SEASON_CARD_CHOICE_KEY) ?? "").split(":");
    const design = SEASON_CARD_DESIGNS.find((value) => value === parts[0]);
    const layout = CARD_LAYOUTS.find((value) => value === parts[1]);
    return design && layout && parts.length === 2 ? { design, layout } : DEFAULT_SEASON_CARD_CHOICE;
  } catch {
    return DEFAULT_SEASON_CARD_CHOICE;
  }
}

export function saveSeasonCardChoice({ design, layout }: SeasonCardChoice): void {
  try {
    localStorage.setItem(SEASON_CARD_CHOICE_KEY, `${design}:${layout}`);
  } catch {
    // 저장할 수 없어도 열려 있는 창에서는 바뀐다
  }
}
