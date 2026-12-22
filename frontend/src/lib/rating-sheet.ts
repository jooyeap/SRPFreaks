import type { PlayerTierResponse, SkillEntryResponse, SkillResponse } from "@/lib/api-types";
import type { RatingChange } from "@/lib/records";
import type { InstrumentPart } from "@/lib/types";
import { tierChipBoxSize } from "@/lib/tier-chip";

/**
 * 기록 저장 직후 "레이팅 변화 결과 시트"(D119)의 값과 판단.
 * 화면(components/rating/RatingChangeSheet.tsx)은 여기서 만든 값만 그린다. 이 파일은 서버가 준 값(저장 전/후 SkillResponse, ratingChange)을
 * 비교하고 모양만 바꿀 뿐, 점수·티어를 새로 계산하지 않는다(티어는 서버가 준 tier와 경계값을 그대로 쓴다).
 */

// ---- 움직임 길이·곡선(밀리초) --------------------------------------------------------------
// 시안(레이팅 변화 연출, v5)의 값을 그대로 옮긴 것이다. CSS는 이 값을 `--rs-*` 변수로 받아 쓰므로 길이를 고칠 곳은 여기 한 곳뿐이다.
export const RATING_SHEET_MOTION = {
  /** 시트가 나타나는 시간 */
  sheetIn: 300,
  /** 시트가 자리 잡은 뒤 연출을 시작하기까지 */
  start: 500,
  /** 리스트 편입이 끝나고 숫자가 구르기 시작하기까지 */
  afterList: 500,
  /** 숫자(합계·소계)가 구르기 시작한 뒤 델타·칩·띠가 나타나기까지 */
  land: 1100,
  /** 티어 상승 때 칩·띠가 나타난 뒤 카드 테두리·안내 줄이 최종 값으로 바뀌기까지 */
  settle: 2000,
  /** 자릿수 드럼: 한 칸이 구르는 시간 = base + min(회전 수, stepCap) × perStep, 칸마다 stagger씩 늦게 시작 */
  rollBase: 760,
  rollPerStep: 20,
  rollStepCap: 10,
  rollStagger: 70,
  /** 게이지 채움, 티어 경계를 넘을 때 오른쪽 구간이 늦게 시작하는 시간 */
  gaugeFill: 700,
  gaugeCross: 650,
  gaugeTick: 450,
  /** 리스트 줄이 열리고(높이) 나타나는(투명도) 시간 */
  listRow: 450,
  listFade: 350,
  /** 델타(▲ +n)·안내 줄·칩 교체 */
  fade: 250,
  chipPop: 380,
  /** 카드 살짝 커짐, 테두리 링, 시트 테두리, 배경 틴트, 제목 교체 */
  cardPop: 420,
  edge: 500,
  sheetEdge: 600,
  tint: 700,
  title: 300,
  /** 티어 상승 띠가 천천히 열리는 시간(높이)과 안쪽 내용이 나타나는 시간 */
  band: 1100,
  bandBody: 700,
  bandBodyDelay: 450,
  bandBodyRise: 900,
  bandBodyRiseDelay: 350,
  bandPop: 600,
  bandPopDelay: 250,
  /** 칩에서 퍼지는 가는 고리 두 개 */
  ripple: 1000,
  rippleDelay: 200,
  ease: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  rollEase: "cubic-bezier(0.2, 0.85, 0.25, 1)",
  bandEase: "cubic-bezier(0.25, 0.1, 0.2, 1)",
  rippleEase: "cubic-bezier(0.2, 0.7, 0.3, 1)",
} as const;

/** 티어 상승 띠 안의 칩 하나 폭(px). 실제 칩(lg)을 이 폭으로 줄여 그린다(viewBox 비율 유지). 띠 한 줄(칩 둘 + 화살표 + 간격)이 320px 시트 안에 들어가야 한다 */
export const BAND_CHIP_WIDTH = 84;

