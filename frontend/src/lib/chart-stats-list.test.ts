import { describe, expect, it } from "vitest";
import {
  DEFAULT_LIST_STATE,
  listApiQuery,
  listBar,
  listConditions,
  listDeviationText,
  listSeText,
  listStateToParams,
  parseListState,
  parseTierBound,
  removeCondition,
  resetFilters,
  trustTimeText,
} from "@/lib/chart-stats-list";

const parse = (query: string) => parseListState(new URLSearchParams(query));

describe("곡 목록 주소 쿼리 (D122)", () => {
  it("빈 주소는 기본 조건이다", () => {
    expect(parse("")).toEqual(DEFAULT_LIST_STATE);
    expect(listStateToParams(DEFAULT_LIST_STATE).toString()).toBe("");
  });

  it("모든 조건을 썼다가 다시 읽으면 같다", () => {
    const state = {
      q: "나이트",
      part: "bass" as const,
      difficulty: ["EXT" as const, "MAS" as const],
      pattern: ["단일" as const, "복합" as const],
      tier: "set" as const,
      tierMin: 6,
      tierMax: 7.5,
      minPlayersOff: true,
      basis: "part" as const,
      sort: "recent7" as const,
      dir: "asc" as const,
    };
    expect(parse(listStateToParams(state).toString())).toEqual(state);
  });

  it("허용 밖의 값은 그 항목만 기본값으로 둔다", () => {
    const state = parse("part=drums&difficulty=XXX,MAS&pattern=레이팅 제외,삼중,복합(단일)&tier=none&sort=name&dir=up&basis=x&minPlayers=9&tierMin=6.05&tierMax=abc");
    expect(state.part).toBeNull();
    expect(state.difficulty).toEqual(["MAS"]);
    expect(state.pattern).toEqual(["복합(단일)", "삼중"]);
    expect(state.tier).toBe("all");
    expect(state.sort).toBe("deviation");
    expect(state.dir).toBe("desc");
    expect(state.basis).toBe("all");
    expect(state.minPlayersOff).toBe(false);
    expect(state.tierMin).toBeNull();
    expect(state.tierMax).toBeNull();
  });

  it("최소가 최대보다 크면 구간을 무시하고 검색어는 100자까지만 읽는다", () => {
    const state = parse(`tierMin=7.0&tierMax=6.0&q=${"가".repeat(150)}`);
    expect(state.tierMin).toBeNull();
    expect(state.tierMax).toBeNull();
    expect(state.q).toHaveLength(100);
  });

  it("기준 난이도 값은 0.1 단위의 0~99.9만 받는다", () => {
    expect(parseTierBound("6")).toBe(6);
    expect(parseTierBound("6.5")).toBe(6.5);
    expect(parseTierBound("99.9")).toBe(99.9);
    for (const bad of ["6.05", "-1", "100", "abc", "", "6,5"]) {
      expect(parseTierBound(bad), bad).toBeNull();
    }
    expect(parseTierBound(null)).toBeNull();
  });

  it("서버 쿼리는 값이 있는 조건만 담고 정렬·쪽 크기는 항상 보낸다", () => {
    expect(listApiQuery(DEFAULT_LIST_STATE, 0)).toEqual({
      q: undefined, part: undefined, difficulty: undefined, pattern: undefined, tier: undefined, tierMin: undefined, tierMax: undefined,
      minPlayers: undefined, basis: undefined, sort: "deviation", dir: "desc", page: 0, size: 50,
    });
    const query = listApiQuery({ ...DEFAULT_LIST_STATE, part: "guitar", difficulty: ["EXT", "MAS"], tierMin: 6, minPlayersOff: true, basis: "pattern" }, 2);
    expect(query).toMatchObject({ part: "guitar", difficulty: "EXT,MAS", tierMin: "6.0", minPlayers: 0, basis: "pattern", page: 2 });
  });
});

describe("곡 목록 조건 칩", () => {
  const state = { ...DEFAULT_LIST_STATE, part: "guitar" as const, pattern: ["복합" as const], tier: "undecided" as const, tierMin: 6, minPlayersOff: true, basis: "pattern" as const };

  it("칩은 파트 → 난이도 → 속성 → 기준 난이도 → 구간 → 표본 → 비교 기준 순이다", () => {
    expect(listConditions(state).map((c) => c.kind)).toEqual(["part", "pattern", "tier", "range", "sample", "basis"]);
    expect(listConditions(DEFAULT_LIST_STATE)).toEqual([]);
  });

  it("조건 하나를 풀면 그 조건만 풀린다", () => {
    const [part, pattern, tier, range, sample, basis] = listConditions(state);
    expect(removeCondition(state, part).part).toBeNull();
    expect(removeCondition(state, pattern).pattern).toEqual([]);
    expect(removeCondition(state, tier).tier).toBe("all");
    expect(removeCondition(state, range)).toMatchObject({ tierMin: null, tierMax: null });
    expect(removeCondition(state, sample).minPlayersOff).toBe(false);
    expect(removeCondition(state, basis).basis).toBe("all");
    expect(removeCondition(state, part).pattern).toEqual(["복합"]);
  });

  it("초기화는 조건을 모두 풀지만 정렬과 방향은 둔다", () => {
    const reset = resetFilters({ ...state, q: "x", sort: "avg", dir: "asc" });
    expect(reset).toEqual({ ...DEFAULT_LIST_STATE, sort: "avg", dir: "asc" });
  });
});

describe("곡 목록 표시", () => {
  it("편차는 소수 첫째 자리와 진짜 마이너스 기호로, 값이 없으면 –", () => {
    expect(listDeviationText(4.44)).toBe("+4.4");
    expect(listDeviationText(-7)).toBe("−7.0");
    expect(listDeviationText(0)).toBe("0.0");
    expect(listDeviationText(-0.04)).toBe("0.0");
    expect(listDeviationText(null)).toBe("–");
  });

  it("±SE는 소수 첫째 자리, 없으면 null", () => {
    expect(listSeText(1.94)).toBe("±1.9");
    expect(listSeText(null)).toBeNull();
  });

  it("막대는 ±10에서 끝까지 차고 넘으면 overflow다", () => {
    expect(listBar(null)).toBeNull();
    expect(listBar(0)).toBeNull();
    const four = listBar(4.4);
    expect(four).toMatchObject({ side: "right", overflow: false });
    expect(four?.widthPercent).toBeCloseTo(22, 6);
    const minus = listBar(-7);
    expect(minus).toMatchObject({ side: "left", overflow: false });
    expect(minus?.widthPercent).toBeCloseTo(35, 6);
    expect(listBar(10)).toEqual({ side: "right", widthPercent: 50, overflow: false });
    expect(listBar(15)).toEqual({ side: "right", widthPercent: 50, overflow: true });
    expect(listBar(-18.33)).toEqual({ side: "left", widthPercent: 50, overflow: true });
  });

  it("집계 시각은 Asia/Seoul MM-DD HH:mm", () => {
    expect(trustTimeText("2026-12-22T04:40:00Z")).toBe("12-22 13:40");
    expect(trustTimeText("2026-12-22T15:30:00Z")).toBe("12-23 00:30");
    expect(trustTimeText(undefined)).toBeNull();
    expect(trustTimeText("엉터리")).toBeNull();
  });
});
