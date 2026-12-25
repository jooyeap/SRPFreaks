import { placeLabels, type LabelPlace } from "@/lib/plot-labels";

export interface PlotPoint {
  key: string;
  x: number;
  y: number;
  /** 속이 빈 점(예: 아직 저장하지 않은 지금 값) */
  hollow?: boolean;
  /** 점 옆에 적는 값. 선과 점을 가리지 않는 자리를 골라 쓴다(lib/plot-labels.ts) */
  value?: string;
}

export interface PlotSegment {
  key: string;
  points: readonly { x: number; y: number }[];
  dashed?: boolean;
}

/**
 * 작은 선 그래프. 마이페이지 통계(난이도별 내 평균)와 저장 내역(레이팅 추이)이 같이 쓴다(외부 라이브러리 없음).
 *
 * 폭을 재지 않고 비율로 그린다: 선만 늘어나는 SVG(non-scaling-stroke)로 두고,
 * 점과 글자는 HTML로 얹어 넓은 화면에서도 글자와 점이 커지거나 찌그러지지 않는다. 가로 스크롤도 생기지 않는다.
 *
 * 위치(x, y)는 모두 0~1이고 계산은 lib/line-plot.ts가 한다.
 * 그림 전체가 이미지 하나(role=img)이고, 값을 읽는 글은 label로 받는다.
 */
export function LinePlot({
  label,
  segments,
  points,
  yTicks,
  xLabels,
  guides = [],
  dense = false,
}: {
  label: string;
  segments: readonly PlotSegment[];
  points: readonly PlotPoint[];
  yTicks: readonly { y: number; text: string }[];
  xLabels: readonly { key: string; x: number; text: string }[];
  /** 이름이 있는 점선(예: 티어 경계) */
  guides?: readonly { key: string; y: number; text: string; side?: "left" | "right" }[];
  /** 점이 많을 때 점을 작게 그린다 */
  dense?: boolean;
}) {
  const left = (x: number) => `${round(x * 100)}%`;
  const bottom = (y: number) => `${round(y * 100)}%`;
  const places = placeLabels({
    labels: points.flatMap((p) => (p.value === undefined ? [] : [{ key: p.key, x: p.x, y: p.y, text: p.value }])),
    points,
    segments,
    blocks: guides.map((g) => ({ y: g.y, width: g.text.length * GUIDE_CHAR_WIDTH, side: g.side ?? "left" })),
  });
  const placeOf = (point: PlotPoint): LabelPlace => places.get(point.key) ?? { anchor: "middle", dx: 0, dy: 9 };
  return (
    <div role="img" aria-label={label} className="pb-8 pl-9 pr-5 pt-6">
      <div aria-hidden="true" className="relative h-[108px] font-num text-[11px] leading-none text-fg-sub">
        {yTicks.map((tick) => (
          <div key={tick.text} data-plot-tick={tick.text} className="absolute -left-1 right-0 border-t border-row-line" style={{ bottom: bottom(tick.y) }}>
            <span className="absolute right-full top-0 mr-1 -translate-y-1/2">{tick.text}</span>
          </div>
        ))}
        {guides.map((guide) => (
          <div key={guide.key} data-plot-guide={guide.key} className="absolute inset-x-0 border-t border-dashed border-fg-dim" style={{ bottom: bottom(guide.y) }}>
            <span className={`absolute bottom-1 whitespace-nowrap font-sans ${guide.side === "right" ? "right-0.5" : "left-0.5"}`}>{guide.text}</span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {segments.map((segment) => (
            <polyline
              key={segment.key}
              points={segment.points.map((p) => `${round(p.x * 100)},${round(100 - p.y * 100)}`).join(" ")}
              fill="none"
              vectorEffect="non-scaling-stroke"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeDasharray={segment.dashed ? "2 3" : undefined}
              className="stroke-check-line"
            />
          ))}
        </svg>
        {points.map((point) => (
          <span
            key={point.key}
            data-plot-point={point.key}
            className={`absolute -translate-x-1/2 translate-y-1/2 rounded-full ${dense && !point.hollow ? "h-1.5 w-1.5" : "h-2.5 w-2.5"} ${
              point.hollow ? "border-2 border-check-line bg-card" : "border border-card bg-check-line"
            }`}
            style={{ left: left(point.x), bottom: bottom(point.y) }}
          />
        ))}
        {points.map((point) =>
          point.value === undefined ? null : (
            <span
              key={point.key}
              data-plot-value={point.key}
              className={`absolute whitespace-nowrap text-xs font-bold leading-[10px] text-fg ${ANCHOR_CLASS[placeOf(point).anchor]}`}
              style={{ left: `calc(${left(point.x)} + ${placeOf(point).dx}px)`, bottom: `calc(${bottom(point.y)} + ${placeOf(point).dy}px)` }}
            >
              {point.value}
            </span>
          ),
        )}
        {xLabels.map((item) => (
          <span key={item.key} data-plot-x={item.key} className="absolute top-full mt-2.5 -translate-x-1/2 whitespace-nowrap" style={{ left: left(item.x) }}>
            {item.text}
          </span>
        ))}
      </div>
    </div>
  );
}

/** 글자를 점에 맞추는 쪽 */
const ANCHOR_CLASS: Record<LabelPlace["anchor"], string> = { start: "", middle: "-translate-x-1/2", end: "-translate-x-full" };

/** 점선 이름(11px 글자)의 대략 폭. 값 글자가 피해 갈 자리를 정할 때만 쓴다 */
const GUIDE_CHAR_WIDTH = 6.5;

/** 좌표 글자를 짧게(소수 둘째 자리) */
function round(value: number): number {
  return Math.round(value * 100) / 100;
}