/** 시트 뿌리에 style로 내려 주는 CSS 변수. CSS는 숫자를 직접 쓰지 않고 이 변수만 읽는다. */
export function ratingSheetMotionVars(): Record<string, string> {
  const m = RATING_SHEET_MOTION;
  const ms = (n: number) => `${n}ms`;
  const chip = tierChipBoxSize("lg");
  return {
    // 합계 줄의 칩 칸: 칩(lg) 실제 크기 그대로. 칸은 줄어들지 않는다(flex: none)
    "--rs-chip-w": `${chip.w}px`,
    "--rs-chip-h": `${chip.h}px`,
    "--rs-band-chip-w": `${BAND_CHIP_WIDTH}px`,
    "--rs-ms-sheet": ms(m.sheetIn),
    "--rs-ms-gauge": ms(m.gaugeFill),
    "--rs-ms-gauge-cross": ms(m.gaugeCross),
    "--rs-ms-tick": ms(m.gaugeTick),
    "--rs-ms-row": ms(m.listRow),
    "--rs-ms-row-fade": ms(m.listFade),
    "--rs-ms-fade": ms(m.fade),
    "--rs-ms-chip-pop": ms(m.chipPop),
    "--rs-ms-card-pop": ms(m.cardPop),
    "--rs-ms-edge": ms(m.edge),
    "--rs-ms-sheet-edge": ms(m.sheetEdge),
    "--rs-ms-tint": ms(m.tint),
    "--rs-ms-title": ms(m.title),
    "--rs-ms-band": ms(m.band),
    "--rs-ms-band-body": ms(m.bandBody),
    "--rs-ms-band-body-delay": ms(m.bandBodyDelay),
    "--rs-ms-band-rise": ms(m.bandBodyRise),
    "--rs-ms-band-rise-delay": ms(m.bandBodyRiseDelay),
    "--rs-ms-band-pop": ms(m.bandPop),
    "--rs-ms-band-pop-delay": ms(m.bandPopDelay),
    "--rs-ms-ripple": ms(m.ripple),
    "--rs-ms-ripple-delay": ms(m.rippleDelay),
    "--rs-ease": m.ease,
    "--rs-roll-ease": m.rollEase,
    "--rs-ease-band": m.bandEase,
    "--rs-ease-ripple": m.rippleEase,
  };
}

/**
 * 연출 단계가 바뀌는 시각(시트가 열린 뒤 ms). 0 = 시트가 나타남(자동), 1 = 리스트가 움직임, 2 = 숫자·게이지가 움직임,
 * 3 = 숫자가 자리 잡음(델타·칩·띠·테두리), 4 = 모두 끝남(카드 티어 색·안내 줄이 최종 값).
 * 시안: 리스트 T0=500, 숫자 T0+500, 착지 숫자+1100, 마무리 착지+2000.
 */
export function ratingSheetPhaseTimes(): [number, number, number, number] {
  const m = RATING_SHEET_MOTION;
  const t1 = m.start;
  const t2 = t1 + m.afterList;
  const t3 = t2 + m.land;
  const t4 = t3 + m.settle;
  return [t1, t2, t3, t4];
}

// ---- 시트를 띄울 조건 -----------------------------------------------------------------------

export interface SheetTierInfo {
  key: string;
  displayName: string;
  minScore: number;
  nextDisplayName: string | null;
  nextMinScore: number | null;
}

const toSheetTier = (t: PlayerTierResponse): SheetTierInfo => ({
  key: t.key,
  displayName: t.displayName,
  minScore: t.minScore,
  nextDisplayName: t.nextDisplayName,
  nextMinScore: t.nextMinScore,
});

/** 소수 둘째 자리로 맞춘다(서버가 내리는 점수와 같은 자릿수). 부동소수점 찌꺼기(0.1+0.2)를 없애려는 것이다. */
export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * 시트를 띄울지 판단한다. 아래 둘 중 하나일 때만 true다.
 *  1. 티어가 올랐다(저장 뒤 티어의 최소 점수가 저장 전보다 크다)
 *  2. 합계가 올랐고 레이팅 상위 목록(단일 15 / 그 외 25)이 바뀌었다
 * 합계가 오르지 않았으면 항상 false다: 목록 밖이라 그대로이거나, 최고 기록 이하이거나, 수정으로 내려간 경우다(내려가는 연출은 만들지 않는다).
 */
export function shouldShowRatingSheet(input: {
  tierBefore: Pick<SheetTierInfo, "minScore">;
  tierAfter: Pick<SheetTierInfo, "minScore">;
  totalBefore: number;
  totalAfter: number;
  listChanged: boolean;
}): boolean {
  if (!(round2(input.totalAfter - input.totalBefore) > 0)) {
    return false;
  }
  if (input.tierAfter.minScore > input.tierBefore.minScore) {
    return true;
  }
  return input.listChanged;
}

/** 두 목록(같은 그룹의 저장 전/후)이 달라졌는가: 곡 구성·순서·점수 중 하나라도 다르면 true. */
export function ratingListChanged(before: readonly SkillEntryResponse[], after: readonly SkillEntryResponse[]): boolean {
  if (before.length !== after.length) {
    return true;
  }
  return before.some((e, i) => e.songDifficultyId !== after[i].songDifficultyId || e.score !== after[i].score);
}

