import type { Translator } from "@/i18n/translator";
import { patternLabel } from "@/lib/chart-labels";
import { difficultyLabel, formatLevel, formatRate, formatTier, partLabel } from "@/lib/format";
import { elapsedMinutes, formatSigned, formatTotalScore, tierWentUp, weekdayOf, type PlayRow, type PlaySettlement } from "@/lib/play-result";
import { siteUrl } from "@/lib/site";
import { achievementStage } from "@/lib/stage";
import { STAGE_COLORS, tierStyleOf, type CardTierStyle } from "@/lib/rating-card";
import type { AchievementStage } from "@/lib/types";

/**
 * 플레이 결산 공유 이미지(D130)의 "무엇을 어디에 그릴지"를 정하는 순수 계산.
 * 왜 따로 두는가: jsdom(테스트 환경)에는 캔버스가 없어서, 줄 구성·문구·위치는 여기서 테스트하고
 * 캔버스(lib/play-result-share-draw.ts)는 이 모델을 그대로 그리기만 한다(D44의 rating-card.ts와 같은 나눔).
 *
 * 이미지는 사이트 테마와 상관없이 다크 고정이다(보는 사람의 설정에 따라 달라지지 않게, D44와 같다).
 * 서버로 보내는 값은 없다. 닉네임은 그릴 때만 쓰고 저장하지 않는다.
 */

/** 공유할 곡의 범위: 레이팅이 변한 곡만(기본) / 갱신한 곡 전체. */
export type ShareScope = "changed" | "all";
export const SHARE_SCOPES: readonly ShareScope[] = ["changed", "all"];

export interface ShareOptions {
  scope: ShareScope;
  /** 닉네임을 이미지에 그릴지 */
  nickname: boolean;
  /** 곡명 · 서열표 정보를 그릴지. 끄면 `곡 1` 같은 번호와 숫자만 남는다 */
  songInfo: boolean;
  /** 재킷 이미지를 그릴지. 곡명 · 서열표 정보를 껐으면 재킷도 그리지 않는다(재킷으로 곡을 알 수 있어서) */
  jacket: boolean;
}

/** 시트를 열 때마다 이 값으로 시작한다. 이전 선택을 기기에 기억하지 않는다. */
export function defaultShareOptions(personalJacketOn: boolean): ShareOptions {
  return { scope: "changed", nickname: true, songInfo: true, jacket: personalJacketOn };
}

/** 이미지와 글 복사에 담는 곡 줄의 최대 수. 넘으면 `외 N곡`으로 줄인다. */
export const SHARE_MAX_ROWS = 10;

/**
 * 범위에 맞는 곡 줄을 고른다(순서는 결산 시트와 같다: 레이팅 증감 큰 순).
 *  - changed: 레이팅이 실제로 바뀐 곡(증감이 0이 아닌 곡). 레이팅 비대상(`제외`)과 목록 밖 곡은 빠진다.
 *  - all: 이번 플레이에서 갱신한 곡 전체(첫 기록·달성률 상승·풀콤보 달성). 목록에 못 든 곡과 `제외` 곡도 들어간다.
 * "변화 없음" 줄은 어느 범위에도 넣지 않는다(갱신한 곡이 아니라서).
 */
export function selectShareRows(settlement: Pick<PlaySettlement, "rows">, scope: ShareScope): PlayRow[] {
  const updated = settlement.rows.filter((row) => row.status !== "unchanged");
  if (scope === "all") {
    return updated;
  }
  return updated.filter((row) => row.ratingDelta !== null && row.ratingDelta !== 0);
}

/** 그릴 줄과 `외 N곡`의 N을 나눈다. */
export function limitRows<T>(rows: readonly T[], max: number = SHARE_MAX_ROWS): { shown: T[]; hidden: number } {
  return { shown: rows.slice(0, max), hidden: Math.max(0, rows.length - max) };
}

