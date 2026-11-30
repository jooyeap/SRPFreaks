import type { TierGroupResponse } from "@/lib/api-types";
import { regroupEntries } from "@/lib/difficulty-table";
import { sortEntries, type TableSort } from "@/lib/table-sort";

/**
 * 서열표 폴더 화면의 속성별 현황(현황 탭, D113)과 속성 그룹 목록(D114)이 같이 쓰는 나눔.
 * 순서는 고정이다: 단일 → 복합(복합(단일) 포함, D115) → 이중 → 삼중, 그 뒤에 `기타`(속성이 없거나 레이팅 제외 같은 네 속성 밖의 값).
 * 서버·API 변경이 없다: 서버가 준 채보(entries)의 pattern·mine으로 화면에서 나누고, 숫자는 필터와 같은 계산(regroupEntries)을 쓴다.
 * 네 속성은 곡이 0개여도 항상 돌려주고(0곡 줄을 보여 주려고), `기타`는 곡이 있을 때만 돌려준다.
 * 그래서 돌려준 줄들의 total·recorded를 더하면 항상 원래 묶음의 값과 같다.
 */
export const FOLDER_PATTERNS = ["단일", "복합", "이중", "삼중"] as const;
export type FolderPatternKey = (typeof FOLDER_PATTERNS)[number] | "other";

export interface PatternPart {
  key: FolderPatternKey;
  /** 이 속성의 채보만 담은 묶음(개수·단계·평균은 다시 계산됨). 평균은 groupAverage로 읽는다 */
  group: TierGroupResponse;
}

/**
 * 속성 값 -> 폴더 화면의 묶음 키. **묶음을 정하는 규칙은 여기 한 곳뿐이다**(속성 묶음 목록·현황 탭·곡 상세 이전/다음 순서가 모두 이 함수를 지난다).
 * D115: 속성 `복합(단일)`은 지금은 `복합` 묶음에 함께 센다(사용자 지시, 레이팅 계산 조건을 바꿀 때 다시 정한다).
 * 곡 줄에 보이는 속성 글자(`복합(단일)`)는 그대로이고 묶음만 합친다. 레이팅 계산(`PatternType.ratingGroup()`, D62)과는 상관없다.
 * **되돌리려면** 아래 MERGED_INTO_COMPOUND 비교(한 줄)를 지우면 `복합(단일)`이 다시 `기타`로 빠진다.
 */
function folderPatternKey(pattern: string | null): FolderPatternKey {
  if (pattern === "복합(단일)") return "복합"; // D115: MERGED_INTO_COMPOUND
  return (FOLDER_PATTERNS as readonly (string | null)[]).includes(pattern) ? (pattern as FolderPatternKey) : "other";
}

export function splitByPattern(group: TierGroupResponse): PatternPart[] {
  const parts: PatternPart[] = FOLDER_PATTERNS.map((key) => ({
    key,
    group: regroupEntries(
      group,
      group.entries.filter((e) => folderPatternKey(e.pattern) === key),
    ),
  }));
  const others = group.entries.filter((e) => folderPatternKey(e.pattern) === "other");
  if (others.length > 0) {
    parts.push({ key: "other", group: regroupEntries(group, others) });
  }
  return parts;
}

/**
 * 폴더 `목록` 탭에 실제로 보이는 그룹들(D114): 속성 필터가 걸려 있으면(pattern) 그 속성의 그룹만 남긴다(`기타`는 네 속성 밖의 값을 고른 때만).
 * 필터가 없으면 네 속성은 0곡이어도 남기고(흐린 머리글만 보여 주려고) `기타`는 곡이 있을 때만 있다(splitByPattern).
 */
export function visiblePatternParts(group: TierGroupResponse, pattern: readonly string[] = []): PatternPart[] {
  const parts = splitByPattern(group);
  if (pattern.length === 0) return parts;
  // 걸린 필터 값이 어느 묶음에 속하는지도 같은 규칙으로 센다(`복합(단일)` 값은 복합 묶음)
  return parts.filter((p) => pattern.some((v) => folderPatternKey(v) === p.key));
}

/**
 * 폴더 목록에 보이는 채보 순서: 그룹 순서(단일 → 복합 → 이중 → 삼중 → 기타) 안에서 각각 정렬(sortEntries).
 * 정렬은 그룹 안에서만 적용된다. 곡 상세의 이전/다음 곡 이동(lib/detail-nav.ts)이 화면과 같은 순서를 쓰려고 한 곳에서 만든다.
 */
export function orderedEntries(group: TierGroupResponse, sort: TableSort, pattern: readonly string[] = []) {
  return visiblePatternParts(group, pattern).flatMap((p) => sortEntries(p.group.entries, sort));
}
