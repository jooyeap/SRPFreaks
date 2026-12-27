import type { PlayerTierResponse, SkillEntryResponse, SkillResponse } from "@/lib/api-types";
import { MINUS } from "@/lib/format";
import { playDayKey } from "@/lib/play-day";
import type { DifficultyType, InstrumentPart } from "@/lib/types";

/**
 * "플레이 결산"(D129)의 값과 계산. 화면(components/play-result)은 여기서 만든 값만 그린다.
 *
 * 원칙 세 가지:
 *  1. 서버 저장이 없다. 시작 스냅샷과 결산 기록은 이 기기(localStorage)에만 둔다(lib/play-result-store.ts).
 *  2. 레이팅 수식을 다시 계산하지 않는다. 합계·곡 점수는 서버(/skills/me)가 준 값의 전후 차이만 쓴다(D119 선례).
 *  3. 변화의 기준은 "플레이 시작 전 최고 기록"이다. 시작 전보다 낮게 친 기록은 최고 기록이 아니라서 변화로 세지 않는다.
 */

/** 기록 한 채보의 최고 달성률과 풀콤보 여부(서버의 "채보별 최고" 규칙과 같다: 달성률은 최댓값, 풀콤보는 하나라도 있으면 true). */
export interface ChartBest {
  rate: number;
  fullCombo: boolean;
}

/**
 * 플레이 시작 때 이 기기에 남기는 스냅샷. 곡명·이메일·토큰은 넣지 않는다(채보 번호와 숫자만).
 * cursor는 "시작 순간까지 입력된 가장 최근 기록"의 표시다. 이보다 나중에 입력·수정된 기록만 이번 플레이로 센다
 * (서버 시각끼리 비교하므로 내 기기 시계가 틀려도 어긋나지 않는다).
 */
export interface PlayStartSnapshot {
  version: 1;
  userId: number;
  /** 시작 시각(밀리초, 이 기기의 시계). 경과 시간과 하루 묶음에만 쓴다 */
  startedAt: number;
  totalScore: number;
  tier: PlayerTierResponse;
  /** 채보 번호(문자열) → 시작 전 최고 기록 */
  charts: Record<string, ChartBest>;
  /** 채보 번호(문자열) → 시작 때 상위 목록(단일+그 외)에 있던 그 채보의 점수 */
  scores: Record<string, number>;
  cursor: { updatedAt: number; recordId: number } | null;
}

/** 시작 이후 입력·수정된 기록 한 건(표시와 비교에 필요한 값만). */
export interface TouchedRecord {
  id: number;
  updatedAt: number;
  songDifficultyId: number;
  songId: number;
  title: string;
  part: InstrumentPart;
  difficulty: DifficultyType;
  level: number;
  achievementRate: number;
  fullCombo: boolean;
}

/** 서열표에서 읽은 채보 정보(기준 난이도·속성). 못 찾으면 둘 다 null이다. */
export interface ChartInfo {
  tier: number | null;
  pattern: string | null;
}

/** 곡별 줄 하나. 결산 기록에도 이 모양 그대로 저장한다(곡명은 이 기록에만 있다). */
export interface PlayRow {
  chartId: number;
  songId: number;
  title: string;
  part: InstrumentPart;
  difficulty: DifficultyType;
  level: number;
  /** 서열표 기준 난이도. 미정이면 null */
  tier: number | null;
  /** 서버가 쓰는 속성 글자(`단일` 등). 표시할 때 현재 언어로 바꾼다 */
  pattern: string | null;
  /** 레이팅 대상인가(기준 난이도와 속성이 모두 있음). 아니면 레이팅 칸을 `제외`로 쓴다 */
  rated: boolean;
  /** 시작 전 최고 기록. 없으면 null(첫 기록) */
  startRate: number | null;
  startFullCombo: boolean;
  endRate: number;
  endFullCombo: boolean;
  /** 달성률 변화(종료 − 시작, 소수 둘째 자리). 첫 기록이면 null */
  rateDelta: number | null;
  status: "first" | "improved" | "unchanged";
  /** 레이팅 증감(종료 시점 점수 − 시작 상위 목록 점수). 레이팅 대상이 아니면 null */
  ratingDelta: number | null;
  /** 시작 때 상위 목록에 없다가 끝날 때 들어와 있는가 */
  entered: boolean;
}

