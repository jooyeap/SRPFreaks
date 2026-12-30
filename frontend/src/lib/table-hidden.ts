import type { TableEntryResponse, TierGroupResponse } from "@/lib/api-types";
import { EMPTY_FILTERS, filterTierGroup, RECOMMEND_OPTIONS, type TableFilters } from "@/lib/difficulty-table";
import { GRID_PATTERNS } from "@/lib/pattern-grid";
import type { TableViewMode } from "@/lib/table-view-state";

/**
 * 서열표 첫 화면에서 필터가 숨긴 채보(D93 개정, 2026-12-24).
 *
 * 왜: 기본 필터가 `추천 하`를 숨겨서 홈 진행도와 타일의 숫자가 달라 보인다.
 * 무엇을 몇 곡 숨겼는지 화면이 가진 값으로 세어 한 줄로 알린다.
 */
export interface HiddenCharts {
  /** 숨긴 채보 수. 항상 1 이상이다(숨긴 것이 없으면 null을 돌려준다). */
  count: number;
  /**
   * 추천 필터만 걸렸을 때, 숨긴 채보에 실제로 있는 추천 값(상·중·하 순서).
   * 속성 필터가 함께 걸렸으면 무엇 때문에 숨었는지 하나로 말할 수 없어 빈 목록이다.
   */
  recommend: string[];
  /** 추천 값이 없는 채보도 숨었는가. 이때는 `추천 하 등`이라고 적어야 사실과 맞다. */
  includesUnrated: boolean;
  /** `모두 보기`가 바꿀 필터: 필터 패널에서 걸린 필터의 `전체`를 누른 것과 같다. */
  clear: Partial<TableFilters>;
}

/**
 * 숨긴 수 = 필터를 모두 푼 화면의 채보 수 − 지금 화면의 채보 수.
 *
 * 속성별 화면은 폴더 화면과 다르게 센다.
 * - 속성 필터를 쓰지 않는다(열이 속성이다).
 * - 열이 없는 채보(`레이팅 제외`·속성 없음)는 필터를 풀어도 나오지 않으므로 숨긴 수에 넣지 않는다.
 */
export function hiddenCharts(groups: readonly TierGroupResponse[], filters: TableFilters, mode: TableViewMode): HiddenCharts | null {
  const byPattern = mode === "pattern";
  const applied: TableFilters = byPattern ? { ...filters, pattern: [] } : filters;
  const base: TableFilters = byPattern ? { ...EMPTY_FILTERS, pattern: [...GRID_PATTERNS] } : EMPTY_FILTERS;

  const hidden: TableEntryResponse[] = groups.flatMap((g) => {
    const shown = new Set(filterTierGroup(g, applied).entries);
    return filterTierGroup(g, base).entries.filter((e) => !shown.has(e));
  });
  if (hidden.length === 0) return null;

  const patternFiltered = applied.pattern.length > 0;
  return {
    count: hidden.length,
    recommend: patternFiltered ? [] : RECOMMEND_OPTIONS.filter((v) => hidden.some((e) => e.recommend === v)),
    includesUnrated: hidden.some((e) => e.recommend === null),
    clear: patternFiltered ? { recommend: [], pattern: [] } : { recommend: [] },
  };
}
