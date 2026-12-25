/**
 * 곡 상세 위쪽이 스크롤에 따라 모이는 움직임의 계산(D82·D108 개정, 2026-12-25).
 *
 * 왜 계산만 따로 뒀나: 화면(DOM) 없이 숫자로 검사할 수 있게 한다.
 * 시간이 아니라 스크롤 양으로만 정해지므로, 멈추면 멈추고 올리면 그대로 되돌아간다.
 *
 * 세로 위치는 거의 건드리지 않는다.
 * 재킷은 보통 스크롤대로 올라가다가 모인 바의 재킷 자리에 닿는 순간(거리 `distance`)이 끝이다.
 * 그래서 움직이는 동안 스크립트가 한 박자 늦어도 재킷이 위아래로 떨리지 않는다.
 */

/** 모인 바의 높이(px). 노치 여백은 따로 더한다 */
export const SONG_BAR_HEIGHT = 56;

export interface CollapseBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CollapseMetrics {
  /** 이만큼 스크롤하면 다 모인다(px) */
  distance: number;
  /** 움직임 줄이기: 이만큼 스크롤하면 바가 나타난다(곡명이 바 아래로 다 들어간 때) */
  staticAt: number;
  jacket: { dx: number; scale: number; width: number; gapFrom: number; gapTo: number } | null;
  /** 곡명이 옮겨 갈 거리와 줄어드는 비율 */
  title: { dx: number; dy: number; scale: number };
  /** 곡명이 두 줄이면 줄이면서 옮길 수 없어(바는 한 줄이다) 흐려지며 바뀐다 */
  crossfadeTitle: boolean;
}

/**
 * 원래 자리(문서 기준)와 모인 자리(화면 기준)에서 움직일 거리를 구한다.
 * 재킷을 끈 화면은 곡명을 기준으로 잡는다.
 */
export function measureCollapse(input: {
  jacket: CollapseBox | null;
  title: CollapseBox;
  barJacket: CollapseBox | null;
  barTitle: CollapseBox;
  /** 모인 바의 아래 끝(화면 기준) */
  barBottom: number;
  titleScale: number;
  titleLines: number;
}): CollapseMetrics {
  const { jacket, title, barJacket, barTitle, barBottom, titleScale, titleLines } = input;
  const both = jacket && barJacket ? { from: jacket, to: barJacket } : null;
  const distance = Math.max(1, both ? both.from.y - both.to.y : title.y - barTitle.y);
  return {
    distance,
    staticAt: Math.max(1, title.y + title.h - barBottom),
    jacket: both
      ? {
          dx: both.to.x - both.from.x,
          scale: both.from.w > 0 ? both.to.w / both.from.w : 1,
          width: both.from.w,
          gapFrom: title.x - both.from.x - both.from.w,
          gapTo: barTitle.x - both.to.x - both.to.w,
        }
      : null,
    title: { dx: barTitle.x - title.x, dy: barTitle.y - (title.y - distance), scale: titleScale },
    crossfadeTitle: titleLines > 1,
  };
}

export interface CollapseFrame {
  /** 0(펼침) ~ 1(다 모임) */
  progress: number;
  jacket: { x: number; scale: number };
  title: { x: number; y: number; scale: number; opacity: number };
  /** 재킷·곡명의 원래 요소를 감추고 바의 것을 보일 때 */
  collapsed: boolean;
  /** 맨 위 `곡 상세` 글자와 들어온 위치 칩 */
  label: number;
  /** 아티스트·BPM */
  meta: number;
  /** 버전·채보 알약·속성 칩 */
  tags: number;
  bar: { background: number; title: number; sub: number; subX: number; subY: number };
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (from: number, to: number, at: number) => from + (to - from) * at;

/** 스크롤 위치 하나에 대한 모습. iOS의 고무줄 스크롤(음수)은 펼친 모습으로 본다. */
export function collapseFrame(scrollY: number, m: CollapseMetrics, reducedMotion = false): CollapseFrame {
  if (reducedMotion) {
    // 옮기지도 흐리지도 않고 바만 나타난다
    const on = scrollY >= m.staticAt;
    const bar = on ? 1 : 0;
    return {
      progress: bar,
      jacket: { x: 0, scale: 1 },
      title: { x: 0, y: 0, scale: 1, opacity: 1 },
      collapsed: on,
      label: 1,
      meta: 1,
      tags: 1,
      bar: { background: bar, title: bar, sub: bar, subX: 0, subY: 0 },
    };
  }
  const p = clamp(scrollY / m.distance);
  // 가로 이동은 조금 먼저 끝낸다: 재킷이 뒤로가기 버튼 위를 지나가지 않게 한다
  const px = clamp(p * 1.45);
  const jacketX = m.jacket ? m.jacket.dx * px : 0;
  const jacketScale = m.jacket ? lerp(1, m.jacket.scale, p) : 1;
  // 곡명은 줄어드는 재킷의 오른쪽 끝을 따라간다(겹치지 않는다)
  const titleX = m.jacket
    ? jacketX + m.jacket.width * (jacketScale - 1) + lerp(m.jacket.gapFrom, m.jacket.gapTo, p) - m.jacket.gapFrom
    : m.title.dx * px;
  const collapsed = p >= 1;
  return {
    progress: p,
    jacket: { x: jacketX, scale: jacketScale },
    title: {
      x: titleX,
      y: m.title.dy * p,
      scale: lerp(1, m.title.scale, p),
      opacity: m.crossfadeTitle ? 1 - clamp((p - 0.4) / 0.35) : 1,
    },
    collapsed,
    label: 1 - clamp(p / 0.3),
    meta: 1 - clamp(p / 0.45),
    tags: 1 - clamp((p - 0.1) / 0.5),
    bar: {
      background: clamp((p - 0.75) / 0.25),
      title: m.crossfadeTitle ? clamp((p - 0.7) / 0.3) : collapsed ? 1 : 0,
      // 두 줄 곡명이 다 흐려진 뒤에 나타나야 둘째 줄과 겹치지 않는다
      sub: m.crossfadeTitle ? clamp((p - 0.75) / 0.25) : clamp((p - 0.6) / 0.4),
      subX: titleX - m.title.dx,
      subY: (1 - p) * m.distance,
    },
  };
}
