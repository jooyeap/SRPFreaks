import type { TierGroupResponse } from "@/lib/api-types";
import { neighborGroups } from "@/lib/folder-nav";

/** 홈 폴더 히어로가 보여 줄 폴더(내 평균 난이도)와 이웃 폴더 */
export interface HomeFolder {
  group: TierGroupResponse;
  /** 바로 아래 난이도 폴더. 가장 낮으면 null */
  lower: TierGroupResponse | null;
  /** 바로 위 난이도 폴더. 가장 높으면 null */
  higher: TierGroupResponse | null;
}

/**
 * 내 평균 난이도(소수 첫째 자리로 맞춤)에 해당하는 서열표 폴더를 찾는다. 이웃은 서열표 폴더 화면과 같은 계산(neighborGroups)을 쓴다.
 * 평균을 모르거나(신규·기록 부족), 그 난이도의 폴더가 없으면 null이고 그때 홈은 히어로를 그리지 않는다.
 * groups는 기준 난이도가 있는 폴더(decidedGroups)만 넘긴다. 비교는 0.1 단위 정수로 한다(부동소수 오차 방지).
 */
export function findHomeFolder(groups: readonly TierGroupResponse[], average: number | null): HomeFolder | null {
  if (average === null || !Number.isFinite(average)) {
    return null;
  }
  const tenths = Math.round(average * 10);
  const group = groups.find((g) => g.tier !== null && Math.round(g.tier * 10) === tenths);
  if (!group) {
    return null;
  }
  const { lower, higher } = neighborGroups(groups, group.tier);
  return { group, lower, higher };
}