/** 끝난 플레이 한 건. 결산 시트가 그리고, 기록 목록에 저장되는 모양이다. */
export interface PlaySettlement {
  version: 1;
  startedAt: number;
  endedAt: number;
  startTotal: number;
  endTotal: number;
  /** 합계 변화(종료 − 시작, 소수 둘째 자리) */
  delta: number;
  startTier: PlayerTierResponse;
  endTier: PlayerTierResponse;
  /** 갱신한 곡 수(첫 기록 + 최고 기록 경신). "변화 없음" 줄은 세지 않는다 */
  improvedCount: number;
  /** 상위 목록에 새로 들어온 곡 수 */
  enteredCount: number;
  rows: PlayRow[];
}

/** 소수 둘째 자리로 맞춘다. 서버 값끼리의 뺄셈에서 생기는 0.1 + 0.2 같은 오차를 없앤다. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** 달성률은 소수 둘째 자리까지라 100배 한 정수로 비교한다(소수 오차 방지). */
function hundredths(rate: number): number {
  return Math.round(rate * 100);
}

/** 상위 목록(단일 + 그 외)의 채보별 점수 표. */
export function scoreMap(skill: Pick<SkillResponse, "single" | "other">): Record<string, number> {
  const out: Record<string, number> = {};
  for (const entry of [...skill.single, ...skill.other]) {
    out[String(entry.songDifficultyId)] = entry.score;
  }
  return out;
}

/** 시작 스냅샷을 만든다. 서버가 준 값을 담기만 한다. */
export function buildStartSnapshot(input: {
  userId: number;
  startedAt: number;
  skill: SkillResponse;
  charts: Record<string, ChartBest>;
  cursor: PlayStartSnapshot["cursor"];
}): PlayStartSnapshot {
  return {
    version: 1,
    userId: input.userId,
    startedAt: input.startedAt,
    totalScore: input.skill.totalScore,
    tier: input.skill.tier,
    charts: input.charts,
    scores: scoreMap(input.skill),
    cursor: input.cursor,
  };
}

/** 이 기록이 시작 이후에 입력·수정된 것인가. 시작 때의 가장 최근 기록 자신은 제외한다(같은 시각이면 번호로 구분). */
export function isAfterCursor(record: Pick<TouchedRecord, "id" | "updatedAt">, cursor: PlayStartSnapshot["cursor"]): boolean {
  if (cursor === null) {
    return true;
  }
  if (record.updatedAt !== cursor.updatedAt) {
    return record.updatedAt > cursor.updatedAt;
  }
  return record.id !== cursor.recordId;
}

interface TouchedBest {
  /** 곡명·난이도 표시에 쓰는 대표 기록(가장 최근에 입력한 것) */
  record: TouchedRecord;
  best: ChartBest;
}

/** 시작 이후 건드린 채보별로, 시작 전 최고 기록과 새 기록 중 높은 값(최고 기록)을 구한다. */
function touchedBests(snapshot: PlayStartSnapshot, touched: readonly TouchedRecord[]): Map<number, TouchedBest> {
  const map = new Map<number, TouchedBest>();
  for (const record of touched) {
    if (!isAfterCursor(record, snapshot.cursor)) {
      continue;
    }
    const id = record.songDifficultyId;
    const before = snapshot.charts[String(id)] ?? null;
    const known = map.get(id);
    const base: ChartBest = known ? known.best : before ? { ...before } : { rate: record.achievementRate, fullCombo: false };
    const best: ChartBest = {
      rate: Math.max(base.rate, record.achievementRate),
      fullCombo: base.fullCombo || record.fullCombo,
    };
    // 대표 기록은 입력이 가장 늦은 것(서버가 최근 입력 순으로 주므로 처음 본 것이 가장 최근이다)
    map.set(id, { record: known ? known.record : record, best });
  }
  return map;
}

/** 이 채보의 최고 기록이 시작 전보다 나아졌는가: 첫 기록, 달성률 상승, 같은 달성률에서 풀콤보 달성. */
function judge(before: ChartBest | null, after: ChartBest): PlayRow["status"] {
  if (before === null) {
    return "first";
  }
  if (hundredths(after.rate) > hundredths(before.rate)) {
    return "improved";
  }
  if (after.fullCombo && !before.fullCombo) {
    return "improved";
  }
  return "unchanged";
}

