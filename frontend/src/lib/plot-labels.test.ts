import { describe, expect, it } from "vitest";
import { placeLabels, PLOT_HEIGHT, type LabelPlace } from "@/lib/plot-labels";

type Spot = { x: number; y: number };

/** 고른 자리가 여러 폭에서 선(잘게 나눈 점들)·점과 겹치지 않는지 따로 계산해서 확인한다 */
function touches(spot: Spot, text: string, place: LabelPlace, line: readonly Spot[], width: number): boolean {
  const w = [...text].reduce((sum, ch) => sum + (ch === "." ? 3.5 : 7.2), 0);
  const x = spot.x * width + place.dx;
  const left = place.anchor === "start" ? x : place.anchor === "end" ? x - w : x - w / 2;
  const bottom = spot.y * PLOT_HEIGHT + place.dy;
  const inside = (px: number, py: number, room: number) => px > left - room && px < left + w + room && py > bottom - room && py < bottom + 10 + room;
  if (line.some((p) => inside(p.x * width, p.y * PLOT_HEIGHT, 4))) return true;
  return line.slice(1).some((to, i) =>
    Array.from({ length: 101 }, (_, k) => k / 100).some((r) => inside((line[i].x + (to.x - line[i].x) * r) * width, (line[i].y + (to.y - line[i].y) * r) * PLOT_HEIGHT, 1)),
  );
}

const line = (ys: number[]): Spot[] => ys.map((y, i) => ({ x: i / (ys.length - 1), y }));

describe("placeLabels (값 글자가 선과 점을 가리지 않는 자리)", () => {
  const cases: [string, Spot[], string][] = [
    ["내려가는 선, 끝점이 최저", line([0.93, 0.8, 0.66, 0.5, 0.33, 0.07]), "80.3"],
    ["내려가는 선, 난이도 24개", line(Array.from({ length: 24 }, (_, i) => 0.93 - (i / 23) * 0.86)), "80.3"],
    ["마지막만 급하게 내려감", line([0.8, 0.82, 0.84, 0.86, 0.93, 0.07]), "71.0"],
    ["올라가는 선, 끝점이 최고", line([0.07, 0.2, 0.3, 0.5, 0.7, 0.93]), "93.6"],
    ["올라가는 레이팅, 끝점이 최고", line([0.07, 0.12, 0.27, 0.6, 0.8, 0.93]), "9080.98"],
    ["내려가는 레이팅, 끝점이 최저", line([0.93, 0.8, 0.5, 0.3, 0.07]), "10210.98"],
    ["평평한 선", line([0.5, 0.5, 0.5, 0.5]), "88.3"],
    ["골짜기와 봉우리", line([0.93, 0.07, 0.93, 0.07, 0.93]), "95.0"],
  ];

  it.each(cases)("%s: 처음·가운데·마지막 값이 어느 폭에서도 겹치지 않는다", (_name, points, text) => {
    const middle = Math.floor(points.length / 2);
    const labels = [0, middle, points.length - 1].map((i) => ({ key: String(i), ...points[i], text }));
    // 긴 레이팅 값은 마지막 점에만 적는다(저장 내역 그래프와 같다)
    const used = text.length > 5 ? labels.slice(-1) : labels;
    const places = placeLabels({ labels: used, points, segments: [{ points }] });
    for (const label of used) {
      for (const width of [186, 266, 560, 1090]) expect(touches(label, text, places.get(label.key)!, points, width), `${label.key} @${width}`).toBe(false);
    }
  });

  it("점이 하나면 바로 위에 쓴다", () => {
    const only = { x: 0.5, y: 0.5 };
    expect(placeLabels({ labels: [{ key: "a", ...only, text: "88.3" }], points: [only], segments: [] }).get("a")).toEqual({ anchor: "middle", dx: 0, dy: 9 });
  });

  it("긴 값은 오른쪽 끝에서 카드 밖으로 나가지 않는다", () => {
    const points = line([0.93, 0.8, 0.5, 0.3, 0.07]);
    const place = placeLabels({ labels: [{ key: "now", ...points[4], text: "10210.98" }], points, segments: [{ points }] }).get("now")!;
    const width = 7 * 7.2 + 3.5;
    const right = place.dx + (place.anchor === "start" ? width : place.anchor === "end" ? 0 : width / 2);
    expect(right).toBeLessThanOrEqual(20);
  });

  it("점선 이름이 있는 자리도 피한다", () => {
    const points = line([0.5, 0.52]);
    const label = { key: "a", ...points[0], text: "90.0" };
    const free = placeLabels({ labels: [label], points, segments: [{ points }] }).get("a")!;
    const blocked = placeLabels({ labels: [label], points, segments: [{ points }], blocks: [{ y: 0.55, width: 70, side: "left" }] }).get("a")!;
    expect(free.dy).toBeGreaterThan(0);
    expect(blocked.dy).toBeLessThan(0);
  });
});
