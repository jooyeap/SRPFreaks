import { apiFetch } from "@/lib/api";
import { formatSeoulDateTime } from "@/lib/format";
import type { GridPattern } from "@/lib/pattern-grid";
import { BAND_KEYS, type BandKey, type ChartStatsMeta, type DeviationBasis, type DistFolder, type StatsChart } from "@/lib/chart-stats";
import { bucketLabel, bucketStart } from "@/lib/folder-distribution";
import { parseId } from "@/lib/songs";

/**
 * 서열표 분석 곡 목록(D122, ROOT·ADMIN) 응답·주소 쿼리·표시 규칙. 서버 ChartStatsResponse.ChartListRow/ChartListPage와 같다.
 * 판정(쉬움/어려움 후보 등)은 어디에도 없다: 숫자·막대·정렬만 있다. 이메일·역할·Google ID는 오지 않는다.
 */

export interface ChartListRow {
  chart: StatsChart;
  /** 서열표 속성 글자(단일/복합/이중/삼중/복합(단일)). 없으면 null */
  pattern: string | null;
  players: number;
  records: number;
  recent7: number;
  /** 플레이어 3명 미만이면 null(표본 부족) */
  avgRate: number | null;
  folderAvgRate: number | null;
  /** 미정·표본 부족·폴더 표본 부족이면 null */
  deviation: number | null;
  compareCharts: number | null;
  songSe: number | null;
  folderSe: number | null;
  deviationSe: number | null;
  /** 플레이어 5명 미만: 값이 쉽게 흔들려 막대·글자를 약하게 보인다 */
  lowSample: boolean;
}

export interface ChartListPage {
  content: ChartListRow[];
  page: number;
  size: number;
  /** 필터 결과 전체 개수(쪽으로 자르기 전) */
  totalElements: number;
  totalPages: number;
  meta: ChartStatsMeta;
  /** 서버가 실제로 쓴 정렬(미정만 고르면 편차 정렬 대신 records) */
  sortApplied: ListSort;
  dir: ListDir;
  basis: DeviationBasis;
  minPlayers: number;
}

export type ListSort = "deviation" | "avg" | "players" | "records" | "recent7";
export type ListDir = "desc" | "asc";
export type ListPart = "guitar" | "bass";
export type ListDifficulty = "BAS" | "ADV" | "EXT" | "MAS";
export type ListTier = "all" | "set" | "undecided";

export const LIST_SORTS: readonly ListSort[] = ["deviation", "avg", "players", "records", "recent7"];
export const LIST_PARTS: readonly ListPart[] = ["guitar", "bass"];
export const LIST_DIFFICULTIES: readonly ListDifficulty[] = ["BAS", "ADV", "EXT", "MAS"];
/** 서버(ChartStatsListService)가 받는 값과 같아야 한다. 그 밖의 값은 400이라 속성별 화면의 열(GRID_PATTERNS)과 따로 둔다(D134) */
export const LIST_PATTERNS: readonly GridPattern[] = ["단일", "복합(단일)", "복합", "이중", "삼중"];
export const LIST_TIERS: readonly ListTier[] = ["all", "set", "undecided"];
export const LIST_BASES: readonly DeviationBasis[] = ["all", "pattern", "part"];
export const LIST_PAGE_SIZE = 50;
export const MAX_QUERY_LENGTH = 100;
/** 서버의 표본 기준(플레이어 3명 이상). 응답 meta가 오기 전에 쓰는 값이다. */
export const DEFAULT_MIN_PLAYERS = 3;

/**
 * 곡 목록 화면의 조건 전체. 주소 쿼리가 이 값의 유일한 저장소다(새로고침·뒤로 가기·링크 공유가 같은 화면을 만든다).
 * minPlayersOff = true이면 플레이어 수 제한이 없다(소표본 포함, 서버에는 minPlayers=0).
 */
export interface ListState {
  q: string;
  part: ListPart | null;
  difficulty: ListDifficulty[];
  pattern: GridPattern[];
  tier: ListTier;
  tierMin: number | null;
  tierMax: number | null;
  minPlayersOff: boolean;
  basis: DeviationBasis;
  sort: ListSort;
  dir: ListDir;
}

export const DEFAULT_LIST_STATE: ListState = {
  q: "",
  part: null,
  difficulty: [],
  pattern: [],
  tier: "all",
  tierMin: null,
  tierMax: null,
  minPlayersOff: false,
  basis: "all",
  sort: "deviation",
  dir: "desc",
};

