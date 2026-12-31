import type { MessageKey, Translator } from "@/i18n/translator";
import { apiFetch } from "@/lib/api";
import { TEST_FEATURES, type TestFeature } from "@/lib/test-features";
import type { AdminUserResponse, AuditLogResponse, PageResponse, Role, SettingResponse } from "@/lib/api-types";

/** 관리(ROOT) 쿼리 키. 보는 사람(viewerId)을 넣는 이유는 다른 화면과 같다(계정이 바뀌어도 이전 캐시가 보이지 않게). */
export const adminKeys = {
  all: ["admin"] as const,
  // 작업 종류·검색어도 키에 넣는다: 조건이 바뀌면 이전 조건의 결과가 섞이지 않고 새로 받는다
  auditLogs: (viewerId: number, page: number, size: number, filters: AuditLogFilters = EMPTY_AUDIT_FILTERS) =>
    ["admin", "audit-logs", viewerId, page, size, filters.action, filters.q] as const,
  settings: (viewerId: number) => ["admin", "settings", viewerId] as const,
  users: (viewerId: number, query: string, page: number, size: number) => ["admin", "users", viewerId, query, page, size] as const,
  /** 사용자 목록 전체(검색어·페이지 무관). 역할·차단을 바꾼 뒤 모두 오래된 것으로 표시할 때 쓴다 */
  usersAll: ["admin", "users"] as const,
};

export const AUDIT_LOG_PAGE_SIZE = 30;
/** 감사 로그는 기본이 30개라서 선택지에 30을 넣는다(서버 최대 100). */
export const AUDIT_LOG_SIZE_OPTIONS = [10, 30, 50, 100] as const;

/** 감사 로그 조건. action = 작업 종류(비면 전체), q = 로그 내용·대상 번호·닉네임 검색어(비면 전체). */
export interface AuditLogFilters {
  action: string;
  q: string;
}

export const EMPTY_AUDIT_FILTERS: AuditLogFilters = { action: "", q: "" };

export function fetchAuditLogs(
  page: number,
  size: number,
  filters: AuditLogFilters = EMPTY_AUDIT_FILTERS,
  signal?: AbortSignal,
): Promise<PageResponse<AuditLogResponse>> {
  // 빈 조건은 보내지 않는다(서버는 없는 값과 빈 값을 같게 보지만 주소를 짧게 둔다)
  const query: Record<string, string | number> = { page, size };
  if (filters.action) query.action = filters.action;
  if (filters.q) query.q = filters.q;
  return apiFetch<PageResponse<AuditLogResponse>>("/admin/audit-logs", { query, signal });
}

/** 서버가 남기는 작업 종류(action)의 화면 이름. 목록에 없는 값은 코드 그대로 보여 준다(서버에 새 종류가 생겨도 화면이 깨지지 않는다). */
const ACTION_LABELS: Record<string, MessageKey> = {
  SONG_CREATE: "Admin.actionSongCreate",
  SONG_UPDATE: "Admin.actionSongUpdate",
  SONG_DELETE: "Admin.actionSongDelete",
  DIFFICULTY_CREATE: "Admin.actionDifficultyCreate",
  DIFFICULTY_UPDATE: "Admin.actionDifficultyUpdate",
  DIFFICULTY_DELETE: "Admin.actionDifficultyDelete",
  TABLE_ENTRY_CREATE: "Admin.actionTableEntryCreate",
  TABLE_ENTRY_UPDATE: "Admin.actionTableEntryUpdate",
  NEXT_SEASON_CHANGE_SAVE: "Admin.actionNextSeasonChangeSave",
  NEXT_SEASON_CHANGE_CANCEL: "Admin.actionNextSeasonChangeCancel",
  NEXT_SEASON_APPLY: "Admin.actionNextSeasonApply",
  NEXT_SEASON_REVERT: "Admin.actionNextSeasonRevert",
  USER_ROLE_CHANGE: "Admin.actionUserRoleChange",
  USER_BLOCK: "Admin.actionUserBlock",
  USER_UNBLOCK: "Admin.actionUserUnblock",
  TESTER_GRANT: "Admin.actionTesterGrant",
  TESTER_REVOKE: "Admin.actionTesterRevoke",
  NICKNAME_CHANGE: "Admin.actionNicknameChange",
  RECORD_ADMIN_DELETE: "Admin.actionRecordAdminDelete",
  NOTICE_CREATE: "Admin.actionNoticeCreate",
  NOTICE_UPDATE: "Admin.actionNoticeUpdate",
  NOTICE_DELETE: "Admin.actionNoticeDelete",
  SUGGESTION_REVIEW: "Admin.actionSuggestionReview",
  SETTING_UPDATE: "Admin.actionSettingUpdate",
  SONG_OFFICIAL_IMPORT: "Admin.actionSongOfficialImport",
  SONG_INFO_IMPORT: "Admin.actionSongInfoImport",
};