// ---- 게이지 ---------------------------------------------------------------------------------

/**
 * 구간 게이지(80% 모델). 현재(저장 전) 티어 구간 전체 [minScore, nextMinScore]를 트랙 왼쪽 80%에 그리고 경계는 80% 위치의 눈금이다.
 * 경계를 넘은 점수는 오른쪽 20%에 그린다: 오른쪽 구간의 범위는 (경계 − 구간 최소점) × RIGHT_RANGE_RATIO(500점 티어면 125점).
 * 두 구간의 폭은 4:1(GAUGE_LEFT_FLEX : GAUGE_RIGHT_FLEX)이고 CSS가 이 값을 그대로 쓴다.
 */
export const GAUGE_RIGHT_RANGE_RATIO = 0.25;
export const GAUGE_LEFT_FLEX = 4;
export const GAUGE_RIGHT_FLEX = 1;

export type GaugeModel =
  | {
      kind: "range";
      /** 구간 최소점(저장 전 티어의 시작 점수)과 경계(다음 티어 시작 점수) */
      lo: number;
      hi: number;
      /** 이 저장으로 경계를 넘는가(티어가 오름) */
      crossed: boolean;
      /** 왼쪽 라벨 = 저장 전 티어 이름, 눈금 라벨 = 눈금(hi)이 가리키는 경계의 티어 이름(= 저장 전 티어의 다음 티어). 두 단계 이상 넘어도 도착 티어가 아니라 이 경계의 이름이다 */
      leftName: string;
      nextName: string;
    }
  | { kind: "top"; name: string; lo: number } // 저장 전에 이미 최상위 티어: 경계가 없어 가득 찬 막대 하나
  | { kind: "none" }; // 다음 티어는 있는데 경계 점수를 모르는 비정상 데이터: 게이지를 그리지 않는다

export function gaugeModel(tierBefore: SheetTierInfo, tierAfter: SheetTierInfo): GaugeModel {
  if (tierBefore.nextDisplayName === null) {
    return { kind: "top", name: tierBefore.displayName, lo: tierBefore.minScore };
  }
  if (tierBefore.nextMinScore === null || tierBefore.nextMinScore <= tierBefore.minScore) {
    return { kind: "none" };
  }
  const crossed = tierAfter.minScore > tierBefore.minScore;
  return {
    kind: "range",
    lo: tierBefore.minScore,
    hi: tierBefore.nextMinScore,
    crossed,
    leftName: tierBefore.displayName,
    // 눈금 숫자(hi)가 항상 저장 전 티어의 다음 경계라서 이름도 그 경계의 티어로 맞춘다. 한 단계만 넘으면 도착 티어와 같아 전과 같고,
    // 두 단계 이상 넘으면(가져오기처럼 여러 곡이 한꺼번에 반영될 때) 도착 티어 이름이 붙어 숫자와 어긋나던 것을 바로잡는다
    nextName: tierBefore.nextDisplayName,
  };
}

/** 합계 → 왼쪽·오른쪽 구간을 채울 비율(0~1). 범위 밖은 끝으로 맞춘다. */
export function gaugeFill(model: GaugeModel, total: number): { left: number; right: number } {
  if (model.kind === "none") {
    return { left: 0, right: 0 };
  }
  if (model.kind === "top") {
    return { left: 1, right: 1 };
  }
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const span = model.hi - model.lo;
  return {
    left: clamp((total - model.lo) / span),
    right: clamp((total - model.hi) / (span * GAUGE_RIGHT_RANGE_RATIO)),
  };
}

export type UntilLine =
  | { kind: "next"; name: string; remaining: number }
  | { kind: "top"; excess: number };

/** 게이지 아래 한 줄: 다음 티어까지 남은 점수, 또는 최상위 티어면 `최고 티어 · +초과점수`(초과 = 합계 − 이 티어의 시작 점수). */
export function untilLine(tier: SheetTierInfo, total: number): UntilLine {
  if (tier.nextDisplayName === null || tier.nextMinScore === null) {
    return { kind: "top", excess: round2(Math.max(total - tier.minScore, 0)) };
  }
  return { kind: "next", name: tier.nextDisplayName, remaining: round2(Math.max(tier.nextMinScore - total, 0)) };
}

// ---- 숫자 굴러가기(자릿수 드럼) ------------------------------------------------------------

/** 드럼 칸 폭(글자 크기의 배수). globals.css의 .rs-cell(0.62em)·.rs-cell[data-fixed](0.32em)와 같아야 한다(그라데이션 위치 계산과 폭 테스트가 쓴다) */
export const DRUM_DIGIT_EM = 0.62;
export const DRUM_FIXED_EM = 0.32;

