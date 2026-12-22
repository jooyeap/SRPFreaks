import { apiFetch } from "@/lib/api";
import type { PlayerTierResponse } from "@/lib/api-types";
import { difficultyLabel, formatPlayedDate, formatRate, partLabel } from "@/lib/format";
import type { AchievementStage, DifficultyType, InstrumentPart } from "@/lib/types";

/**
 * 서열표 분석(D77, ROOT·ADMIN) 응답 모양. 서버 ChartStatsResponse와 같다.
 * 숫자와 순서만 있고 판정(쉬움/어려움, 역전, 적정 같은 라벨)은 어디에도 없다. null은 "표본 부족"이다
 * (플레이어 3명 미만, 폴더 비교 곡 3개 미만). 이메일·역할·Google ID는 오지 않는다.
 */
export interface ChartStatsMeta {
  /** 집계 기준의 공개 유저 수 */
  publicUsers: number;
  minPlayers: number;
  minFolderCharts: number;
  recentDays: number;
  /** 이 응답을 집계한 시각(UTC ISO, D122). 옛 응답·테스트 데이터에는 없을 수 있다 */
  generatedAt?: string;
}

export interface ChartStatsPage<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  meta: ChartStatsMeta;
}

export interface StatsChart {
  songDifficultyId: number;
  songId: number;
  title: string;
  part: InstrumentPart;
  difficulty: DifficultyType;
  level: number;
  /** 서열표 기준 난이도. 없으면 null(미정) */
  tier: number | null;
}

export interface DeviationRow {
  chart: StatsChart;
  players: number;
  records: number;
  avgRate: number | null;
  folderAvgRate: number | null;
  deviation: number | null;
  folderSampleCharts: number;
  /**
   * D121에서 서버가 내려 주는 값. 이 화면은 아직 쓰지 않아서(표시는 다음 PR) 모두 optional이다(옛 응답·테스트 데이터도 그대로 받는다).
   * compareCharts = 비교에 쓸 수 있었던 채보 수, basis = 폴더 평균 비교 기준, songSe·folderSe·deviationSe = ±SE(표본이 모자라면 null).
   */
  compareCharts?: number;
  basis?: DeviationBasis;
  songSe?: number | null;
  folderSe?: number | null;
  deviationSe?: number | null;
}

/** 편차 폴더 평균의 비교 기준(D121): 같은 폴더의 다른 채보 전체 / 같은 속성 / 같은 파트. */
export type DeviationBasis = "all" | "pattern" | "part";

export interface PopularityRow {
  chart: StatsChart;
  records: number;
  players: number;
  recentRecords: number;
}

/** 폴더 분포(D88): 한 유저의 한 폴더(0.1 단위). 평균 달성률 = sumRate / charts. */
export interface DistCell {
  userId: number;
  charts: number;
  sumRate: number;
  /** 그 폴더의 채보 기록을 이 유저가 가장 최근에 저장·수정한 시각(UTC ISO). 모르면 null */
  lastRecordedAt: string | null;
}

export interface DistFolder {
  tier: number;
  cells: DistCell[];
}

/** 점 색·말풍선용 유저. tier는 서버가 레이팅 총점으로 구한 티어(없으면 null). 이메일·역할·Google ID는 오지 않는다. */
export interface DistUser {
  userId: number;
  nickname: string;
  tier: PlayerTierResponse | null;
  totalScore: number;
}