/** 작업 종류 선택 상자에 보이는 값들(화면 이름이 있는 종류). 목록에 없는 새 종류는 서버가 남겨도 선택지에는 아직 없다. */
export const AUDIT_ACTIONS: readonly string[] = Object.keys(ACTION_LABELS);

export function actionLabel(action: string, t: Translator): string {
  const key = ACTION_LABELS[action];
  return key ? t(key) : action;
}

/**
 * 감사 로그 종류 칩(곡·채보 / 서열표 / 사용자 / 설정). 서버의 작업 종류(action) 하나가 아니라 여러 종류를 묶은 화면 분류다.
 * 서버 API는 action 하나만 거를 수 있어서(기능·API는 바꾸지 않는다), 종류 칩은 받아 온 한 쪽 안에서 화면이 거른다.
 * 공지·건의 처리처럼 어느 칩에도 맞지 않는 작업은 `null`이라 "전체"에서만 보인다.
 */
export type AuditKind = "songs" | "table" | "users" | "settings";
export const AUDIT_KINDS: readonly AuditKind[] = ["songs", "table", "users", "settings"];

const ACTION_KINDS: Record<string, AuditKind> = {
  SONG_CREATE: "songs",
  SONG_UPDATE: "songs",
  SONG_DELETE: "songs",
  DIFFICULTY_CREATE: "songs",
  DIFFICULTY_UPDATE: "songs",
  DIFFICULTY_DELETE: "songs",
  SONG_OFFICIAL_IMPORT: "songs",
  SONG_INFO_IMPORT: "songs",
  SONG_JACKET_IMPORT: "songs",
  SONG_JACKET_DELETE: "songs",
  TABLE_ENTRY_CREATE: "table",
  TABLE_ENTRY_UPDATE: "table",
  DIFFICULTY_TABLE_CREATE: "table",
  NEXT_SEASON_CHANGE_SAVE: "table",
  NEXT_SEASON_CHANGE_CANCEL: "table",
  NEXT_SEASON_APPLY: "table",
  NEXT_SEASON_REVERT: "table",
  USER_ROLE_CHANGE: "users",
  USER_BLOCK: "users",
  USER_UNBLOCK: "users",
  TESTER_GRANT: "users",
  TESTER_REVOKE: "users",
  NICKNAME_CHANGE: "users",
  RECORD_ADMIN_DELETE: "users",
  SETTING_UPDATE: "settings",
};

/** 작업 종류가 속한 칩. 어느 칩에도 맞지 않으면 null. */
export function actionKind(action: string): AuditKind | null {
  return ACTION_KINDS[action] ?? null;
}

/** 연속한 같은 사람의 작업을 한 묶음으로 접는 최소 개수. 1건은 묶지 않고 그대로 보여 준다. */
export const AUDIT_GROUP_MIN = 2;

/** 감사 로그를 보여 줄 한 칸: 단독 항목이거나, 같은 사람의 연속 작업 묶음. */
export type AuditEntry =
  | { type: "single"; log: AuditLogResponse }
  | { type: "group"; key: string; actorId: number; logs: AuditLogResponse[]; kinds: (AuditKind | "other")[] };

/** 날짜(서울 달력)별 칸 모음. */
export interface AuditDay {
  date: string;
  entries: AuditEntry[];
}

const seoulDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" });

/** UTC 시각을 Asia/Seoul 달력의 `2026-10-27`로. 올바르지 않으면 빈 글자. */
export function seoulDateKey(iso: string): string {
  const time = new Date(iso);
  return Number.isNaN(time.getTime()) ? "" : seoulDate.format(time);
}

