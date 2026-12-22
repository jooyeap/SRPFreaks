import { describe, expect, it } from "vitest";
import { playDayKey } from "@/lib/play-day";

// 서울 시각은 UTC+9다. 아래 시각은 서울 시각으로 읽기 쉽게 오프셋을 붙여 적었다.
describe("playDayKey (오전 5시 기준 하루)", () => {
  it("서울 오전 5시 정각부터 그날이다", () => {
    expect(playDayKey(new Date("2026-12-22T05:00:00+09:00"))).toBe("2026-12-22");
  });

  it("서울 오전 4시 59분은 전날이다", () => {
    expect(playDayKey(new Date("2026-12-22T04:59:59+09:00"))).toBe("2026-12-21");
  });

  it("서울 자정 직후(0시 30분)도 전날이다", () => {
    expect(playDayKey(new Date("2026-12-22T00:30:00+09:00"))).toBe("2026-12-21");
  });

  it("서울 밤 11시 59분은 그날이다", () => {
    expect(playDayKey(new Date("2026-12-22T23:59:00+09:00"))).toBe("2026-12-22");
  });

  it("월·연도 경계: 1월 1일 새벽 3시는 12월 31일이다", () => {
    expect(playDayKey(new Date("2027-01-01T03:00:00+09:00"))).toBe("2026-12-31");
  });

  it("실행 기기의 시간대와 상관없이 같은 결과다(UTC로 표현한 같은 순간)", () => {
    // 2026-12-21T19:59:59Z = 서울 2026-12-22 04:59:59
    expect(playDayKey(new Date("2026-12-21T19:59:59Z"))).toBe("2026-12-21");
    expect(playDayKey(new Date("2026-12-21T20:00:00Z"))).toBe("2026-12-22");
  });
});