export interface DrumCell {
  /** digit = 숫자 칸(굴러갈 수 있음), fixed = 점·쉼표 같은 글자 */
  kind: "digit" | "fixed";
  /** 굴러가기 시작하는 글자와 끝나는 글자 */
  from: string;
  to: string;
  /** 시작 숫자에서 끝 숫자까지 올라가는 칸 수(0이면 안 굴러간다). 가장 왼쪽 바뀐 칸은 한 바퀴(10)를 더 돈다 */
  steps: number;
}

/**
 * 저장 전 → 후 점수 글자(예 `5481.40` → `5512.85`)를 칸별로 나눈다. 오른쪽 끝을 맞추고, 앞이 비면 0에서 시작한다.
 * 같은 숫자 칸은 steps 0(그대로), 바뀐 칸은 (끝 − 시작 + 10) % 10칸을 올라가고, 가장 왼쪽에서 바뀐 칸은 10칸을 더 돈다.
 */
export function drumCells(from: string, to: string): DrumCell[] {
  const len = Math.max(from.length, to.length);
  const f = from.padStart(len, " ");
  const t = to.padStart(len, " ");
  let firstChanged = true;
  const cells: DrumCell[] = [];
  for (let i = 0; i < len; i++) {
    const tc = t[i];
    const fc = f[i];
    if (tc === " ") {
      continue; // 끝 글자가 비면(자릿수가 줄어든 경우) 그릴 칸이 없다
    }
    if (!/\d/.test(tc)) {
      cells.push({ kind: "fixed", from: tc, to: tc, steps: 0 });
      continue;
    }
    if (fc === tc) {
      cells.push({ kind: "digit", from: tc, to: tc, steps: 0 });
      continue;
    }
    const fd = /\d/.test(fc) ? Number(fc) : 0;
    let steps = (Number(tc) - fd + 10) % 10;
    if (firstChanged) {
      steps += 10;
      firstChanged = false;
    }
    cells.push({ kind: "digit", from: String(fd), to: tc, steps });
  }
  return cells;
}

/** 바뀐 칸마다 굴러가기 시작 시각(ms, 숫자가 구르기 시작한 때부터)과 걸리는 시간. 안 굴러가는 칸은 null. */
export function rollSchedule(cells: readonly DrumCell[]): ({ delay: number; duration: number } | null)[] {
  const m = RATING_SHEET_MOTION;
  let order = 0;
  return cells.map((cell) => {
    if (cell.kind !== "digit" || cell.steps === 0) {
      return null;
    }
    const slot = { delay: order * m.rollStagger, duration: m.rollBase + Math.min(cell.steps, m.rollStepCap) * m.rollPerStep };
    order += 1;
    return slot;
  });
}

// ---- 리스트 ---------------------------------------------------------------------------------

export type SheetGroup = "single" | "other";

export interface SheetListRow {
  kind: "row";
  /** React key. 같은 곡이 두 줄(옛 줄·새 줄)이 될 수 있어 곡 id와 종류를 함께 쓴다 */
  key: string;
  songDifficultyId: number;
  title: string;
  /** 이번에 저장한 곡의 줄인가(강조) */
  saved: boolean;
  /**
   * new = 이번 저장으로 목록에 새로 끼어든 줄(처음엔 접혀 있다), gone = 이번 저장으로 밀려나거나 옛 자리에서 빠지는 줄(끝에 접힌다), keep = 그대로 남는 줄
   */
  motion: "keep" | "new" | "gone";
  /** 저장 전·후 순위. 새 줄의 beforeRank, 빠지는 줄의 afterRank는 null */
  beforeRank: number | null;
  afterRank: number | null;
  /** 저장 전·후 점수(줄 안에서 보여 줄 값은 최종 점수) */
  score: number;
  /** 새로 목록에 들어온 곡이면 NEW 표시 */
  entered: boolean;
}

export interface SheetListGap {
  kind: "gap";
  key: string;
}

export type SheetListItem = SheetListRow | SheetListGap;

/** 저장한 곡 앞뒤로 보여 줄 줄 수(위로 2줄, 아래로 2줄) */
const WINDOW_AROUND = 2;