/** 총점 변화 글자. 기호와 숫자는 한 덩어리 글자라서 그릴 때 한 번에 그린다(줄이 바뀌어도 떨어지지 않는다). */
export function deltaText(delta: number): string {
  return delta === 0 ? "± 0.00" : `${delta > 0 ? "▲" : "▼"} ${formatSigned(delta)}`;
}

/** 달성률 변화 글자. 첫 기록은 앞쪽 `첫 기록`이 대신하므로 비운다. 같은 달성률에서 풀콤보만 달성했으면 `단계 상승`. */
export function rateChangeText(row: PlayRow, t: Translator): string {
  if (row.rateDelta === null) {
    return "";
  }
  if (row.status === "unchanged") {
    return t("PlayResult.noChange");
  }
  return row.rateDelta > 0 ? `▲ ${formatSigned(row.rateDelta)}%` : t("PlayResult.stageUp");
}

const seoulStampFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * 시작 시각을 Asia/Seoul로 풀어 쓴다(`2026-12-22`, `21:30`).
 * 결산의 "플레이 하루"(오전 5시 기준, lib/play-day.ts)가 아니라 실제 시작 시각이다. 이미지의 날짜 줄이 이 값을 쓴다.
 */
export function seoulStamp(ms: number): { date: string; time: string } {
  const parts: Record<string, string> = {};
  for (const part of seoulStampFormat.formatToParts(new Date(ms))) {
    parts[part.type] = part.value;
  }
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** 저장 파일 이름: `srpfreaks-play-20261222.png` (시작 날짜, Asia/Seoul) */
export function shareFileName(startedAt: number): string {
  return `srpfreaks-play-${seoulStamp(startedAt).date.replaceAll("-", "")}.png`;
}

/** 날짜 줄: `2026-12-22 (화) 21:30 · 52분 · 3곡` (문구 틀은 결산 시트의 sheetMeta와 같다) */
export function shareDateLine(settlement: PlaySettlement, t: Translator): string {
  const { date, time } = seoulStamp(settlement.startedAt);
  const weekday = t(`PlayResult.wd${weekdayOf(date)}` as "PlayResult.wd0");
  return t("PlayResult.sheetMeta", {
    date: `${date} (${weekday}) ${time}`,
    minutes: elapsedMinutes(settlement.startedAt, settlement.endedAt),
    count: settlement.improvedCount,
  });
}

// ---- 이미지 모델 --------------------------------------------------------------------------------

/** 4:5 세로, 약 1080×1350 실제 픽셀. 화면 미리보기는 줄여서 보인다. */
export const SHARE_WIDTH = 1080;
export const SHARE_HEIGHT = 1350;
export const SHARE_PAD = 60;
export const SHARE_ROW_H = 72;
export const SHARE_ROW_GAP = 6;
/** 곡 줄 왼쪽의 재킷 칸(또는 생성 타일) 한 변 */
export const SHARE_TILE = 56;
/** 맨 아래 구분선 위치 */
export const SHARE_FOOT_LINE_Y = 1266;

export interface ShareRowView {
  chartId: number;
  songId: number;
  y: number;
  /** 곡명. 곡명 · 서열표 정보를 껐으면 `곡 1` */
  label: string;
  /** 생성 타일에 쓰는 글자: 곡명 첫 글자(껐으면 번호) */
  initial: string;
  /** 파트 글자(`Guitar`). 곡 정보를 껐으면 null */
  partText: string | null;
  /** `MAS 9.45 · 서열표 5.7 · 단일`. 곡 정보를 껐으면 null */
  chartText: string | null;
  entered: boolean;
  /** `레이팅 +7.02` 중 숫자 쪽. 레이팅 비대상은 `제외` */
  ratingText: string;
  ratingTone: "up" | "flat";
  /** 레이팅 비대상(`제외`)인가. 숫자가 아니라 글자라서 다른 글꼴로 그린다 */
  ratingExcluded: boolean;
  /** 앞쪽 달성률: 이전 최고 `87.50`, 첫 기록이면 `첫 기록` */
  fromText: string;
  /** fromText가 달성률 숫자인가(아니면 `첫 기록` 글자) */
  fromIsRate: boolean;
  toText: string;
  stageText: string;
  stageColor: string;
  /** `▲ +7.60%` / `단계 상승` / 빈 글자(첫 기록) */
  changeText: string;
  /** 재킷 주소(같은 출처). 재킷을 그리지 않으면 null */
  jacketUrl: string | null;
}

export interface ShareModel {
  width: number;
  height: number;
  pad: number;
  brand: string;
  nickname: string | null;
  dateLine: string;
  deltaText: string;
  deltaTone: "up" | "down" | "flat";
  totalsText: string;
  tierUp: { fromKey: string; fromName: string; toKey: string; toName: string; text: string; style: CardTierStyle } | null;
  ratingLabel: string;
  /** `상위 진입` 배지 글자 */
  enteredText: string;
  rowsTop: number;
  rows: ShareRowView[];
  /** 곡이 한 줄도 없을 때 그리는 줄 */
  emptyText: string | null;
  /** `외 3곡`과 그 위치 */
  moreText: string | null;
  moreY: number;
  footerLeft: string;
  footerRight: string;
  /** 재킷 이미지를 그리는 이미지인가(그릴 주소가 하나라도 있는지는 rows의 jacketUrl) */
  jacketOn: boolean;
}

export interface ShareInput {
  settlement: PlaySettlement;
  options: ShareOptions;
  /** 이미지에 그릴 닉네임 값. 저장하지 않는다 */
  nickname: string | null;
  /** 재킷을 그릴 때만 넘긴다(곡 id → 같은 출처 주소). 사이트 설정이 꺼져 있으면 넘기지 않는다 */
  jacketUrlOf?: (songId: number) => string | null;
  t: Translator;
}

/** 곡 줄 하나의 글자·색. 줄의 y는 호출하는 쪽이 정한다. */
function rowView(row: PlayRow, index: number, y: number, input: ShareInput, jacketOn: boolean): ShareRowView {
  const { t, options } = input;
  const stage: AchievementStage = achievementStage(row.endRate, row.endFullCombo) ?? "C";
  const base = row.pattern
    ? t("PlayResult.chartBasePattern", { tier: formatTier(row.tier, t), pattern: patternLabel(row.pattern, t) })
    : t("PlayResult.chartBase", { tier: formatTier(row.tier, t) });
  const number = index + 1;
  const label = options.songInfo ? row.title : t("PlayShare.songN", { n: number });
  return {
    chartId: row.chartId,
    songId: row.songId,
    y,
    label,
    initial: options.songInfo ? (Array.from(row.title)[0] ?? String(number)) : String(number),
    partText: options.songInfo ? partLabel(row.part) : null,
    chartText: options.songInfo ? `${difficultyLabel(row.difficulty)} ${formatLevel(row.level)} · ${base}` : null,
    entered: row.entered,
    ratingText: row.ratingDelta === null ? t("PlayResult.ratingExcluded") : formatSigned(row.ratingDelta),
    ratingExcluded: row.ratingDelta === null,
    ratingTone: row.ratingDelta !== null && row.ratingDelta > 0 ? "up" : "flat",
    fromIsRate: row.startRate !== null,
    fromText: row.startRate === null ? t("PlayResult.firstRecord") : formatRate(row.startRate),
    toText: formatRate(row.endRate),
    stageText: stage,
    stageColor: STAGE_COLORS[stage],
    changeText: rateChangeText(row, t),
    jacketUrl: jacketOn ? (input.jacketUrlOf?.(row.songId) ?? null) : null,
  };
}

/** 결산 한 건과 옵션 → 그릴 모델. 줄이 많으면 최대 10줄 + `외 N곡`, 한 줄도 없으면 안내 한 줄. */
export function buildShareModel(input: ShareInput): ShareModel {
  const { settlement, options, t } = input;
  const picked = selectShareRows(settlement, options.scope);
  const { shown, hidden } = limitRows(picked);
  // 재킷은 사이트 설정(jacketUrlOf가 있음) + 스위치 + 곡 정보 표시가 모두 켜졌을 때만 그린다
  const jacketOn = options.jacket && options.songInfo && input.jacketUrlOf !== undefined;

  const up = tierWentUp(settlement);
  const rowsTop = up ? 432 : 380;
  const step = SHARE_ROW_H + SHARE_ROW_GAP;
  const rows = shown.map((row, index) => rowView(row, index, rowsTop + index * step, input, jacketOn));
  const rowsEnd = rowsTop + shown.length * step - SHARE_ROW_GAP;
  const delta = settlement.delta;

  return {
    width: SHARE_WIDTH,
    height: SHARE_HEIGHT,
    pad: SHARE_PAD,
    brand: t("PlayShare.imageTitle"),
    nickname: options.nickname && input.nickname ? input.nickname : null,
    dateLine: shareDateLine(settlement, t),
    deltaText: deltaText(delta),
    deltaTone: delta > 0 ? "up" : delta < 0 ? "down" : "flat",
    totalsText: `${formatTotalScore(settlement.startTotal)} → ${formatTotalScore(settlement.endTotal)}`,
    tierUp: up
      ? {
          fromKey: settlement.startTier.key,
          fromName: settlement.startTier.displayName,
          toKey: settlement.endTier.key,
          toName: settlement.endTier.displayName,
          text: t("PlayResult.tierUp", { from: settlement.startTier.displayName, to: settlement.endTier.displayName }),
          style: tierStyleOf(settlement.endTier.key),
        }
      : null,
    ratingLabel: t("PlayResult.ratingLabel"),
    enteredText: t("PlayResult.badgeEntered"),
    rowsTop,
    rows,
    emptyText: shown.length === 0 ? t("PlayShare.emptyRow") : null,
    moreText: hidden > 0 ? t("PlayShare.more", { n: hidden }) : null,
    moreY: rowsEnd + 34,
    footerLeft: t("RatingCard.footer"),
    footerRight: new URL(siteUrl()).host,
    jacketOn,
  };
}

// ---- 글 복사 -----------------------------------------------------------------------------------

/**
 * 이미지 대신 붙여넣을 요약 글.
 * 첫 줄 `플레이 결산 ▲ +12.40`, (승급이면 `Silver → Gold 승급`), 곡별 한 줄, 맨 아래 `비공식 팬 프로젝트`.
 * 곡명 스위치가 꺼져 있으면 곡명 대신 `곡 1`을 쓰고 파트·난이도·서열표 정보도 넣지 않는다. 닉네임·해시태그는 넣지 않는다.
 * 곡 줄 수와 `외 N곡`은 이미지와 같은 규칙이다.
 */
export function buildShareText(input: Omit<ShareInput, "nickname" | "jacketUrlOf">): string {
  const { settlement, options, t } = input;
  const picked = selectShareRows(settlement, options.scope);
  const { shown, hidden } = limitRows(picked);
  const lines: string[] = [t("PlayShare.textHead", { delta: deltaText(settlement.delta) })];
  if (tierWentUp(settlement)) {
    lines.push(t("PlayResult.tierUp", { from: settlement.startTier.displayName, to: settlement.endTier.displayName }));
  }
  if (shown.length === 0) {
    lines.push(t("PlayShare.emptyRow"));
  }
  shown.forEach((row, index) => {
    const view = rowView(row, index, 0, { ...input, nickname: null }, false);
    const name = view.chartText === null ? view.label : `${view.label} (${view.partText} ${view.chartText})`;
    const rate = `${view.fromText} → ${view.toText}${view.changeText ? ` ${view.changeText}` : ""}`;
    const rating = t("PlayShare.textRating", { value: view.ratingText });
    lines.push(`${name} ${rate} · ${rating}${row.entered ? ` · ${t("PlayResult.badgeEntered")}` : ""}`);
  });
  if (hidden > 0) {
    lines.push(t("PlayShare.more", { n: hidden }));
  }
  lines.push(t("PlayShare.textFooter"));
  return lines.join("\n");
}
