"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { collapseFrame, measureCollapse, SONG_BAR_HEIGHT, type CollapseBox, type CollapseMetrics } from "@/lib/collapsing-header";
import { useMediaQuery } from "@/lib/use-media-query";

/** 서버 렌더에서는 useLayoutEffect가 경고를 내므로 브라우저에서만 쓴다 */
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** 초점이 옮겨 간 요소가 고정 바에 가려지지 않게 두는 여백 */
export const SONG_BAR_SCROLL_PADDING = `calc(env(safe-area-inset-top) + var(--top-banner-h, 0px) + ${SONG_BAR_HEIGHT + 8}px)`;

/** 고정 바가 있는 화면에서 문서 전체의 스크롤 여백을 잡는다. 화면을 떠나면 지운다. */
export function useSongBarScrollPadding(): void {
  useEffect(() => {
    const style = document.documentElement.style;
    style.scrollPaddingTop = SONG_BAR_SCROLL_PADDING;
    return () => {
      style.scrollPaddingTop = "";
    };
  }, []);
}

/** 바꿔 놓은 인라인 모양을 모두 지운다(원래 자리를 다시 재기 전, 화면을 떠날 때) */
function reset(elements: readonly HTMLElement[]) {
  for (const el of elements) {
    el.style.transform = "";
    el.style.transformOrigin = "";
    el.style.opacity = "";
    el.style.visibility = "";
  }
}

/**
 * 곡 상세 위쪽이 스크롤에 따라 모이게 한다. 돌려준 ref를 화면 전체 상자에 건다.
 *
 * 움직일 요소는 `data-collapse` 이름으로 찾는다.
 *  - 원래 자리: `jacket` `title` `meta`(아티스트·BPM) `tags`(버전·채보·속성) `label`(화면 이름)
 *  - 모인 바(SongCompactBar floating): `bar` `bar-bg` `bar-jacket` `bar-title` `bar-sub`
 *
 * 스크롤마다 React 상태를 바꾸지 않고 요소의 transform·opacity만 직접 쓴다.
 * 스크롤 이벤트가 여러 번 와도 requestAnimationFrame으로 한 프레임에 한 번만 고친다.
 * 원래 자리는 화면 크기·글꼴·내용이 바뀔 때만 다시 잰다(ResizeObserver).
 *
 * `measureKey`는 곡이나 채보처럼 머리 내용이 바뀌는 값이다. 바뀌면 바로 다시 잰다.
 */