/** 홈 상단 바의 "갱신 곡 수". 결산 시트의 곡 수와 같은 규칙이다. */
export function countImproved(snapshot: PlayStartSnapshot, touched: readonly TouchedRecord[]): number {
  let count = 0;
  for (const [id, { best }] of touchedBests(snapshot, touched)) {
    if (judge(snapshot.charts[String(id)] ?? null, best) !== "unchanged") {
      count += 1;
    }
  }
  return count;
}

/** 상단 바의 `▲ +N.NN`: 현재 합계 − 시작 합계(서버 값의 차이). */
export function totalDelta(snapshot: Pick<PlayStartSnapshot, "totalScore">, currentTotal: number): number {
  return round2(currentTotal - snapshot.totalScore);
}

/** 기준 난이도와 속성이 모두 있으면 레이팅 대상이다(서버 규칙: 속성이 `레이팅 제외`이거나 없으면 어느 그룹에도 안 들어간다). */
export function isRatable(info: ChartInfo): boolean {
  return info.tier !== null && info.pattern !== null && info.pattern !== "레이팅 제외";
}

function entryMap(skill: Pick<SkillResponse, "single" | "other">): Map<number, SkillEntryResponse> {
  const map = new Map<number, SkillEntryResponse>();
  for (const entry of [...skill.single, ...skill.other]) {
    map.set(entry.songDifficultyId, entry);
  }
  return map;
}

/** 결산 시트 줄 정렬: 갱신된 줄(레이팅 증감 큰 순 → 달성률 변화 큰 순) 다음에 "변화 없음". */
function compareRows(a: PlayRow, b: PlayRow): number {
  const unchanged = Number(a.status === "unchanged") - Number(b.status === "unchanged");
  if (unchanged !== 0) {
    return unchanged;
  }
  const byRating = (b.ratingDelta ?? -Infinity) - (a.ratingDelta ?? -Infinity);
  if (byRating !== 0) {
    return byRating;
  }
  return (b.rateDelta ?? Infinity) - (a.rateDelta ?? Infinity) || a.chartId - b.chartId;
}

/**
 * 결산 한 건을 만든다.
 *  - endSkill: 종료 시점의 /skills/me. 합계·티어·곡 점수는 이 값을 그대로 쓴다.
 *  - touched: 시작 이후 입력·수정된 기록들(서버 응답).
 *  - lookup: 상위 목록에 없는 채보의 기준 난이도·속성(서열표에서 따로 읽은 값, 못 읽으면 없음).
 * 곡 점수의 증감은 "시작 때 목록의 그 채보 점수"와 "종료 때 목록의 그 채보 점수"의 차이다.
 * 목록에 없던 점수는 0으로 본다(합계에 더해지지 않았으므로). 그래서 새로 들어온 곡의 증감은 그 곡의 점수 전체다.
 */
export function buildSettlement(input: {
  snapshot: PlayStartSnapshot;
  endedAt: number;
  endSkill: SkillResponse;
  touched: readonly TouchedRecord[];
  lookup: Readonly<Record<string, ChartInfo>>;
}): PlaySettlement {
  const { snapshot, endSkill } = input;
  const endEntries = entryMap(endSkill);
  const rows: PlayRow[] = [];

  for (const [chartId, { record, best }] of touchedBests(snapshot, input.touched)) {
    const key = String(chartId);
    const before = snapshot.charts[key] ?? null;
    const startScore = snapshot.scores[key];
    const endEntry = endEntries.get(chartId);

    // 기준 난이도·속성: 목록에 있으면 목록 값, 아니면 서열표에서 따로 읽은 값
    const info: ChartInfo = endEntry
      ? { tier: endEntry.tier, pattern: endEntry.pattern }
      : (input.lookup[key] ?? { tier: null, pattern: null });
    const rated = endEntry !== undefined || startScore !== undefined || isRatable(info);

    const status = judge(before, best);
    rows.push({
      chartId,
      songId: record.songId,
      title: record.title,
      part: record.part,
      difficulty: record.difficulty,
      level: record.level,
      tier: info.tier,
      pattern: info.pattern,
      rated,
      startRate: before ? before.rate : null,
      startFullCombo: before ? before.fullCombo : false,
      endRate: best.rate,
      endFullCombo: best.fullCombo,
      rateDelta: before ? round2((hundredths(best.rate) - hundredths(before.rate)) / 100) : null,
      status,
      ratingDelta: rated ? round2((endEntry ? endEntry.score : 0) - (startScore ?? 0)) : null,
      entered: endEntry !== undefined && startScore === undefined,
    });
  }

  rows.sort(compareRows);
  return {
    version: 1,
    startedAt: snapshot.startedAt,
    endedAt: input.endedAt,
    startTotal: snapshot.totalScore,
    endTotal: endSkill.totalScore,
    delta: round2(endSkill.totalScore - snapshot.totalScore),
    startTier: snapshot.tier,
    endTier: endSkill.tier,
    improvedCount: rows.filter((row) => row.status !== "unchanged").length,
    enteredCount: rows.filter((row) => row.entered).length,
    rows,
  };
}