/**
 * 저장 전·후 목록(같은 그룹)을 비교해 시트 리스트에 그릴 줄을 만든다.
 *  - 저장한 곡이 새로 들어갔다: 새 줄(new)이 그 순위에 끼어들고, 아래 줄들은 순위가 +1 된다. 목록이 꽉 차 있었다면 마지막 줄이 밀려난다(gone).
 *  - 저장한 곡이 이미 있었고 순위가 올랐다: 옛 자리의 줄(gone)이 접히고 새 순위에 새 줄(new, NEW 표시 없음)이 끼어든다.
 *  - 순위가 그대로이고 점수만 올랐다: 한 줄(keep)의 점수만 최종 값이다.
 * 전체 15·25줄을 모두 그리지 않고 저장한 곡 위아래 2줄과, 밀려나는 줄(과 그 앞 줄)만 남기며 떨어진 곳은 gap(⋯)으로 잇는다.
 */
export function buildSheetList(
  before: readonly SkillEntryResponse[],
  after: readonly SkillEntryResponse[],
  savedId: number,
): SheetListItem[] {
  const afterIndex = new Map(after.map((e, i) => [e.songDifficultyId, i]));
  const beforeIdx = before.findIndex((e) => e.songDifficultyId === savedId);
  const afterIdx = after.findIndex((e) => e.songDifficultyId === savedId);
  const rows: SheetListRow[] = before.map((e, i) => {
    const isSaved = e.songDifficultyId === savedId;
    const to = afterIndex.get(e.songDifficultyId);
    const sameSlot = isSaved && to !== undefined && to === i;
    const gone = to === undefined || (isSaved && !sameSlot);
    return {
      kind: "row",
      key: `${e.songDifficultyId}:old`,
      songDifficultyId: e.songDifficultyId,
      title: e.title,
      saved: isSaved,
      motion: gone ? "gone" : "keep",
      beforeRank: i + 1,
      afterRank: gone ? null : (to as number) + 1,
      score: sameSlot && to !== undefined ? after[to].score : e.score,
      entered: false,
    };
  });
  if (afterIdx >= 0 && !(beforeIdx >= 0 && beforeIdx === afterIdx)) {
    const e = after[afterIdx];
    const newRow: SheetListRow = {
      kind: "row",
      key: `${e.songDifficultyId}:new`,
      songDifficultyId: e.songDifficultyId,
      title: e.title,
      saved: true,
      motion: "new",
      beforeRank: null,
      afterRank: afterIdx + 1,
      score: e.score,
      entered: beforeIdx < 0,
    };
    rows.splice(Math.min(afterIdx, rows.length), 0, newRow);
  }
  const focus = rows.findIndex((r) => r.saved && r.motion !== "gone");
  const keepIdx = new Set<number>();
  if (focus >= 0) {
    for (let i = focus - WINDOW_AROUND; i <= focus + WINDOW_AROUND; i++) keepIdx.add(i);
  }
  rows.forEach((r, i) => {
    if (r.motion === "gone") {
      keepIdx.add(i);
      keepIdx.add(i - 1);
    }
  });
  const items: SheetListItem[] = [];
  let last = -1;
  rows.forEach((r, i) => {
    if (!keepIdx.has(i)) return;
    if (last >= 0 && i - last > 1) {
      items.push({ kind: "gap", key: `gap:${i}` });
    }
    items.push(r);
    last = i;
  });
  return items;
}

// ---- 시트에 그릴 값 --------------------------------------------------------------------------

/**
 * 시트의 숫자·티어 부분(합계 카드, 게이지, 티어 상승 연출)에 필요한 값. 기록 저장(RatingSheetData)과 가져오기(ImportSheetData)가 함께 쓴다.
 * 연출 컴포넌트(RatingSheetShell)는 이 값만 알고, 위쪽 저장 요약 줄과 아래 목록은 각 쪽이 슬롯으로 끼운다.
 */
export interface RatingSheetCore {
  /** 이번에 점수가 바뀐 그룹. 기록 저장은 한 그룹, 가져오기는 둘 다일 수 있다(바뀐 그룹의 소계만 드럼으로 굴러간다) */
  group: SheetGroup | "both";
  totalBefore: number;
  totalAfter: number;
  /** 합계 증가분(소수 둘째 자리, 양수) */
  delta: number;
  singleBefore: number;
  singleAfter: number;
  otherBefore: number;
  otherAfter: number;
  tierBefore: SheetTierInfo;
  tierAfter: SheetTierInfo;
  /** 이 저장으로 티어가 올랐는가 */
  tierUp: boolean;
}

export interface RatingSheetData extends RatingSheetCore {
  song: { songDifficultyId: number; songId: number; title: string; part: InstrumentPart; rate: number };
  group: SheetGroup;
  /** 그룹 한도(단일 15 / 그 외 25 등 서버 설정 값) */
  limit: number;
  list: SheetListItem[];
}