export interface FolderDistributionPage {
  content: DistFolder[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  users: DistUser[];
  meta: ChartStatsMeta;
}

/**
 * 폴더 분포 상세(D97): 한 유저의 한 폴더(0.5 묶음이면 tierFrom~tierTo) 평균에 어떤 곡이 들어갔는지.
 * countedCharts·sumRate·avgRate는 점 도표·표와 같은 조건으로 센 값이라 sumRate ÷ countedCharts = avgRate다.
 * 서버 ChartStatsResponse.FolderUserRecords와 같다. 이메일·역할·Google ID는 오지 않는다.
 */
export interface FolderRecord {
  chart: StatsChart;
  bestRate: number;
  fullCombo: boolean;
  stage: AchievementStage;
  /** 그 채보 기록을 마지막으로 저장·수정한 시각(UTC ISO). 모르면 null */
  savedAt: string | null;
  /** false = 같은 폴더에 기록은 있지만 레이팅에 계산되지 않아 평균에서 빠진 곡 */
  counted: boolean;
}

export interface FolderUserRecords {
  userId: number;
  nickname: string;
  tierFrom: number;
  tierTo: number;
  countedCharts: number;
  sumRate: number;
  /** 평균에 든 곡이 없으면 null */
  avgRate: number | null;
  excludedCharts: number;
  content: FolderRecord[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface UndecidedRow {
  chart: StatsChart;
  records: number;
  players: number;
}

export interface ChartStatsSummary {
  chart: StatsChart;
  players: number;
  records: number;
  avgRate: number | null;
  medianRate: number | null;
  folderAvgRate: number | null;
  deviation: number | null;
  folderSampleCharts: number;
  meta: ChartStatsMeta;
}

/** 히스토그램 구간 키(서버 RateBin과 같다): 80 미만 / S 80~87.49 / S+ 87.50~94.99 / SS 95~99.99 / MAX 100.00. */
export type RateBinKey = "lt80" | "s" | "sp" | "ss" | "max";

/** 구간 개수. 개수뿐이고 개별 유저 값은 오지 않는다. */
export type RateBins = Record<RateBinKey, number>;

/** 미정 곡 상세: 같은 레벨 값을 가진 서열표 확정 채보의 개수·최소·중앙·최대(기준 난이도). 사실 정보뿐이다. */
export interface LevelPeers {
  count: number;
  min: number;
  median: number;
  max: number;
}

/**
 * 곡 상세 응답(D123, 서버 ChartStatsResponse.ChartDetail). 개별 유저 값은 없다.
 * null = 표본 부족(평균·중앙값·SE·구간 개수는 3명 미만, 사분위는 5명 미만, 폴더 평균·편차는 비교 채보 3개 미만이거나 미정).
 */
export interface ChartStatsDetail {
  chart: StatsChart;
  pattern: string | null;
  players: number;
  records: number;
  avgRate: number | null;
  medianRate: number | null;
  q1Rate: number | null;
  q3Rate: number | null;
  folderAvgRate: number | null;
  deviation: number | null;
  folderSampleCharts: number;
  compareCharts: number;
  basis: DeviationBasis;
  songSe: number | null;
  folderSe: number | null;
  deviationSe: number | null;
  bins: RateBins | null;
  levelPeers: LevelPeers | null;
  lowSample: boolean;
  meta: ChartStatsMeta;
}

/** 플레이어 구간(D124, 서버 PlayerBand): 레이팅 점수 합계로 나눈 저·중·고. 경계는 `chart-stats-bands.ts`가 티어 표에서 읽는다. */
export type BandKey = "low" | "mid" | "high";
export const BAND_KEYS: readonly BandKey[] = ["low", "mid", "high"];

/** 구간 한 줄(서버 BandSummary). 구간 인원이 3명 미만이면 평균·중앙값·최저·최고가 null(표본 부족)이다. */
export interface BandSummary {
  band: BandKey;
  players: number;
  avgRate: number | null;
  medianRate: number | null;
  minRate: number | null;
  maxRate: number | null;
}

/** 산점도의 점 하나(서버 ScatterPoint). 익명 좌표뿐이다: 가로 = 레이팅 점수 합계, 세로 = 이 곡의 최고 달성률. */
export interface ScatterPoint {
  score: number;
  rate: number;
}

/** 곡 상세의 플레이어 구간별 요약(D124, 서버 ChartBands). points는 플레이어 18명 이상일 때만 있고 아니면 null이다. */
export interface ChartBands {
  players: number;
  /** 산점도를 내는 최소 플레이어 수(서버 상수, 18). 화면 문구가 이 값을 읽는다. */
  scatterMinPlayers: number;
  bands: BandSummary[];
  points: ScatterPoint[] | null;
}

export interface StatsPlayerRow {
  userId: number;
  nickname: string;
  tier: PlayerTierResponse | null;
  totalScore: number;
  bestRate: number;
  playCount: number;
  lastPlayedAt: string | null;
}

export type DeviationSort = "deviation" | "avg" | "players";
export type PopularityRange = "all" | "7d";
export type PlayerSort = "rate" | "score" | "plays";
/** 폴더 기록 상세의 묶음 단위(폴더 분포의 단위 칩과 같다). 0.1 = 폴더 하나, 0.5 = 0.5 단위 묶음 */
export type FolderRecordUnit = "0.1" | "0.5";
/** `list` = 곡 목록(D122, 기본 탭). 나머지 네 탭은 곡 목록이 이들의 기능을 흡수한 뒤 정리한다. */
export type ChartStatsTab = "list" | "deviation" | "popularity" | "distribution" | "undecided";

export const CHART_STATS_TABS: readonly ChartStatsTab[] = ["list", "deviation", "popularity", "distribution", "undecided"];
export const DEVIATION_SORTS: readonly DeviationSort[] = ["deviation", "avg", "players"];
export const POPULARITY_RANGES: readonly PopularityRange[] = ["all", "7d"];
export const PLAYER_SORTS: readonly PlayerSort[] = ["rate", "score", "plays"];
export const CHART_STATS_PAGE_SIZE = 20;
/** 폴더 분포는 그래프가 한 번에 모두 받는다(서버 최대 100폴더). */
export const FOLDER_PAGE_SIZE = 100;
/** 폴더 기록 상세 한 쪽의 곡 수(서버 최대 100). 평균·합계는 모든 곡으로 내므로 쪽을 넘겨도 같다. */
export const FOLDER_RECORDS_PAGE_SIZE = 50;

/** 조회 키. 보는 사람(viewerId)을 넣는 이유는 다른 관리 화면과 같다(계정이 바뀌어도 이전 계정의 캐시가 보이지 않게). */
export const chartStatsKeys = {
  all: ["admin", "chart-stats"] as const,
  deviation: (viewerId: number, sort: DeviationSort, page: number) => ["admin", "chart-stats", "deviation", viewerId, sort, page] as const,
  popularity: (viewerId: number, range: PopularityRange, page: number) => ["admin", "chart-stats", "popularity", viewerId, range, page] as const,
  folderDistribution: (viewerId: number) => ["admin", "chart-stats", "folder-distribution", viewerId] as const,
  folderUserRecords: (viewerId: number, folder: number, unit: FolderRecordUnit, userId: number, page: number) =>
    ["admin", "chart-stats", "folder-user-records", viewerId, folder, unit, userId, page] as const,
  undecided: (viewerId: number, page: number) => ["admin", "chart-stats", "undecided", viewerId, page] as const,
  summary: (viewerId: number, chartId: number) => ["admin", "chart-stats", "summary", viewerId, chartId] as const,
  players: (viewerId: number, chartId: number, sort: PlayerSort, page: number, bin: RateBinKey | null = null, band: BandKey | null = null) =>
    ["admin", "chart-stats", "players", viewerId, chartId, sort, page, bin, band] as const,
  /** 곡 상세의 플레이어 구간별 요약(D124). 구간을 골라도 요약은 곡 전체 기준 한 번뿐이라 band가 키에 없다. */
  bands: (viewerId: number, chartId: number) => ["admin", "chart-stats", "bands", viewerId, chartId] as const,
  detail: (viewerId: number, chartId: number, basis: DeviationBasis) => ["admin", "chart-stats", "detail", viewerId, chartId, basis] as const,
  /** 곡 상세의 `변경 이력 · 마지막 MM-DD`용(D45 데이터). 곡 상세 화면의 무한 목록(songs/{id}/tier-history)과 모양이 달라 키를 따로 쓴다. */
  tierHistory: (viewerId: number, songId: number) => ["admin", "chart-stats", "tier-history", viewerId, songId] as const,
};

const BASE = "/admin/chart-stats";

export function fetchDeviation(sort: DeviationSort, page: number, signal?: AbortSignal): Promise<ChartStatsPage<DeviationRow>> {
  return apiFetch<ChartStatsPage<DeviationRow>>(`${BASE}/deviation`, { query: { sort, page, size: CHART_STATS_PAGE_SIZE }, signal });
}

export function fetchPopularity(range: PopularityRange, page: number, signal?: AbortSignal): Promise<ChartStatsPage<PopularityRow>> {
  return apiFetch<ChartStatsPage<PopularityRow>>(`${BASE}/popularity`, { query: { range, page, size: CHART_STATS_PAGE_SIZE }, signal });
}

export function fetchFolderDistribution(signal?: AbortSignal): Promise<FolderDistributionPage> {
  return apiFetch<FolderDistributionPage>(`${BASE}/folder-distribution`, { query: { page: 0, size: FOLDER_PAGE_SIZE }, signal });
}

/** 폴더 기록 상세. folder는 묶음의 시작 기준 난이도(6.4, 0.5 묶음이면 6.0). 소수 첫째 자리로 맞춰 보낸다. */
export function fetchFolderUserRecords(
  folder: number,
  unit: FolderRecordUnit,
  userId: number,
  page: number,
  signal?: AbortSignal,
): Promise<FolderUserRecords> {
  return apiFetch<FolderUserRecords>(`${BASE}/folders/${folder.toFixed(1)}/users/${userId}/records`, {
    query: { unit, page, size: FOLDER_RECORDS_PAGE_SIZE },
    signal,
  });
}

export function fetchUndecided(page: number, signal?: AbortSignal): Promise<ChartStatsPage<UndecidedRow>> {
  return apiFetch<ChartStatsPage<UndecidedRow>>(`${BASE}/undecided`, { query: { page, size: CHART_STATS_PAGE_SIZE }, signal });
}

export function fetchChartSummary(chartId: number, signal?: AbortSignal): Promise<ChartStatsSummary> {
  return apiFetch<ChartStatsSummary>(`${BASE}/charts/${chartId}/summary`, { signal });
}

/** bin(D123) = 히스토그램 구간(lt80|s|sp|ss|max), band(D124) = 플레이어 구간(low|mid|high). 비우면 전체이고 둘을 같이 주면 교집합이다. */
export function fetchChartPlayers(
  chartId: number,
  sort: PlayerSort,
  page: number,
  signal?: AbortSignal,
  bin: RateBinKey | null = null,
  band: BandKey | null = null,
): Promise<ChartStatsPage<StatsPlayerRow>> {
  return apiFetch<ChartStatsPage<StatsPlayerRow>>(`${BASE}/charts/${chartId}/players`, {
    query: { sort, page, size: CHART_STATS_PAGE_SIZE, bin: bin ?? undefined, band: band ?? undefined },
    signal,
  });
}

/** 곡 상세(D123). basis는 폴더 평균의 비교 기준이고 all이면 보내지 않는다(서버 기본값). */
export function fetchChartDetail(chartId: number, basis: DeviationBasis, signal?: AbortSignal): Promise<ChartStatsDetail> {
  return apiFetch<ChartStatsDetail>(`${BASE}/charts/${chartId}/detail`, { query: { basis: basis === "all" ? undefined : basis }, signal });
}

/** 곡 상세의 플레이어 구간별 요약(D124). 구간을 골라도 같은 값이다(곡 전체 기준 한 번뿐). */
export function fetchChartBands(chartId: number, signal?: AbortSignal): Promise<ChartBands> {
  return apiFetch<ChartBands>(`${BASE}/charts/${chartId}/bands`, { signal });
}

// ---- 표시 도우미 ------------------------------------------------------------------------------------

const MINUS = "−"; // −

/** 달성률 평균·중앙값: 소수 둘째 자리 + `%`. 100.00은 MAX가 아니라 숫자 그대로 보인다(평균이라 MAX 표기를 쓰지 않는다). null이면 null. */
export function averageText(value: number | null): string | null {
  return value === null ? null : `${value.toFixed(2)}%`;
}

/** 부호가 글자로 같이 있는 편차(%p): `+2.35%p`, `−2.35%p`(진짜 마이너스 기호), 0은 `0.00%p`. 색에 기대지 않고 부호로 전달한다. */
export function signedText(value: number | null): string | null {
  if (value === null) {
    return null;
  }
  const rounded = Math.round(Math.abs(value) * 100) / 100;
  if (rounded === 0) {
    return "0.00%p";
  }
  return `${value > 0 ? "+" : MINUS}${rounded.toFixed(2)}%p`;
}

/** 서열표 기준 난이도(0.1 단위) 글자. 없으면 null(화면이 `미정`을 쓴다). */
export function tierText(tier: number | null): string | null {
  return tier === null ? null : tier.toFixed(1);
}

/** `Guitar | MAS 9.93` 처럼 파트와 난이도가 한 덩어리인 글자(서열표·세트리스트 줄과 같은 표기). */
export function chartKindText(chart: Pick<StatsChart, "part" | "difficulty" | "level">): string {
  return `${partLabel(chart.part)} | ${difficultyLabel(chart.difficulty)} ${chart.level.toFixed(2)}`;
}

/** 채보 상세 화면 주소. basis(D123)가 all이 아니면 주소 쿼리에 실어 비교 기준을 이어 간다. */
export function chartStatsHref(chartId: number, basis: DeviationBasis = "all"): string {
  return basis === "all" ? `/admin/chart-stats/${chartId}` : `/admin/chart-stats/${chartId}?basis=${basis}`;
}

/** 이 채보의 달성률(유저 줄): 100.00은 MAX, 그 외 둘째 자리. 유저 한 명의 값이라 다른 화면과 같은 규칙이다. */
export function bestRateText(rate: number): string {
  const text = formatRate(rate);
  return text === "MAX" ? text : `${text}%`;
}

// ---- 막대(장식) 계산 --------------------------------------------------------------------------------

/** 편차 막대가 한쪽으로 가득 차는 크기(%p). 이보다 크면 끝에 모은다(숫자 글자는 그대로 보인다). */
export const DEVIATION_BAR_RANGE = 10;

/**
 * 가운데(0)에서 좌우로 뻗는 편차 막대의 한쪽 길이(0~100, %). 부호는 방향이 아니라 호출하는 쪽이 정한다.
 * null이면 0. 숫자 글자가 값을 담으므로 막대는 장식(aria-hidden)이다.
 */
export function deviationBarPercent(value: number | null): number {
  if (value === null || !Number.isFinite(value)) {
    return 0;
  }
  return Math.min(Math.abs(value) / DEVIATION_BAR_RANGE, 1) * 100;
}

/** 값 목록 안에서 가장 큰 값 대비 비율(0~100, %). 인기 막대용. 최댓값이 0이면 0. */
export function ratioPercent(value: number, max: number): number {
  if (!(max > 0) || !Number.isFinite(value)) {
    return 0;
  }
  return Math.min(Math.max(value / max, 0), 1) * 100;
}

/**
 * `최근 N일`의 실제 날짜 범위를 `11-15~11-21`로 만든다(Asia/Seoul 날짜, 오늘 포함 N일). 서버가 세는 범위와 같다:
 * 서울 기준 오늘 0시에서 N-1일 전 0시까지 거슬러 올라간 시각부터 지금까지(ChartStatsService). 서버는 이 범위를 내려주지 않으므로
 * 화면이 같은 규칙으로 계산한다. `now`는 테스트에서 날짜를 고정하려고 받는다. 날짜를 읽을 수 없으면 null.
 */
export function recentRangeText(days: number, now: Date = new Date()): string | null {
  const today = formatPlayedDate(now.toISOString());
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!match || !Number.isInteger(days) || days < 1) {
    return null;
  }
  // 서울 날짜의 연-월-일을 UTC 자정으로 두고 일 수만 뺀다(시간대·서머타임 영향 없음)
  const end = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const start = new Date(end - (days - 1) * 24 * 60 * 60 * 1000);
  const md = (ms: number | Date) => new Date(ms).toISOString().slice(5, 10);
  return `${md(start)}~${md(end)}`;
}