/**
 * 감사 로그(최근 순)를 날짜별로 나누고, 같은 날 안에서 같은 사람(actorId)의 연속 작업을 묶는다.
 * 작업한 사람이 탈퇴해 actorId가 비어 있으면 누구인지 알 수 없어 묶지 않는다. 항목의 내용은 건드리지 않는다.
 */
export function groupAuditLogs(logs: readonly AuditLogResponse[]): AuditDay[] {
  const days: AuditDay[] = [];
  for (const log of logs) {
    const date = seoulDateKey(log.createdAt);
    let day = days[days.length - 1];
    if (!day || day.date !== date) {
      day = { date, entries: [] };
      days.push(day);
    }
    day.entries.push({ type: "single", log });
  }
  for (const day of days) {
    const merged: AuditEntry[] = [];
    let run: AuditLogResponse[] = [];
    const flush = () => {
      if (run.length >= AUDIT_GROUP_MIN && run[0].actorId !== null) {
        const kinds: (AuditKind | "other")[] = [];
        for (const log of run) {
          const kind = actionKind(log.action) ?? "other";
          if (!kinds.includes(kind)) kinds.push(kind);
        }
        merged.push({ type: "group", key: `${run[0].id}-${run[run.length - 1].id}`, actorId: run[0].actorId, logs: run, kinds });
      } else {
        for (const log of run) merged.push({ type: "single", log });
      }
      run = [];
    };
    for (const entry of day.entries) {
      if (entry.type !== "single") continue;
      if (run.length > 0 && (run[0].actorId === null || entry.log.actorId !== run[0].actorId)) flush();
      run.push(entry.log);
    }
    flush();
    day.entries = merged;
  }
  return days;
}

/**
 * 감사 로그의 detail(JSON)을 한 줄 글자로 줄인다. 값이 길면 자르고, 객체는 JSON으로 보여 준다.
 * 화면에서 해석하지 않고 서버가 남긴 그대로 보여 주는 이유: 작업마다 모양이 다르고, 기록은 있는 그대로 읽는 것이 맞다.
 */