export function useCollapsingHeader(measureKey: string): RefObject<HTMLDivElement | null> {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");

  useBrowserLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const find = (name: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-collapse="${name}"]`));
    let metrics: CollapseMetrics | null = null;
    let parts = { jacket: [] as HTMLElement[], title: [] as HTMLElement[], meta: [] as HTMLElement[], tags: [] as HTMLElement[], label: [] as HTMLElement[], bg: [] as HTMLElement[], barJacket: [] as HTMLElement[], barTitle: [] as HTMLElement[], barSub: [] as HTMLElement[] };
    let frame = 0;

    const all = () => Object.values(parts).flat();

    const measure = () => {
      reset(all());
      parts = { jacket: find("jacket"), title: find("title"), meta: find("meta"), tags: find("tags"), label: find("label"), bg: find("bar-bg"), barJacket: find("bar-jacket"), barTitle: find("bar-title"), barSub: find("bar-sub") };
      const bar = find("bar")[0];
      const title = parts.title[0];
      const barTitle = parts.barTitle[0];
      const bg = parts.bg[0];
      if (!bar || !title || !barTitle || !bg) {
        metrics = null;
        return;
      }
      const scrollY = window.scrollY;
      // 원래 자리는 문서 기준
      const inPage = (el: HTMLElement): CollapseBox => {
        const r = el.getBoundingClientRect();
        return { x: r.left, y: r.top + scrollY, w: r.width, h: r.height };
      };
      // 바는 sticky라 아직 안 붙었을 수도 있다. 붙었을 때의 화면 위치로 바꿔서 잰다
      const layer = bar.getBoundingClientRect();
      const pinnedTop = parseFloat(getComputedStyle(bar).top) || 0;
      const whenPinned = (el: HTMLElement): CollapseBox => {
        const r = el.getBoundingClientRect();
        return { x: r.left, y: r.top - layer.top + pinnedTop, w: r.width, h: r.height };
      };
      const titleStyle = getComputedStyle(title);
      const fontSize = parseFloat(titleStyle.fontSize) || 1;
      const lineHeight = parseFloat(titleStyle.lineHeight) || fontSize * 1.15;
      const titleBox = inPage(title);
      const bgBox = whenPinned(bg);
      metrics = measureCollapse({
        jacket: parts.jacket[0] ? inPage(parts.jacket[0]) : null,
        title: titleBox,
        barJacket: parts.barJacket[0] ? whenPinned(parts.barJacket[0]) : null,
        barTitle: whenPinned(barTitle),
        barBottom: bgBox.y + bgBox.h,
        titleScale: (parseFloat(getComputedStyle(barTitle).fontSize) || fontSize) / fontSize,
        titleLines: Math.round(titleBox.h / lineHeight),
      });
    };

    const paint = () => {
      frame = 0;
      if (!metrics) return;
      const f = collapseFrame(window.scrollY, metrics, reduced);
      const moving = !reduced;
      const set = (elements: readonly HTMLElement[], opacity: number, transform = "") => {
        for (const el of elements) {
          el.style.opacity = opacity >= 1 ? "" : String(opacity);
          el.style.transform = transform;
          el.style.transformOrigin = transform ? "0 0" : "";
        }
      };
      const open = f.progress === 0;
      const hideOriginal = moving && f.collapsed;
      set(parts.jacket, hideOriginal ? 0 : 1, open || !moving ? "" : `translate3d(${f.jacket.x}px,0,0) scale(${f.jacket.scale})`);
      set(parts.title, hideOriginal ? 0 : f.title.opacity, open || !moving ? "" : `translate3d(${f.title.x}px,${f.title.y}px,0) scale(${f.title.scale})`);
      set(parts.meta, f.meta);
      set(parts.tags, f.tags);
      set(parts.label, f.label);
      // 바는 평소에 CSS로 투명하다(opacity-0). 그래서 1일 때도 값을 직접 쓴다
      const show = (elements: readonly HTMLElement[], opacity: number, transform = "") => {
        for (const el of elements) {
          el.style.opacity = String(opacity);
          el.style.transform = transform;
        }
      };
      show(parts.bg, f.bar.background);
      show(parts.barJacket, f.collapsed ? 1 : 0);
      // 바의 글자 두 줄은 아직 덜 모였을 때 원래 곡명 자리를 따라온다
      const follow = f.collapsed ? "" : `translate3d(${f.bar.subX}px,${f.bar.subY}px,0)`;
      show(parts.barTitle, f.bar.title, follow);
      show(parts.barSub, f.bar.sub, follow);
      // 다 모인 바 뒤의 내용이 눌리지 않게, 모였을 때만 누르기를 막는다. 아래쪽 선도 그때만 보인다
      for (const el of parts.bg) el.dataset.on = f.collapsed ? "true" : "false";
    };

    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(paint);
    };
    const refresh = () => {
      measure();
      paint();
    };

    refresh();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", refresh);
    // 위쪽 안내 줄이 생기거나 글꼴이 늦게 와도 자리가 바뀌므로 본문 크기를 지켜본다
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(refresh) : null;
    observer?.observe(document.body);
    void document.fonts?.ready.then(() => {
      if (rootRef.current === root && root.isConnected) refresh();
    });
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", refresh);
      observer?.disconnect();
      if (frame !== 0) window.cancelAnimationFrame(frame);
      reset(all());
    };
  }, [measureKey, reduced]);

  return rootRef;
}
