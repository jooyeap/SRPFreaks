/**
 * 선 그래프에서 점의 값 글자를 어디에 쓸지 고른다.
 * 왜: 늘 점 위에 쓰면 내려가는 선의 끝에서 글자가 선과 옆 점을 가린다.
 *
 * 그래프 폭은 화면마다 다르고 재지 않는다. 그래서 대표 폭 몇 가지에서 모두 겹치지 않는 자리를 고른다.
 * 그런 자리가 없으면 겹침이 가장 적은 자리를 쓴다. 같은 입력이면 항상 같은 결과다.
 */

/** 그림 영역의 높이(px). LinePlot의 h-[108px]와 같다 */
export const PLOT_HEIGHT = 108;

/** 그림 영역의 대표 폭(px): 280px 휴대폰, 360px 휴대폰, 태블릿(반 칸), 데스크톱 */
const WIDTHS = [158, 238, 514, 1062];

/** 글자 상자의 크기(12px 굵은 숫자)와 허용 범위. 오른쪽은 카드 테두리에 붙어 보이지 않게 여백 36px보다 8px 안쪽까지다 */
const DIGIT_WIDTH = 7.2;
const DOT_WIDTH = 3.5;
const TEXT_HEIGHT = 10;
const LEFT_ROOM = 34;
const RIGHT_ROOM = 28;
const TOP_ROOM = 24;
/** 아래쪽 가로축 글자(그림에서 10px 아래)에 닿지 않는 데까지 */
const BOTTOM_ROOM = 6;

/** 점의 반지름과 선 굵기에 더한 여유 */
const POINT_RADIUS = 6;
const LINE_ROOM = 2;

export interface LabelPlace {
  /** 글자의 어느 쪽을 점에 맞추는지: start = 글자 왼쪽, middle = 가운데, end = 글자 오른쪽 */
  anchor: "start" | "middle" | "end";
  /** 맞추는 자리에서 옆으로(px, 오른쪽이 +) */
  dx: number;
  /** 점 가운데에서 글자 아래쪽까지(px, 위가 +) */
  dy: number;
}

interface Spot {
  x: number;
  y: number;
}

interface Box {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

/** 앞에 있을수록 먼저 고른다: 가까운 위 → 가까운 아래 → 더 먼 자리 */
const CANDIDATES: readonly LabelPlace[] = [9, 17, 26, 35].flatMap((gap) =>
  [gap, -gap - TEXT_HEIGHT].flatMap((dy): LabelPlace[] => [
    { anchor: "middle", dx: 0, dy },
    { anchor: "start", dx: -4, dy },
    { anchor: "start", dx: 2, dy },
    { anchor: "end", dx: 4, dy },
  ]),
);

export function placeLabels({
  labels,
  points,
  segments,
  blocks = [],
}: {
  labels: readonly (Spot & { key: string; text: string })[];
  points: readonly Spot[];
  segments: readonly { points: readonly Spot[] }[];
  /** 이미 자리가 정해진 글자(점선의 이름). 왼쪽 끝 또는 오른쪽 끝에 붙는다 */
  blocks?: readonly { y: number; width: number; side: "left" | "right" }[];
}): Map<string, LabelPlace> {
  const placed = new Map<string, LabelPlace>();
  const done: { spot: Spot; text: string; place: LabelPlace }[] = [];
  for (const label of labels) {
    let best = CANDIDATES[0];
    let bestScore = Infinity;
    for (const place of CANDIDATES) {
      let score = 0;
      for (const width of WIDTHS) {
        const box = boxOf(label, label.text, place, width);
        if (box.left < -LEFT_ROOM || box.right > width + RIGHT_ROOM || box.top > PLOT_HEIGHT + TOP_ROOM || box.bottom < -BOTTOM_ROOM) score += 100;
        for (const point of points) if (pointHits(box, point, width)) score += 1;
        for (const segment of segments) {
          for (let i = 1; i < segment.points.length; i++) if (lineHits(box, segment.points[i - 1], segment.points[i], width)) score += 1;
        }
        for (const block of blocks) {
          const left = block.side === "left" ? 0 : width - block.width;
          const y = block.y * PLOT_HEIGHT;
          if (overlaps(box, { left, right: left + block.width, bottom: y, top: y + 16 })) score += 1;
        }
        for (const other of done) if (overlaps(box, boxOf(other.spot, other.text, other.place, width))) score += 10;
      }
      if (score < bestScore) {
        best = place;
        bestScore = score;
      }
      if (score === 0) break;
    }
    placed.set(label.key, best);
    done.push({ spot: label, text: label.text, place: best });
  }
  return placed;
}

function textWidth(text: string): number {
  return [...text].reduce((sum, ch) => sum + (ch === "." ? DOT_WIDTH : DIGIT_WIDTH), 0);
}

function boxOf(spot: Spot, text: string, place: LabelPlace, plotWidth: number): Box {
  const width = textWidth(text);
  const x = spot.x * plotWidth + place.dx;
  const left = place.anchor === "start" ? x : place.anchor === "end" ? x - width : x - width / 2;
  const bottom = spot.y * PLOT_HEIGHT + place.dy;
  return { left, right: left + width, bottom, top: bottom + TEXT_HEIGHT };
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.bottom < b.top && b.bottom < a.top;
}

/** 점을 둘레의 정사각형으로 본다 */
function pointHits(box: Box, point: Spot, width: number): boolean {
  const x = point.x * width;
  const y = point.y * PLOT_HEIGHT;
  return overlaps(box, { left: x - POINT_RADIUS, right: x + POINT_RADIUS, bottom: y - POINT_RADIUS, top: y + POINT_RADIUS });
}

/** 선분이 (여유를 더한) 글자 상자를 지나는지. 선분을 상자의 네 변으로 잘라 남는 부분이 있으면 지난다(Liang–Barsky) */
function lineHits(box: Box, from: Spot, to: Spot, width: number): boolean {
  const [x0, y0, x1, y1] = [from.x * width, from.y * PLOT_HEIGHT, to.x * width, to.y * PLOT_HEIGHT];
  const [dx, dy] = [x1 - x0, y1 - y0];
  let start = 0;
  let end = 1;
  const edges: [number, number][] = [
    [-dx, x0 - (box.left - LINE_ROOM)],
    [dx, box.right + LINE_ROOM - x0],
    [-dy, y0 - (box.bottom - LINE_ROOM)],
    [dy, box.top + LINE_ROOM - y0],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) start = Math.max(start, r);
    else end = Math.min(end, r);
    if (start > end) return false;
  }
  return true;
}
