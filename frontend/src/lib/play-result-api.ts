import { apiFetch } from "@/lib/api";
import type { ChartRowResponse, PageResponse, SkillResponse } from "@/lib/api-types";
import {
  buildSettlement,
  buildStartSnapshot,
  isAfterCursor,
  type ChartBest,
  type ChartInfo,
  type PlaySettlement,
  type PlayStartSnapshot,
  type TouchedRecord,
} from "@/lib/play-result";
import type { RecordResponse } from "@/lib/records";
import { fetchMySkill } from "@/lib/rating";

/**
 * 플레이 결산(D129)이 서버에서 읽어 오는 것. 새 API는 없고, 기존 조회(GET /records, /skills/me, /songs/charts)만 쓴다.
 * 모두 토큰의 본인 기준이고, 읽기만 한다(서버에 저장하는 것이 없다).
 */

/** 기록 목록 API의 한 페이지 최대 크기(서버 OptionRecordService.MAX_PAGE_SIZE와 같다) */
const PAGE_SIZE = 50;
/** 시작 때 전체 기록을 읽을 때 동시에 보내는 요청 수. 서버에 한꺼번에 몰리지 않게 작게 둔다 */
const CONCURRENCY = 4;
/** 안전장치: 이 페이지 수를 넘으면 더 읽지 않는다(5,000건) */
const MAX_PAGES = 100;
/** 시작 이후 입력한 기록을 읽는 최대 페이지 수(1,000건) */
const MAX_TOUCHED_PAGES = 20;

function recordsPage(sort: "rate" | "entered", page: number, size: number, signal?: AbortSignal): Promise<PageResponse<RecordResponse>> {
  return apiFetch<PageResponse<RecordResponse>>("/records", { query: { sort, page, size }, signal });
}

/**
 * 시작 때 내 전체 기록에서 채보별 최고 기록과 "시작 순간의 가장 최근 입력"(cursor)을 읽는다.
 * cursor를 가장 먼저 읽는 이유: 이 함수가 도는 동안 저장된 기록이 있어도 시작 이후로 세게 하려는 것이다.
 * 기록은 달성률 높은 순으로 받으므로 채보마다 처음 보이는 것이 최고 달성률이고, 풀콤보는 그 채보의 기록 중 하나라도 있으면 true다.
 */
export async function fetchStartData(signal?: AbortSignal): Promise<{ charts: Record<string, ChartBest>; cursor: PlayStartSnapshot["cursor"] }> {
  const latest = await recordsPage("entered", 0, 1, signal);
  const first = latest.content[0];
  const cursor = first ? { updatedAt: Date.parse(first.updatedAt), recordId: first.id } : null;

  const charts: Record<string, ChartBest> = {};
  const merge = (records: readonly RecordResponse[]) => {
    for (const r of records) {
      const key = String(r.songDifficultyId);
      const known = charts[key];
      charts[key] = known
        ? { rate: Math.max(known.rate, r.achievementRate), fullCombo: known.fullCombo || r.fullCombo }
        : { rate: r.achievementRate, fullCombo: r.fullCombo };
    }
  };

  const head = await recordsPage("rate", 0, PAGE_SIZE, signal);
  merge(head.content);
  const lastPage = Math.min(head.totalPages, MAX_PAGES);
  for (let from = 1; from < lastPage; from += CONCURRENCY) {
    const pages = Array.from({ length: Math.min(CONCURRENCY, lastPage - from) }, (_, i) => from + i);
    const results = await Promise.all(pages.map((page) => recordsPage("rate", page, PAGE_SIZE, signal)));
    results.forEach((result) => merge(result.content));
  }
  return { charts, cursor };
}

/** 시작 스냅샷에 필요한 서버 값을 모두 읽어 스냅샷을 만든다. */
export async function createStartSnapshot(userId: number, signal?: AbortSignal): Promise<PlayStartSnapshot> {
  const startedAt = Date.now();
  const [skill, data] = await Promise.all([fetchMySkill(signal), fetchStartData(signal)]);
  return buildStartSnapshot({ userId, startedAt, skill, charts: data.charts, cursor: data.cursor });
}