/**
 * 저장 전 레이팅(캐시에 있던 SkillResponse)과 저장 후 레이팅(다시 받은 SkillResponse), 서버의 ratingChange로 시트 값을 만든다.
 * 시트를 띄울 조건이 아니거나, 값이 서로 맞지 않으면(저장 전 캐시가 오래돼 합계가 ratingChange와 다름 등) null이라 시트를 띄우지 않는다. 추측으로 채우지 않는다.
 */
export function buildRatingSheet(input: {
  before: SkillResponse | undefined;
  after: SkillResponse | undefined;
  change: RatingChange | null | undefined;
  saved: { songDifficultyId: number; songId: number; title: string; part: InstrumentPart; rate: number };
}): RatingSheetData | null {
  const { before, after, change, saved } = input;
  if (!before || !after || !change || !change.inList || !change.group) {
    return null;
  }
  // 저장 전 캐시가 이번 저장 직전의 값인지 확인한다(다른 기기에서 저장했거나 캐시가 오래됐으면 건너뛴다). 합계는 모두 소수 둘째 자리 값이다.
  const consistent =
    Math.abs(before.totalScore - change.totalBefore) <= 0.011 && Math.abs(after.totalScore - change.totalAfter) <= 0.011;
  if (!consistent) {
    return null;
  }
  const group: SheetGroup = change.group === "SINGLE" ? "single" : "other";
  const beforeList = group === "single" ? before.single : before.other;
  const afterList = group === "single" ? after.single : after.other;
  const tierBefore = toSheetTier(before.tier);
  const tierAfter = toSheetTier(after.tier);
  const show = shouldShowRatingSheet({
    tierBefore,
    tierAfter,
    totalBefore: before.totalScore,
    totalAfter: after.totalScore,
    listChanged: ratingListChanged(beforeList, afterList),
  });
  if (!show) {
    return null;
  }
  return {
    song: saved,
    group,
    limit: group === "single" ? after.singleLimit : after.otherLimit,
    totalBefore: before.totalScore,
    totalAfter: after.totalScore,
    delta: round2(after.totalScore - before.totalScore),
    singleBefore: before.singleScore,
    singleAfter: after.singleScore,
    otherBefore: before.otherScore,
    otherAfter: after.otherScore,
    tierBefore,
    tierAfter,
    tierUp: tierAfter.minScore > tierBefore.minScore,
    list: buildSheetList(beforeList, afterList, saved.songDifficultyId),
  };
}

// ---- 가져오기(D120): 여러 곡이 한꺼번에 바뀐 목록 ---------------------------------------------

/** 가져오기 시트 목록에서 점수가 오른 곡·새로 들어온 곡을 보여 줄 최대 줄 수(가져오기는 20곡까지 올 수 있다). 나머지는 `외 n곡` 한 줄이다 */
export const IMPORT_SHEET_MAX_ROWS = 5;
/** 밀려난 곡은 위 한도와 따로 최대 이 줄 수만 보여 준다(가장 높은 점수의 곡부터). 밀려난 곡은 `외 n곡`에 세지 않는다 */
export const IMPORT_SHEET_MAX_GONE_ROWS = 2;

export type ImportChangeKind = "up" | "new" | "gone";

export interface ImportChangeRow {
  kind: ImportChangeKind;
  /** React key. 곡 id만으로는 그룹이 다른 같은 채보가 없으므로(한 채보는 한 그룹) id와 종류를 쓴다 */
  key: string;
  songDifficultyId: number;
  title: string;
  part: InstrumentPart;
  group: SheetGroup;
  /** 그룹 안 순위(1부터). new는 beforeRank, gone은 afterRank가 null */
  beforeRank: number | null;
  afterRank: number | null;
  beforeScore: number | null;
  afterScore: number | null;
  /**
   * 이 줄의 점수 증가분. up = 후 − 전, new = 새 점수 − 짝지은 밀려난 곡의 점수(목록이 덜 찼으면 새 점수 전체), gone = null.
   * 가져오기는 새로 들어온 곡과 밀려난 곡이 여러 개일 수 있어서, 높은 점수끼리 차례로 짝지어 뺀다(짝은 화면 순서·합계에 쓰이지 않는 표시용이고,
   * 모든 줄의 증가분을 더하면 그 그룹의 소계 증가분과 같다).
   */
  delta: number | null;
}