export function detailText(detail: Record<string, unknown> | null, maxLength = 300): string {
  if (!detail || Object.keys(detail).length === 0) {
    return "";
  }
  const text = JSON.stringify(detail);
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

/** 감사 로그 detail에 들어가는 키의 화면 이름. 모르는 키는 키 그대로 보여 준다(새 작업이 생겨도 화면이 깨지지 않게). */
const DETAIL_KEY_LABELS: Record<string, MessageKey> = {
  title: "Admin.detailKey.title",
  name: "Admin.detailKey.name",
  status: "Admin.detailKey.status",
  part: "Admin.detailKey.part",
  type: "Admin.detailKey.type",
  level: "Admin.detailKey.level",
  songId: "Admin.detailKey.songId",
  songDifficultyId: "Admin.detailKey.songDifficultyId",
  difficultyTableId: "Admin.detailKey.difficultyTableId",
  targetUserId: "Admin.detailKey.targetUserId",
  deletedCount: "Admin.detailKey.deletedCount",
  bestRate: "Admin.detailKey.bestRate",
  artistFilled: "Admin.detailKey.artistFilled",
  levelChanged: "Admin.detailKey.levelChanged",
  songIds: "Admin.detailKey.songIds",
  chartIds: "Admin.detailKey.chartIds",
  tier: "Admin.detailKey.tier",
  recommend: "Admin.detailKey.recommend",
  pattern: "Admin.detailKey.pattern",
  ratingEnabled: "Admin.detailKey.ratingEnabled",
};

const MAX_LIST_ITEMS = 5;

function keyLabel(key: string, t: Translator): string {
  const label = DETAIL_KEY_LABELS[key];
  return label ? t(label) : key;
}

function valueText(value: unknown, t: Translator): string {
  if (value === null || value === undefined || value === "") {
    return "–";
  }
  if (typeof value === "boolean") {
    return t(value ? "Admin.detailOn" : "Admin.detailOff");
  }
  if (Array.isArray(value)) {
    const shown = value.slice(0, MAX_LIST_ITEMS).map((v) => valueText(v, t)).join(", ");
    return value.length > MAX_LIST_ITEMS ? t("Admin.detailMore", { items: shown, count: value.length - MAX_LIST_ITEMS }) : shown;
  }
  if (typeof value === "object") {
    return fieldsText(value as Record<string, unknown>, t);
  }
  return String(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fieldsText(fields: Record<string, unknown>, t: Translator): string {
  return Object.entries(fields)
    .map(([key, value]) => `${keyLabel(key, t)}: ${valueText(value, t)}`)
    .join(" · ");
}

/**
 * 감사 로그 detail(JSON)을 사람이 읽는 줄로 바꾼다(2026-10-27). 예: `{"before":"KJY","after":"HJY"}` → `KJY → HJY`,
 * `{"title":"공지"}` → `제목: 공지`, 서열표 수정의 before/after 묶음은 바뀐 칸만 `추천: 중 → 상`처럼 보인다.
 * 원래 값은 바꾸지 않고 보여 주는 방식만 바꾼다. 길면 자른다.
 */
export function detailReadable(detail: Record<string, unknown> | null, t: Translator, maxLength = 300): string {
  if (!detail || Object.keys(detail).length === 0) {
    return "";
  }
  const { before, after, ...rest } = detail;
  const parts: string[] = [];
  const hasBefore = "before" in detail;
  const hasAfter = "after" in detail;
  if (hasBefore && hasAfter && isPlainObject(before) && isPlainObject(after)) {
    // 묶음끼리 비교: 바뀐 칸만 보여 준다(모두 같으면 전체를 그대로)
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
    const changed = keys.filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
    parts.push(
      changed.length === 0
        ? fieldsText(after, t)
        : changed.map((key) => `${keyLabel(key, t)}: ${valueText(before[key], t)} → ${valueText(after[key], t)}`).join(" · "),
    );
  } else if (hasBefore && hasAfter) {
    parts.push(`${valueText(before, t)} → ${valueText(after, t)}`);
  } else if (hasAfter) {
    // 새로 만든 것(이전 값 없음): 만든 값만
    parts.push(isPlainObject(after) ? fieldsText(after, t) : valueText(after, t));
  } else if (hasBefore) {
    parts.push(isPlainObject(before) ? fieldsText(before, t) : valueText(before, t));
  }
  if (Object.keys(rest).length > 0) {
    parts.push(fieldsText(rest, t));
  }
  const text = parts.filter(Boolean).join(" · ");
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

// ---- 운영 설정 --------------------------------------------------------------------------------------

/** 설정은 십여 개뿐이라 한 번에 받는다(서버 최대 100). */
export function fetchSettings(signal?: AbortSignal): Promise<PageResponse<SettingResponse>> {
  return apiFetch<PageResponse<SettingResponse>>("/admin/settings", { query: { page: 0, size: 100 }, signal });
}

export function updateSetting(key: string, value: string): Promise<SettingResponse> {
  // 키에는 점(.)이 들어 있다. 서버 경로 변수로 그대로 받으므로 인코딩만 한다.
  return apiFetch<SettingResponse>(`/admin/settings/${encodeURIComponent(key)}`, { method: "PATCH", body: { value } });
}

/** 값의 종류. number = 소수 가능한 숫자, integer = 0 이상 정수, boolean = true/false, text = 글자. */
export type SettingKind = "number" | "integer" | "boolean" | "choice" | "text";

export interface SettingMeta {
  label: MessageKey | null;
  description: MessageKey | null;
  kind: SettingKind;
  /** kind가 choice일 때 고를 수 있는 값 */
  choices?: readonly string[];
}

/**
 * 화면에 보여 줄 설정 설명. 서버가 값을 최종 검사하므로(레이팅 계산에 쓸 수 있는 값인지) 여기 종류는 입력을 돕고
 * 뻔한 실수를 먼저 막는 용도다. 목록에 없는 키는 글자(text)로 다룬다.
 */
export const SETTING_META: Record<string, SettingMeta> = {
  "rating.pivot": { label: "Admin.settingPivot", description: "Admin.settingPivotDesc", kind: "number" },
  "rating.high_slope": { label: "Admin.settingHighSlope", description: "Admin.settingHighSlopeDesc", kind: "number" },
  "rating.high_offset": { label: "Admin.settingHighOffset", description: "Admin.settingHighOffsetDesc", kind: "number" },
  "rating.low_slope": { label: "Admin.settingLowSlope", description: "Admin.settingLowSlopeDesc", kind: "number" },
  "rating.low_offset": { label: "Admin.settingLowOffset", description: "Admin.settingLowOffsetDesc", kind: "number" },
  "rating.cap_rate": { label: "Admin.settingCapRate", description: "Admin.settingCapRateDesc", kind: "number" },
  "rating.max_rate": { label: "Admin.settingMaxRate", description: "Admin.settingMaxRateDesc", kind: "number" },
  "rating.bonus": { label: "Admin.settingBonus", description: "Admin.settingBonusDesc", kind: "number" },
  "rating.score_multiplier": { label: "Admin.settingScoreMultiplier", description: "Admin.settingScoreMultiplierDesc", kind: "number" },
  "rating.list_single": { label: "Admin.settingListSingle", description: "Admin.settingListSingleDesc", kind: "integer" },
  "rating.list_other": { label: "Admin.settingListOther", description: "Admin.settingListOtherDesc", kind: "integer" },
  "rating.note_option": { label: "Admin.settingNoteOption", description: "Admin.settingNoteOptionDesc", kind: "choice", choices: ["SUPER_RANDOM_PLUS"] },
  "ui.show_song_images": { label: "Admin.settingShowSongImages", description: "Admin.settingShowSongImagesDesc", kind: "boolean" },
  "contact.takedown_email": { label: "Admin.settingTakedownEmail", description: "Admin.settingTakedownEmailDesc", kind: "text" },
  // 사진 입력(D55). 공개 전환은 recognize.min_role을 USER로 바꾸기만 하면 된다(서버 RecognizeAccessPolicy가 이 값만 본다)
  "recognize.enabled": { label: "Admin.settingRecognizeEnabled", description: "Admin.settingRecognizeEnabledDesc", kind: "boolean" },
  "recognize.min_role": { label: "Admin.settingRecognizeMinRole", description: "Admin.settingRecognizeMinRoleDesc", kind: "choice", choices: ["ADMIN", "USER"] },
  "recognize.weekly_limit": { label: "Admin.settingRecognizeWeekly", description: "Admin.settingRecognizeWeeklyDesc", kind: "integer" },
  "recognize.daily_total_limit": { label: "Admin.settingRecognizeDaily", description: "Admin.settingRecognizeDailyDesc", kind: "integer" },
  // 내 리스트(D76)
  "list.max_lists": { label: "Admin.settingListMaxLists", description: "Admin.settingListMaxListsDesc", kind: "integer" },
  "list.max_items": { label: "Admin.settingListMaxItems", description: "Admin.settingListMaxItemsDesc", kind: "integer" },
  // 같은 티어 유저 기록(D53)의 표시 기준 인원
  "peer.min_band_users": { label: "Admin.settingPeerMinBand", description: "Admin.settingPeerMinBandDesc", kind: "integer" },
  "peer.min_chart_users": { label: "Admin.settingPeerMinChart", description: "Admin.settingPeerMinChartDesc", kind: "integer" },
  // 라이벌(D56)
  "rival.max_count": { label: "Admin.settingRivalMaxCount", description: "Admin.settingRivalMaxCountDesc", kind: "integer" },
  "rival.notify_delay_minutes": { label: "Admin.settingRivalDelay", description: "Admin.settingRivalDelayDesc", kind: "integer" },
  "rival.notify_daily_per_rival": { label: "Admin.settingRivalDaily", description: "Admin.settingRivalDailyDesc", kind: "integer" },
  "rival.notify_keep_days": { label: "Admin.settingRivalKeep", description: "Admin.settingRivalKeepDesc", kind: "integer" },
  // 세트리스트 추천(D37). 범위는 내 평균 난이도와의 차이라서 음수도 받는다(number)
  "setlist.recommend_ss_min": { label: "Admin.settingSetlistSsMin", description: "Admin.settingSetlistSsMinDesc", kind: "number" },
  "setlist.recommend_ss_max": { label: "Admin.settingSetlistSsMax", description: "Admin.settingSetlistSsMaxDesc", kind: "number" },
  "setlist.recommend_s_min": { label: "Admin.settingSetlistSMin", description: "Admin.settingSetlistSMinDesc", kind: "number" },
  "setlist.recommend_s_max": { label: "Admin.settingSetlistSMax", description: "Admin.settingSetlistSMaxDesc", kind: "number" },
  "setlist.recommend_min_single": { label: "Admin.settingSetlistMinSingle", description: "Admin.settingSetlistMinSingleDesc", kind: "integer" },
  "setlist.recommend_min_other": { label: "Admin.settingSetlistMinOther", description: "Admin.settingSetlistMinOtherDesc", kind: "integer" },
  "setlist.recommend_starter_tier": { label: "Admin.settingSetlistStarter", description: "Admin.settingSetlistStarterDesc", kind: "number" },
  // 서열표 변경 알림(D61)
  "tier.notify_bundle_over": { label: "Admin.settingTierBundle", description: "Admin.settingTierBundleDesc", kind: "integer" },
  "tier.notify_keep_days": { label: "Admin.settingTierKeep", description: "Admin.settingTierKeepDesc", kind: "integer" },
};

/**
 * 설정 화면의 묶음 칩. 키 이름으로 묶음을 정한다(서버에 묶음 정보는 없다). 알 수 없는(새) 키는 `other`라서 화면에서 사라지지 않는다.
 * - rating: rating.*(목록 곡 수 둘은 제외) / list: rating.list_single·list_other와 list.* / peer: peer.*
 * - setlistRival: setlist.*, rival.* / other: recognize.*, ui.*, contact.*, tier.*와 그 밖의 모든 키
 */
export type SettingGroup = "rating" | "list" | "peer" | "setlistRival" | "other";
export const SETTING_GROUPS: readonly SettingGroup[] = ["rating", "list", "peer", "setlistRival", "other"];

export function settingGroup(key: string): SettingGroup {
  if (key === "rating.list_single" || key === "rating.list_other" || key.startsWith("list.")) return "list";
  if (key.startsWith("rating.")) return "rating";
  if (key.startsWith("peer.")) return "peer";
  if (key.startsWith("setlist.") || key.startsWith("rival.")) return "setlistRival";
  return "other";
}

export function settingMeta(key: string): SettingMeta {
  return SETTING_META[key] ?? { label: null, description: null, kind: "text" };
}

const DECIMAL = /^-?\d+(\.\d+)?$/;
const INTEGER = /^\d+$/;

/** 저장 전 입력 검사. 문제가 없으면 null, 있으면 화면에 보여 줄 문구. */
export function validateSettingValue(key: string, raw: string, t: Translator): string | null {
  const value = raw.trim();
  if (value === "") {
    return t("Admin.valueRequired");
  }
  const meta = settingMeta(key);
  if (meta.kind === "number" && !DECIMAL.test(value)) {
    return t("Admin.valueNumber");
  }
  if (meta.kind === "integer" && !INTEGER.test(value)) {
    return t("Admin.valueInteger");
  }
  if (meta.kind === "boolean" && value !== "true" && value !== "false") {
    return t("Admin.valueBoolean");
  }
  if (meta.kind === "choice" && !(meta.choices ?? []).includes(value)) {
    return t("Admin.valueChoice");
  }
  if (value.length > 500) {
    return t("Admin.valueMax", { max: 500 });
  }
  return null;
}

/** 설정을 바꾸면 레이팅 계산과 그 결과(내 레이팅, 유저 목록 총점)가 달라질 수 있어 함께 새로 받는다. */
export const SETTING_AFFECTED_KEYS = [["admin"], ["skill"], ["players"]] as const;

// ---- 사용자 / 역할 ------------------------------------------------------------------------------------

export const ADMIN_USERS_PAGE_SIZE = 10;

/** 화면에서 고를 수 있는 역할. ROOT로 바꾸는 기능은 없다(ROOT는 환경변수로만 만든다). */
export const ASSIGNABLE_ROLES = ["USER", "ADMIN"] as const;

const ROLE_LABELS: Record<Role, MessageKey> = { ROOT: "Admin.roleRoot", ADMIN: "Admin.roleAdmin", USER: "Admin.roleUser" };

export function roleLabel(role: Role, t: Translator): string {
  return t(ROLE_LABELS[role]);
}

/** query가 비어 있으면 전체, 있으면 닉네임·이메일에 들어 있는 사용자만(서버가 대소문자를 무시하고 찾는다). */
export function fetchAdminUsers(page: number, size: number, query: string, signal?: AbortSignal): Promise<PageResponse<AdminUserResponse>> {
  const q = query.trim();
  return apiFetch<PageResponse<AdminUserResponse>>("/admin/users", { query: q ? { page, size, q } : { page, size }, signal });
}

export function changeUserRole(userId: number, role: Role): Promise<AdminUserResponse> {
  return apiFetch<AdminUserResponse>(`/admin/users/${userId}/role`, { method: "PATCH", body: { role } });
}

/** 계정을 차단(BLOCKED)하거나 차단을 푼다(ACTIVE). ROOT만 부를 수 있고 ROOT 계정은 차단할 수 없다. */
export function changeUserStatus(userId: number, status: "ACTIVE" | "BLOCKED"): Promise<AdminUserResponse> {
  return apiFetch<AdminUserResponse>(`/admin/users/${userId}/status`, { method: "PATCH", body: { status } });
}

/** 테스터로 지정(true)하거나 해제(false)한다(D132). ROOT만 부를 수 있고, 새로 지정하는 것은 활성인 USER만 된다. */
export function changeUserTester(userId: number, tester: boolean): Promise<AdminUserResponse> {
  return apiFetch<AdminUserResponse>(`/admin/users/${userId}/tester`, { method: "PATCH", body: { tester } });
}

// ---- 관리 메뉴 / 역할 조건 ------------------------------------------------------------------------------

const ROLE_RANK: Record<Role, number> = { USER: 0, ADMIN: 1, ROOT: 2 };

/** 역할이 기준 이상인지. 서버의 RoleHierarchy(ROOT > ADMIN > USER)와 같은 순서다. 화면을 보이게 할지 정하는 데만 쓰고, 권한은 서버가 검사한다. */
export function hasRoleAtLeast(role: Role | null | undefined, minRole: Role): boolean {
  return role !== null && role !== undefined && ROLE_RANK[role] >= ROLE_RANK[minRole];
}

/** 헤더의 `관리` 메뉴와 관리 메뉴 화면을 볼 수 있는 역할(ADMIN, ROOT). */
export function canSeeAdminMenu(role: Role | null | undefined): boolean {
  return hasRoleAtLeast(role, "ADMIN");
}

/**
 * 시험 기능 화면을 볼 수 있는가(D132). 서버의 TesterAccessPolicy와 같은 조건이다(테스터 또는 ADMIN 이상).
 * 화면을 보이게 할지 정하는 데만 쓰고, 권한은 서버가 요청마다 다시 검사한다.
 */
export function canUseTestFeatures(user: { role: Role; tester?: boolean } | null | undefined): boolean {
  return user?.tester === true || hasRoleAtLeast(user?.role, "ADMIN");
}

/**
 * `더보기`와 PC 헤더의 `시험 기능` 묶음에 보일 항목. 테스터에게만 있다.
 * ADMIN 이상에게는 빈 목록이다: 같은 항목이 관리 메뉴에 이미 있어 두 번 보이지 않게 한다.
 */
export function visibleTestFeatures(user: { role: Role; tester?: boolean } | null | undefined): readonly TestFeature[] {
  return user?.tester === true && !canSeeAdminMenu(user.role) ? TEST_FEATURES : [];
}

/** 관리 메뉴 줄 아이콘 이름. 그림은 AdminMenuIcon이 그린다. */
export type AdminMenuIconName = "songs" | "table" | "chartStats" | "songImport" | "suggestions" | "users" | "settings" | "auditLogs" | "dashboard" | "songMeta" | "nextSeason";

export interface AdminMenuItem {
  href: string;
  titleKey: MessageKey;
  descriptionKey: MessageKey;
  /** 이 항목을 보여 줄 최소 역할 */
  minRole: Role;
  icon: AdminMenuIconName;
}

/** 관리 메뉴 묶음. 콘텐츠 / 운영 / 시스템 세 묶음이다(D78). */
export interface AdminMenuGroup {
  id: "content" | "ops" | "system";
  titleKey: MessageKey;
  /** true면 묶음 제목 옆에 ROOT 칩을 둔다(이 묶음은 ROOT 전용 항목으로만 이루어져 있다는 표시) */
  rootChip?: boolean;
  items: readonly AdminMenuItem[];
}

/**
 * 관리 메뉴 묶음과 항목(D78). 새 관리 화면이 생기면 알맞은 묶음에 한 줄 추가한다.
 * 항목마다 minRole이 있고 권한별 노출은 예전과 같다(ADMIN: 곡·서열표 관리, 서열표 분석, 다음 시즌 미리보기, 건의 관리 / ROOT: 거기에 공식 곡 목록 갱신, 사용자, 대시보드, 설정, 감사 로그).
 */
export const ADMIN_MENU_GROUPS: readonly AdminMenuGroup[] = [
  {
    id: "content",
    titleKey: "Admin.groupContent",
    items: [
      { href: "/songs", titleKey: "Admin.menuSongs", descriptionKey: "Admin.menuSongsDesc", minRole: "ADMIN", icon: "songs" },
      { href: "/table", titleKey: "Admin.menuTable", descriptionKey: "Admin.menuTableDesc", minRole: "ADMIN", icon: "table" },
      // 서열표 분석(D77): 공개 유저 기록을 곡별 숫자로 보여 주는 읽기 전용 도구. 곡·서열표 관리와 같은 ADMIN 이상
      { href: "/admin/chart-stats", titleKey: "Admin.menuChartStats", descriptionKey: "Admin.menuChartStatsDesc", minRole: "ADMIN", icon: "chartStats" },
      // 시험 기능(D132): 목록은 lib/test-features.ts 한 곳. ADMIN 이상은 테스터가 아니어도 여기로 들어간다
      ...TEST_FEATURES.map((feature) => ({ ...feature, minRole: "ADMIN" as const })),
      // 곡 정보 정리(D91): 아티스트·검색 키워드가 빈 곡만 모아 채우는 화면. 곡·서열표 관리와 같은 ADMIN 이상
      { href: "/admin/song-meta", titleKey: "Admin.menuSongMeta", descriptionKey: "Admin.menuSongMetaDesc", minRole: "ADMIN", icon: "songMeta" },
      { href: "/admin/song-import", titleKey: "Admin.menuSongImport", descriptionKey: "Admin.menuSongImportDesc", minRole: "ROOT", icon: "songImport" },
    ],
  },
  {
    id: "ops",
    titleKey: "Admin.groupOps",
    items: [
      { href: "/admin/suggestions", titleKey: "Admin.menuSuggestions", descriptionKey: "Admin.menuSuggestionsDesc", minRole: "ADMIN", icon: "suggestions" },
      { href: "/admin/users", titleKey: "Admin.menuUsers", descriptionKey: "Admin.menuUsersDesc", minRole: "ROOT", icon: "users" },
    ],
  },
  {
    id: "system",
    titleKey: "Admin.groupSystem",
    rootChip: true,
    items: [
      // 대시보드(D80): 가입자·기록·티어·건의 현황을 숫자로만 보여 주는 읽기 전용 화면. 시스템 묶음의 맨 위, ROOT 전용
      { href: "/admin/dashboard", titleKey: "Admin.menuDashboard", descriptionKey: "Admin.menuDashboardDesc", minRole: "ROOT", icon: "dashboard" },
      { href: "/admin/settings", titleKey: "Admin.menuSettings", descriptionKey: "Admin.menuSettingsDesc", minRole: "ROOT", icon: "settings" },
      { href: "/admin/audit-logs", titleKey: "Admin.menuAuditLogs", descriptionKey: "Admin.menuAuditLogsDesc", minRole: "ROOT", icon: "auditLogs" },
    ],
  },
];

/** 묶음 순서를 펼친 항목 목록(테스트와 다른 화면이 항목을 찾을 때 쓴다). */
export const ADMIN_MENU_ITEMS: readonly AdminMenuItem[] = ADMIN_MENU_GROUPS.flatMap((group) => group.items);

/** 역할에 보이는 항목만 남긴 묶음 목록. 보일 항목이 없는 묶음은 빠진다(ADMIN에게는 시스템 묶음이 통째로 없다). */
export function visibleAdminMenuGroups(role: Role | null | undefined): AdminMenuGroup[] {
  return ADMIN_MENU_GROUPS.map((group) => ({ ...group, items: group.items.filter((item) => hasRoleAtLeast(role, item.minRole)) })).filter(
    (group) => group.items.length > 0,
  );
}