function pick<T extends string>(allowed: readonly T[], raw: string | null): T | null {
  return allowed.find((value) => value === raw) ?? null;
}

/** 쉼표로 이은 여러 값에서 허용된 값만 남긴다(순서는 허용 목록 순서, 중복 없음). 이상한 값은 버린다. */
function pickMany<T extends string>(allowed: readonly T[], raw: string | null): T[] {
  if (!raw) {
    return [];
  }
  const given = new Set(raw.split(","));
  return allowed.filter((value) => given.has(value));
}

/** 기준 난이도 구간 값: 0.1 단위의 0~99.9만. 아니면 null(무시). */
export function parseTierBound(raw: string | null): number | null {
  if (raw === null || !/^\d{1,2}(\.\d)?$/.test(raw.trim())) {
    return null;
  }
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 && value <= 99.9 ? value : null;
}

/** 주소 쿼리를 화이트리스트로만 읽는다. 이상한 값은 그 항목만 기본값으로 둔다(주소를 사용자가 고칠 수 있다). */
export function parseListState(params: URLSearchParams): ListState {
  const rawQ = params.get("q") ?? "";
  let tierMin = parseTierBound(params.get("tierMin"));
  let tierMax = parseTierBound(params.get("tierMax"));
  if (tierMin !== null && tierMax !== null && tierMin > tierMax) {
    tierMin = null;
    tierMax = null;
  }
  return {
    q: rawQ.slice(0, MAX_QUERY_LENGTH),
    part: pick(LIST_PARTS, params.get("part")),
    difficulty: pickMany(LIST_DIFFICULTIES, params.get("difficulty")),
    pattern: pickMany(LIST_PATTERNS, params.get("pattern")),
    tier: pick(LIST_TIERS, params.get("tier")) ?? "all",
    tierMin,
    tierMax,
    minPlayersOff: params.get("minPlayers") === "0",
    basis: pick(LIST_BASES, params.get("basis")) ?? "all",
    sort: pick(LIST_SORTS, params.get("sort")) ?? "deviation",
    dir: pick(["desc", "asc"] as const, params.get("dir")) ?? "desc",
  };
}

/** 조건을 주소 쿼리로. 기본값은 적지 않는다(주소가 짧고, 기본값이 바뀌어도 옛 링크가 같은 뜻을 유지한다). */
export function listStateToParams(state: ListState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.q.trim() !== "") {
    params.set("q", state.q.trim().slice(0, MAX_QUERY_LENGTH));
  }
  if (state.part) {
    params.set("part", state.part);
  }
  if (state.difficulty.length > 0) {
    params.set("difficulty", state.difficulty.join(","));
  }
  if (state.pattern.length > 0) {
    params.set("pattern", state.pattern.join(","));
  }
  if (state.tier !== "all") {
    params.set("tier", state.tier);
  }
  if (state.tierMin !== null) {
    params.set("tierMin", state.tierMin.toFixed(1));
  }
  if (state.tierMax !== null) {
    params.set("tierMax", state.tierMax.toFixed(1));
  }
  if (state.minPlayersOff) {
    params.set("minPlayers", "0");
  }
  if (state.basis !== "all") {
    params.set("basis", state.basis);
  }
  if (state.sort !== "deviation") {
    params.set("sort", state.sort);
  }
  if (state.dir !== "desc") {
    params.set("dir", state.dir);
  }
  return params;
}

/** 서버로 보낼 쿼리(곡 목록 API). 값이 없는 항목은 보내지 않는다(서버 기본값을 쓴다). */
export function listApiQuery(state: ListState, page: number): Record<string, string | number | undefined> {
  return {
    q: state.q.trim() === "" ? undefined : state.q.trim(),
    part: state.part ?? undefined,
    difficulty: state.difficulty.length > 0 ? state.difficulty.join(",") : undefined,
    pattern: state.pattern.length > 0 ? state.pattern.join(",") : undefined,
    tier: state.tier === "all" ? undefined : state.tier,
    tierMin: state.tierMin === null ? undefined : state.tierMin.toFixed(1),
    tierMax: state.tierMax === null ? undefined : state.tierMax.toFixed(1),
    minPlayers: state.minPlayersOff ? 0 : undefined,
    basis: state.basis === "all" ? undefined : state.basis,
    sort: state.sort,
    dir: state.dir,
    page,
    size: LIST_PAGE_SIZE,
  };
}

/** 같은 조건이면 같은 문자열. 조회 키에 쓴다. */
export function listStateKey(state: ListState): string {
  return listStateToParams(state).toString();
}