/**
 * 한 그룹의 저장 전·후 목록을 비교해 바뀐 줄을 모두 만든다(보여 줄 줄을 고르는 일은 selectImportRows).
 *  - up: 두 목록에 모두 있고 점수가 올랐다(같은 곡의 다른 채보는 채보 id가 달라 각각 센다)
 *  - new: 후 목록에만 있다(저장 전엔 상위 목록 밖이었다)
 *  - gone: 전 목록에만 있다(밀려났다)
 * 점수가 그대로이거나 순위만 바뀐 곡, 점수가 내려간 곡은 바뀐 곡으로 세지 않는다(내려가는 연출은 만들지 않는다).
 */
export function compareImportGroup(
  before: readonly SkillEntryResponse[],
  after: readonly SkillEntryResponse[],
  group: SheetGroup,
): ImportChangeRow[] {
  const beforeAt = new Map(before.map((e, i) => [e.songDifficultyId, i]));
  const afterAt = new Map(after.map((e, i) => [e.songDifficultyId, i]));
  const base = (e: SkillEntryResponse) => ({ songDifficultyId: e.songDifficultyId, title: e.title, part: e.part, group });
  const ups: ImportChangeRow[] = [];
  const news: ImportChangeRow[] = [];
  const gones: ImportChangeRow[] = [];
  after.forEach((e, i) => {
    const from = beforeAt.get(e.songDifficultyId);
    if (from === undefined) {
      news.push({ ...base(e), kind: "new", key: `${e.songDifficultyId}:new`, beforeRank: null, afterRank: i + 1, beforeScore: null, afterScore: e.score, delta: null });
      return;
    }
    const gain = round2(e.score - before[from].score);
    if (gain > 0) {
      ups.push({ ...base(e), kind: "up", key: `${e.songDifficultyId}:up`, beforeRank: from + 1, afterRank: i + 1, beforeScore: before[from].score, afterScore: e.score, delta: gain });
    }
  });
  before.forEach((e, i) => {
    if (!afterAt.has(e.songDifficultyId)) {
      gones.push({ ...base(e), kind: "gone", key: `${e.songDifficultyId}:gone`, beforeRank: i + 1, afterRank: null, beforeScore: e.score, afterScore: null, delta: null });
    }
  });
  // 새로 들어온 곡의 증가분: 점수가 높은 순으로, 점수가 높은 밀려난 곡과 차례로 짝지어 뺀다. 짝이 없으면(목록이 덜 찼다) 새 점수 전체다
  const byScoreDesc = (a: number | null, b: number | null) => (b ?? 0) - (a ?? 0);
  const newSorted = [...news].sort((a, b) => byScoreDesc(a.afterScore, b.afterScore));
  const goneSorted = [...gones].sort((a, b) => byScoreDesc(a.beforeScore, b.beforeScore));
  newSorted.forEach((row, i) => {
    row.delta = round2((row.afterScore ?? 0) - (goneSorted[i]?.beforeScore ?? 0));
  });
  return [...ups, ...news, ...gones];
}

export interface ImportRowSelection {
  /** 보여 줄 줄: 점수가 오른 곡·새로 들어온 곡(증가분 큰 순, 최대 IMPORT_SHEET_MAX_ROWS) 다음에 밀려난 곡(최대 IMPORT_SHEET_MAX_GONE_ROWS) */
  rows: ImportChangeRow[];
  /** 상위 목록이 바뀐 곡 수(점수가 오른 곡 + 새로 들어온 곡, 밀려난 곡 제외) */
  changed: number;
  /** 한도 때문에 접힌 바뀐 곡 수(`외 n곡`) */
  hidden: number;
}

/**
 * 바뀐 줄 중 보여 줄 줄을 고른다. 점수가 오른 곡·새로 들어온 곡을 증가분이 큰 순서로 최대 5줄, 동점이면 새 순위가 높은 순 → 단일이 먼저 → 채보 id 순.
 * 밀려난 곡은 5줄 한도에 넣지 않고 가장 높은 점수 2곡까지만 끝에 붙인다. `changed`·`hidden`은 밀려난 곡을 세지 않아
 * 머리 줄의 `상위 목록이 바뀐 곡 M곡`과 `보여 준 줄 + 외 n곡`이 같은 숫자로 맞는다.
 */
