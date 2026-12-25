import { describe, expect, it } from "vitest";
import { collapseFrame, measureCollapse } from "@/lib/collapsing-header";

/** 360px에서 잰 값과 같은 모양: 재킷 104px → 40px, 곡명 22px → 16px */
const input = {
  jacket: { x: 16, y: 141, w: 104, h: 104 },
  title: { x: 134, y: 139, w: 210, h: 25 },
  barJacket: { x: 70, y: 8, w: 40, h: 40 },
  barTitle: { x: 121, y: 9, w: 223, h: 21 },
  barBottom: 56,
  titleScale: 16 / 22,
  titleLines: 1,
};
const metrics = measureCollapse(input);

describe("곡 상세 위쪽이 모이는 계산", () => {
  it("맨 위에서는 아무것도 바뀌지 않고, 음수 스크롤(iOS 고무줄)도 맨 위와 같다", () => {
    const top = collapseFrame(0, metrics);
    expect(top.progress).toBe(0);
    expect(top.jacket).toEqual({ x: 0, scale: 1 });
    expect(top.title).toEqual({ x: 0, y: 0, scale: 1, opacity: 1 });
    expect([top.label, top.meta, top.tags]).toEqual([1, 1, 1]);
    expect(top.bar.background).toBe(0);
    expect(collapseFrame(-80, metrics)).toEqual(top);
  });

  it("재킷이 바의 자리에 닿는 만큼 스크롤하면 다 모이고, 재킷과 곡명이 바의 자리와 정확히 겹친다", () => {
    expect(metrics.distance).toBe(133);
    const end = collapseFrame(133, metrics);
    expect(end.collapsed).toBe(true);
    // 재킷: 왼쪽 16 + 54 = 70, 크기 40, 위쪽은 스크롤한 만큼 올라가 141 - 133 = 8
    expect(input.jacket.x + end.jacket.x).toBeCloseTo(70);
    expect(input.jacket.w * end.jacket.scale).toBeCloseTo(40);
    // 곡명: 왼쪽 121, 위쪽 139 - 133 + 3 = 9
    expect(input.title.x + end.title.x).toBeCloseTo(121);
    expect(input.title.y - 133 + end.title.y).toBeCloseTo(9);
    expect(end.title.scale).toBeCloseTo(16 / 22);
    expect([end.label, end.meta, end.tags]).toEqual([0, 0, 0]);
    expect(end.bar).toMatchObject({ background: 1, title: 1, sub: 1, subY: 0 });
    expect(end.bar.subX).toBeCloseTo(0);
    // 더 내려도 그대로다
    expect(collapseFrame(2000, metrics)).toEqual(end);
  });

  it("중간에 멈추면 그 자리의 모습이고, 다시 올리면 같은 위치에서 같은 모습이다", () => {
    const mid = collapseFrame(60, metrics);
    expect(mid.collapsed).toBe(false);
    expect(mid.jacket.scale).toBeGreaterThan(40 / 104);
    expect(mid.jacket.scale).toBeLessThan(1);
    collapseFrame(133, metrics);
    expect(collapseFrame(60, metrics)).toEqual(mid);
  });

  it("움직이는 동안 곡명은 재킷과 겹치지 않는다", () => {
    for (let s = 0; s <= 133; s += 1) {
      const f = collapseFrame(s, metrics);
      const jacketRight = input.jacket.x + f.jacket.x + input.jacket.w * f.jacket.scale;
      expect(input.title.x + f.title.x).toBeGreaterThan(jacketRight + 10);
    }
  });

  it("곡명이 두 줄이면 흐려지며 바의 한 줄 곡명으로 바뀐다(둘이 함께 진하게 보이지 않는다)", () => {
    const two = measureCollapse({ ...input, titleLines: 2 });
    for (let s = 0; s <= 133; s += 1) {
      const f = collapseFrame(s, two);
      expect(f.title.opacity + f.bar.title).toBeLessThanOrEqual(1.2);
    }
    expect(collapseFrame(133, two).title.opacity).toBe(0);
    expect(collapseFrame(133, two).bar.title).toBe(1);
  });

  it("재킷을 끄면 곡명을 기준으로 모인다", () => {
    const m = measureCollapse({ ...input, jacket: null, barJacket: null, title: { x: 16, y: 139, w: 328, h: 30 }, barTitle: { x: 71, y: 9, w: 273, h: 21 } });
    expect(m.jacket).toBeNull();
    expect(m.distance).toBe(130);
    const end = collapseFrame(130, m);
    expect(16 + end.title.x).toBe(71);
    expect(139 - 130 + end.title.y).toBe(9);
  });

  it("움직임 줄이기에서는 옮기거나 흐리지 않고, 곡명이 바 아래로 들어간 뒤 바만 나타난다", () => {
    expect(metrics.staticAt).toBe(139 + 25 - 56);
    const before = collapseFrame(107, metrics, true);
    const after = collapseFrame(108, metrics, true);
    expect(before.bar.background).toBe(0);
    expect(after.bar).toEqual({ background: 1, title: 1, sub: 1, subX: 0, subY: 0 });
    for (const f of [before, after]) {
      expect(f.jacket).toEqual({ x: 0, scale: 1 });
      expect(f.title).toEqual({ x: 0, y: 0, scale: 1, opacity: 1 });
      expect([f.label, f.meta, f.tags]).toEqual([1, 1, 1]);
    }
  });
});
