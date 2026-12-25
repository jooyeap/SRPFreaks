import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { koT as t } from "@/i18n/ko-translator";
import { blockReasonText, createSnapshot, fetchSnapshots, formatChange, formatTrendChange, shortSnapshotDate, snapshotButtonText, snapshotKeys } from "@/lib/skill-snapshot";

describe("formatChange", () => {
  it("오르면 ▲ +, 내리면 ▼ -, 같으면 ±0.00이고 첫 기록은 –", () => {
    expect(formatChange(35.2)).toEqual({ text: "▲ +35.20", direction: "up" });
    expect(formatChange(-12)).toEqual({ text: "▼ -12.00", direction: "down" });
    expect(formatChange(0)).toEqual({ text: "±0.00", direction: "flat" });
    expect(formatChange(null)).toEqual({ text: "–", direction: "none" });
  });

  it("부동소수 잡음은 둘째 자리에서 정리한다", () => {
    expect(formatChange(0.30000000000000004).text).toBe("▲ +0.30");
    expect(formatChange(0.001).direction).toBe("flat");
  });
});

describe("blockReasonText", () => {
  it("이유 코드마다 문구가 있다", () => {
    expect(blockReasonText("NO_CHANGE", t)).toContain("점수가 같아");
    expect(blockReasonText("NO_RECORDS", t)).toContain("기록이 없어");
  });
});

describe("저장 내역 탭의 표기", () => {
  it("내려간 값은 빼기 기호(−)를 쓰고, 다른 화면이 쓰는 formatChange는 그대로다", () => {
    expect(formatTrendChange(-3.58)).toEqual({ text: "▼ −3.58", direction: "down" });
    expect(formatTrendChange(21.7).text).toBe("▲ +21.70");
    expect(formatChange(-3.58).text).toBe("▼ -3.58");
  });

  it("올해 날짜는 월-일만, 다른 해는 연도까지", () => {
    expect(shortSnapshotDate("2026-12-23", "2026-12-25")).toBe("12-23");
    expect(shortSnapshotDate("2025-12-31", "2026-01-01")).toBe("2025-12-31");
  });
});

describe("snapshotButtonText", () => {
  it("오늘 기록이 있으면 갱신 글자, 없거나 아직 모르면 기록 글자다", () => {
    expect(snapshotButtonText(true, t)).toEqual({ label: "오늘 기록 갱신", saved: "오늘 레이팅 기록을 갱신했습니다." });
    expect(snapshotButtonText(false, t)).toEqual({ label: "지금 레이팅 기록하기", saved: "레이팅을 기록했습니다." });
    expect(snapshotButtonText(undefined, t).label).toBe("지금 레이팅 기록하기");
  });
});

describe("snapshotKeys", () => {
  it("레이팅 키(['skill', userId])로 시작해서 기록이 바뀌면 함께 무효화된다", () => {
    expect(snapshotKeys.list(3).slice(0, 2)).toEqual(["skill", 3]);
    expect(snapshotKeys.status(3).slice(0, 2)).toEqual(["skill", 3]);
  });
});

describe("API 호출", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  it("목록은 page와 size를 붙여 GET", async () => {
    fetchMock.mockResolvedValue(json({ content: [], page: 1, size: 10, totalElements: 0, totalPages: 0 }));
    await fetchSnapshots(1);
    const url = new URL(String(fetchMock.mock.calls[0][0]), "http://x");
    expect(url.pathname).toMatch(/\/skills\/me\/snapshots$/);
    expect(url.searchParams.get("page")).toBe("1");
    expect(url.searchParams.get("size")).toBe("50"); // 서버가 허용하는 가장 큰 값, 추이 그래프가 쓰는 수
  });

  it("기록하기는 POST", async () => {
    fetchMock.mockResolvedValue(json({ id: 1, date: "2026-10-10", totalScore: 1, singleScore: 1, otherScore: 0, change: null }, 201));
    await createSnapshot();
    expect(fetchMock.mock.calls[0][1]?.method).toBe("POST");
  });
});