export function fetchChartList(state: ListState, page: number, signal?: AbortSignal): Promise<ChartListPage> {
  return apiFetch<ChartListPage>("/admin/chart-stats/charts", { query: listApiQuery(state, page), signal });
}

export const chartListKey = (viewerId: number, state: ListState, page: number) =>
  ["admin", "chart-stats", "list", viewerId, listStateKey(state), page] as const;

// ---- 조건 칩 ----------------------------------------------------------------------------------------

/** 적용된 조건 하나(✕로 해제). kind·value로 어떤 조건인지 알고 label은 화면이 언어에 맞게 만든다. */
export type ListCondition =
  | { kind: "part"; value: ListPart }
  | { kind: "difficulty"; value: ListDifficulty }
  | { kind: "pattern"; value: GridPattern }
  | { kind: "tier"; value: Exclude<ListTier, "all"> }
  | { kind: "range" }
  | { kind: "sample" }
  | { kind: "basis"; value: Exclude<DeviationBasis, "all"> };

/** 적용된 조건을 칩 순서대로(파트 → 난이도 → 속성 → 기준 난이도 → 구간 → 표본 → 비교 기준). 곡명 검색은 입력칸이 보이므로 칩에 넣지 않는다. */
export function listConditions(state: ListState): ListCondition[] {
  const list: ListCondition[] = [];
  if (state.part) {
    list.push({ kind: "part", value: state.part });
  }
  state.difficulty.forEach((value) => list.push({ kind: "difficulty", value }));
  state.pattern.forEach((value) => list.push({ kind: "pattern", value }));
  if (state.tier !== "all") {
    list.push({ kind: "tier", value: state.tier });
  }
  if (state.tierMin !== null || state.tierMax !== null) {
    list.push({ kind: "range" });
  }
  if (state.minPlayersOff) {
    list.push({ kind: "sample" });
  }
  if (state.basis !== "all") {
    list.push({ kind: "basis", value: state.basis });
  }
  return list;
}

/** 조건 하나를 푼 새 상태 */
export function removeCondition(state: ListState, condition: ListCondition): ListState {
  switch (condition.kind) {
    case "part":
      return { ...state, part: null };
    case "difficulty":
      return { ...state, difficulty: state.difficulty.filter((v) => v !== condition.value) };
    case "pattern":
      return { ...state, pattern: state.pattern.filter((v) => v !== condition.value) };
    case "tier":
      return { ...state, tier: "all" };
    case "range":
      return { ...state, tierMin: null, tierMax: null };
    case "sample":
      return { ...state, minPlayersOff: false };
    case "basis":
      return { ...state, basis: "all" };
  }
}

/** 초기화: 조건(필터·검색·비교 기준)을 모두 풀고 정렬·방향은 그대로 둔다. */
export function resetFilters(state: ListState): ListState {
  return { ...DEFAULT_LIST_STATE, sort: state.sort, dir: state.dir };
}

// ---- 표시 ------------------------------------------------------------------------------------------

const MINUS = "−"; // −

/** 곡 목록의 편차 글자: `+4.4` / `−7.0` / `0.0`(소수 첫째 자리, 부호는 글자로). 값이 없으면 `–`. */
export function listDeviationText(value: number | null): string {
  if (value === null) {
    return "–";
  }
  const rounded = Math.round(Math.abs(value) * 10) / 10;
  if (rounded === 0) {
    return "0.0";
  }
  return `${value > 0 ? "+" : MINUS}${rounded.toFixed(1)}`;
}

/** ±SE 글자(소수 첫째 자리). 값이 없으면 null. */
export function listSeText(value: number | null): string | null {
  return value === null ? null : `±${value.toFixed(1)}`;
}

/** 편차 막대의 범위(±10). 이 값을 넘으면 막대 끝에 ›/‹를 붙인다. */
export const LIST_BAR_RANGE = 10;

export interface ListBar {
  /** 'right' = 가운데에서 오른쪽(평균이 폴더 평균보다 높음), 'left' = 왼쪽 */
  side: "right" | "left";
  /** 가운데에서 끝까지의 길이(트랙 전체 폭 대비 %, 0~50) */
  widthPercent: number;
  /** ±10을 넘어 막대가 끝까지 찼는가(끝에 ›/‹ 표시) */
  overflow: boolean;
}