/** 갱신된 기록이 하나라도 있어야 결산이 남는다. 없으면 시트에 "갱신된 기록이 없습니다."만 보이고 기록 목록에는 저장하지 않는다. */
export function hasUpdates(settlement: Pick<PlaySettlement, "improvedCount">): boolean {
  return settlement.improvedCount > 0;
}

/** 티어가 올랐는가(시작 티어의 최소 점수보다 종료 티어의 최소 점수가 크다). */
export function tierWentUp(settlement: Pick<PlaySettlement, "startTier" | "endTier">): boolean {
  return settlement.endTier.key !== settlement.startTier.key && settlement.endTier.minScore > settlement.startTier.minScore;
}

/** 총점 표기: 천 단위 쉼표 + 소수 둘째 자리(9864.14 → `9,864.14`). 시안의 `시작 → 종료 총점`이 쓴다. */
export function formatTotalScore(score: number): string {
  return score.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** 증감 표기: `+12.40` / `−1.25` / `0.00`. 부호는 글자로 쓴다(색만으로 전달하지 않는다). */
export function formatSigned(value: number): string {
  const text = Math.abs(value).toFixed(2);
  if (value > 0) return `+${text}`;
  if (value < 0) return `${MINUS}${text}`;
  return text;
}

/** 경과 시간(밀리초)을 `0:52:10`(시:분:초)으로. 음수는 0으로 본다. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** 결산 화면의 `52분`: 분 단위로 반올림, 1분보다 짧아도 1분으로 쓴다. */
export function elapsedMinutes(startedAt: number, endedAt: number): number {
  return Math.max(1, Math.round((endedAt - startedAt) / 60_000));
}

// ---- 기록 목록 묶음 ------------------------------------------------------------------------

/** 기록 목록에 남기는 최대 건수. 넘으면 오래된 것부터 지운다. */
export const PLAY_LOG_MAX = 30;

export interface PlayMonthGroup {
  /** `2026-12` */
  monthKey: string;
  year: number;
  month: number;
  /** 이 달 결산 횟수와 합계 변화의 누적 */
  count: number;
  totalDelta: number;
  /** 새것이 먼저 */
  items: PlaySettlement[];
}

/** 결산의 플레이 하루(오전 5시 기준). 시작 시각으로 정한다. */
export function settlementDayKey(settlement: Pick<PlaySettlement, "startedAt">): string {
  return playDayKey(new Date(settlement.startedAt));
}

/** 월별로 묶는다. 월과 월 안의 줄 모두 최근 것이 위다. */
export function groupByMonth(items: readonly PlaySettlement[]): PlayMonthGroup[] {
  const sorted = [...items].sort((a, b) => b.startedAt - a.startedAt);
  const groups: PlayMonthGroup[] = [];
  for (const item of sorted) {
    const day = settlementDayKey(item);
    const monthKey = day.slice(0, 7);
    let group = groups.find((g) => g.monthKey === monthKey);
    if (!group) {
      group = { monthKey, year: Number(day.slice(0, 4)), month: Number(day.slice(5, 7)), count: 0, totalDelta: 0, items: [] };
      groups.push(group);
    }
    group.count += 1;
    group.totalDelta = round2(group.totalDelta + item.delta);
    group.items.push(item);
  }
  return groups;
}

/** 요일 번호(0=일 … 6=토). `YYYY-MM-DD` 날짜 글자의 달력 요일이라 시간대와 상관없다. */
export function weekdayOf(dayKey: string): number {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