export function selectImportRows(all: readonly ImportChangeRow[]): ImportRowSelection {
  const rank = (r: ImportChangeRow) => r.afterRank ?? Number.MAX_SAFE_INTEGER;
  const groupOrder = (r: ImportChangeRow) => (r.group === "single" ? 0 : 1);
  const gainers = all
    .filter((r) => r.kind !== "gone")
    .sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0) || rank(a) - rank(b) || groupOrder(a) - groupOrder(b) || a.songDifficultyId - b.songDifficultyId);
  const gones = all
    .filter((r) => r.kind === "gone")
    .sort((a, b) => (b.beforeScore ?? 0) - (a.beforeScore ?? 0) || (a.beforeRank ?? 0) - (b.beforeRank ?? 0) || a.songDifficultyId - b.songDifficultyId);
  const shownGainers = gainers.slice(0, IMPORT_SHEET_MAX_ROWS);
  return {
    rows: [...shownGainers, ...gones.slice(0, IMPORT_SHEET_MAX_GONE_ROWS)],
    changed: gainers.length,
    hidden: gainers.length - shownGainers.length,
  };
}

export interface ImportSheetData extends RatingSheetCore {
  /** 이번에 저장한 곡 수(commit 응답의 saved) */
  savedCount: number;
  /** 상위 목록이 바뀐 곡 수(밀려난 곡 제외) */
  changedCount: number;
  rows: ImportChangeRow[];
  /** `외 n곡`의 n */
  hidden: number;
}

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** SkillResponse가 시트를 만들 만큼 온전한가. 일부 값이 없거나 모양이 다르면(응답이 비었거나 옛 캐시) false다 */
function isUsableSkill(s: SkillResponse | null | undefined): s is SkillResponse {
  if (!s || !s.tier || !Array.isArray(s.single) || !Array.isArray(s.other)) return false;
  const t = s.tier;
  return (
    isNum(s.totalScore) &&
    isNum(s.singleScore) &&
    isNum(s.otherScore) &&
    isNum(s.singleLimit) &&
    isNum(s.otherLimit) &&
    typeof t.key === "string" &&
    typeof t.displayName === "string" &&
    isNum(t.minScore)
  );
}

/**
 * 가져오기 저장 직전·직후의 SkillResponse(서버가 준 값)로 시트 값을 만든다. 점수·티어를 새로 계산하지 않고 두 목록을 비교만 한다.
 * 시트를 띄울 조건(shouldShowRatingSheet: 합계가 올랐고, 티어가 올랐거나 단일 15 / 그 외 25 목록이 바뀜)이 아니거나,
 * 값이 서로 맞지 않으면(없음·모양 다름·한도가 달라짐·합계가 단일+그 외와 안 맞음) null이다. 추측으로 채우지 않는다.
 */
export function buildImportRatingSheet(input: {
  before: SkillResponse | null | undefined;
  after: SkillResponse | null | undefined;
  savedCount: number;
}): ImportSheetData | null {
  const { before, after, savedCount } = input;
  if (!(savedCount > 0) || !isUsableSkill(before) || !isUsableSkill(after)) {
    return null;
  }
  if (before.singleLimit !== after.singleLimit || before.otherLimit !== after.otherLimit) {
    return null;
  }
  // 합계 = 단일 + 그 외(각각 소수 둘째 자리로 맞춘 값이라 0.02까지 어긋날 수 있다)
  const sumOk = (s: SkillResponse) => Math.abs(s.totalScore - (s.singleScore + s.otherScore)) <= 0.02;
  if (!sumOk(before) || !sumOk(after)) {
    return null;
  }
  const singleGain = round2(after.singleScore - before.singleScore);
  const otherGain = round2(after.otherScore - before.otherScore);
  const delta = round2(after.totalScore - before.totalScore);
  if (!(delta > 0) || (singleGain === 0 && otherGain === 0)) {
    return null;
  }
  const tierBefore = toSheetTier(before.tier);
  const tierAfter = toSheetTier(after.tier);
  const listChanged = ratingListChanged(before.single, after.single) || ratingListChanged(before.other, after.other);
  if (!shouldShowRatingSheet({ tierBefore, tierAfter, totalBefore: before.totalScore, totalAfter: after.totalScore, listChanged })) {
    return null;
  }
  const picked = selectImportRows([
    ...compareImportGroup(before.single, after.single, "single"),
    ...compareImportGroup(before.other, after.other, "other"),
  ]);
  return {
    group: singleGain !== 0 && otherGain !== 0 ? "both" : singleGain !== 0 ? "single" : "other",
    savedCount,
    changedCount: picked.changed,
    rows: picked.rows,
    hidden: picked.hidden,
    totalBefore: before.totalScore,
    totalAfter: after.totalScore,
    delta,
    singleBefore: before.singleScore,
    singleAfter: after.singleScore,
    otherBefore: before.otherScore,
    otherAfter: after.otherScore,
    tierBefore,
    tierAfter,
    tierUp: tierAfter.minScore > tierBefore.minScore,
  };
}