/** 편차 값 → 막대 모양. 값이 없거나 0이면 null(가운데 선만 보인다). */
export function listBar(value: number | null): ListBar | null {
  if (value === null || !Number.isFinite(value) || value === 0) {
    return null;
  }
  const magnitude = Math.abs(value);
  return {
    side: value > 0 ? "right" : "left",
    // 소수 둘째 자리로 맞춘다(부동소수 꼬리 22.000000000000004% 같은 값을 스타일에 쓰지 않으려고)
    widthPercent: Math.round((Math.min(magnitude, LIST_BAR_RANGE) / LIST_BAR_RANGE) * 5000) / 100,
    overflow: magnitude > LIST_BAR_RANGE,
  };
}

/** 신뢰 줄의 집계 시각: Asia/Seoul `MM-DD HH:mm`(예: 12-22 13:40). 시각이 없거나 읽을 수 없으면 null. */
export function trustTimeText(iso: string | undefined): string | null {
  const full = formatSeoulDateTime(iso);
  return /^\d{4}-(\d{2}-\d{2} \d{2}:\d{2})$/.exec(full)?.[1] ?? null;
}

// ---- 기록·최근 7일 값(인기 탭 흡수, D125) ------------------------------------------------------------

/**
 * 줄 맨 아래 줄 끝에 붙이는 값의 종류. 정렬이 `기록`이면 `기록 N건`, `최근 7일`이면 `최근 7일 +N건`이고, 서열표 기준 난이도 필터가 `미정`이면 정렬과 상관없이 기록 건수를 보인다
 * (미정만 고르면 서버가 편차 정렬을 기록순으로 바꾸므로 같은 방식이다). 그 밖에는 붙이지 않는다(시안 ①의 기본 3줄 모양 유지).
 * sort는 서버가 실제로 쓴 정렬(sortApplied)을 넘긴다.
 */
export function listExtraKind(sort: ListSort, tier: ListTier): "records" | "recent7" | null {
  if (sort === "recent7") {
    return "recent7";
  }
  return sort === "records" || tier === "undecided" ? "records" : null;
}

// ---- 주소의 상세 선택(PC 2열, D125) ------------------------------------------------------------------

/** PC에서 오른쪽에 열린 상세. 조건과 같은 주소 쿼리에 `chart`(채보 id)와 `band`(플레이어 구간)로 실린다. 둘 다 화이트리스트·숫자 검사 후에만 읽는다. */
export interface PaneState {
  chart: number | null;
  band: BandKey | null;
}

export function parsePane(params: URLSearchParams): PaneState {
  const band = params.get("band");
  return { chart: parseId(params.get("chart")), band: BAND_KEYS.find((key) => key === band) ?? null };
}

/** 조건 쿼리에 상세 선택을 덧붙인다(조건을 바꿔도 열린 상세가 닫히지 않게). 선택이 없으면 조건 쿼리 그대로다. */
export function withPane(listQuery: string, pane: PaneState): string {
  const params = new URLSearchParams(listQuery);
  if (pane.chart !== null) {
    params.set("chart", String(pane.chart));
    if (pane.band !== null) {
      params.set("band", pane.band);
    }
  }
  return params.toString();
}

// ---- 기준 난이도 구간 선택지(서열표 폴더에서) -----------------------------------------------------------

export interface RangeOption {
  /** 구간 시작(0.5 단위). 선택하면 tierMin = start, tierMax = start + 0.4 */
  start: number;
  label: string;
}

/** 구간 한 칸의 끝: 0.5 묶음의 마지막 폴더(시작 + 0.4). 부동소수 오차를 피하려고 10배 정수로 계산한다. */
export function rangeEnd(start: number): number {
  return (Math.round(start * 10) + 4) / 10;
}

/** 서열표 폴더(폴더 분포 응답)에서 0.5 단위 구간 선택지를 만든다. 폴더가 있는 구간만, 낮은 쪽부터. 숫자를 코드에 적어 두지 않는다. */
export function rangeOptions(folders: readonly Pick<DistFolder, "tier">[]): RangeOption[] {
  const starts = new Set(folders.map((folder) => bucketStart(folder.tier, "0.5")));
  return [...starts].sort((a, b) => a - b).map((start) => ({ start, label: bucketLabel(start, "0.5") }));
}

/** 지금 조건이 선택지 하나와 정확히 같으면 그 시작값(select의 값). 같지 않으면(옛 주소의 임의 구간) null. */
export function matchRange(state: Pick<ListState, "tierMin" | "tierMax">, options: readonly RangeOption[]): number | null {
  if (state.tierMin === null || state.tierMax === null) {
    return null;
  }
  const min = state.tierMin;
  const max = state.tierMax;
  return options.find((option) => option.start === min && rangeEnd(option.start) === max)?.start ?? null;
}