function toTouched(r: RecordResponse): TouchedRecord {
  return {
    id: r.id,
    updatedAt: Date.parse(r.updatedAt),
    songDifficultyId: r.songDifficultyId,
    songId: r.songId,
    title: r.title,
    part: r.part,
    difficulty: r.difficulty,
    level: r.level,
    achievementRate: r.achievementRate,
    fullCombo: r.fullCombo,
  };
}

/**
 * 시작 이후 입력·수정된 기록. 서버가 "최근 입력(수정) 순"으로 주므로, 시작 때의 가장 최근 기록을 만나면 거기서 멈춘다.
 * 보통 첫 페이지 하나로 끝난다(저장할 때마다 상단 바가 이 요청 하나만 다시 보낸다).
 */
export async function fetchTouchedRecords(cursor: PlayStartSnapshot["cursor"], signal?: AbortSignal): Promise<TouchedRecord[]> {
  const out: TouchedRecord[] = [];
  for (let page = 0; page < MAX_TOUCHED_PAGES; page += 1) {
    const result = await recordsPage("entered", page, PAGE_SIZE, signal);
    for (const record of result.content.map(toTouched)) {
      if (!isAfterCursor(record, cursor)) {
        return out; // 여기서부터는 시작 전 기록
      }
      out.push(record);
    }
    if (page + 1 >= result.totalPages) {
      break;
    }
  }
  return out;
}

/**
 * 상위 목록에 없는 채보의 기준 난이도·속성을 곡 목록 검색(GET /songs/charts?q=곡명)에서 찾는다.
 * 새 API를 만들지 않으려고 기존 검색을 쓴다. 못 찾거나 실패하면 `미정`으로 보이고 레이팅 칸은 `제외`가 된다.
 */
export async function lookupChartInfo(
  rows: readonly { chartId: number; title: string }[],
  signal?: AbortSignal,
): Promise<Record<string, ChartInfo>> {
  const out: Record<string, ChartInfo> = {};
  await Promise.all(
    rows.map(async ({ chartId, title }) => {
      try {
        const page = await apiFetch<PageResponse<ChartRowResponse>>("/songs/charts", { query: { q: title, page: 0, size: PAGE_SIZE }, signal });
        const found = page.content.find((row) => row.songDifficultyId === chartId);
        if (found) {
          out[String(chartId)] = { tier: found.tier ?? null, pattern: found.patternType ?? null };
        }
      } catch {
        // 이 채보만 정보 없이 둔다(결산 전체를 막지 않는다)
      }
    }),
  );
  return out;
}

/**
 * 결산을 만든다: 종료 시점의 레이팅 + 시작 이후 입력한 기록 + (목록 밖 채보의) 서열표 정보.
 * 서버 값을 읽기만 하고 아무것도 저장하지 않는다. 저장(기기)은 부르는 쪽이 한다.
 * 항상 최신 값이 필요해서 캐시를 쓰지 않고 새로 읽는다.
 */
export async function createSettlement(snapshot: PlayStartSnapshot, signal?: AbortSignal): Promise<PlaySettlement> {
  const [endSkill, touched]: [SkillResponse, TouchedRecord[]] = await Promise.all([fetchMySkill(signal), fetchTouchedRecords(snapshot.cursor, signal)]);
  const inList = new Set([...endSkill.single, ...endSkill.other].map((e) => e.songDifficultyId));
  const seen = new Map<number, string>();
  for (const record of touched) {
    const known = inList.has(record.songDifficultyId) || snapshot.scores[String(record.songDifficultyId)] !== undefined;
    if (!known && !seen.has(record.songDifficultyId)) {
      seen.set(record.songDifficultyId, record.title);
    }
  }
  const lookup = await lookupChartInfo([...seen].map(([chartId, title]) => ({ chartId, title })), signal);
  return buildSettlement({ snapshot, endedAt: Date.now(), endSkill, touched, lookup });
}
