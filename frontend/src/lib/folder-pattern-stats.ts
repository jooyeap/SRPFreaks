import type { TierGroupResponse } from "@/lib/api-types";
import { regroupEntries } from "@/lib/difficulty-table";

/**
 * 서열표 폴더 화면의 속성별 현황(현황 탭, D113)과 속성 그룹 목록(D114)이 같이 쓰는 나눔.
 * 순서는 고정이다: 단일 → 복합 → 이중 → 삼중, 그 뒤에 `기타`(속성이 없거나 레이팅 제외·복합(단일) 같은 네 속성 밖의 값).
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

export function splitByPattern(group: TierGroupResponse): PatternPart[] {
  const known = new Set<string>(FOLDER_PATTERNS);
  const parts: PatternPart[] = FOLDER_PATTERNS.map((key) => ({
    key,
    group: regroupEntries(
      group,
      group.entries.filter((e) => e.pattern === key),
    ),
  }));
  const others = group.entries.filter((e) => e.pattern === null || !known.has(e.pattern));
  if (others.length > 0) {
    parts.push({ key: "other", group: regroupEntries(group, others) });
  }
  return parts;
}
