"use client";

import { useEffect, type RefObject } from "react";

/** 이보다 작은 차이는 키보드가 아니라 주소창 같은 브라우저 막대로 본다(px) */
const KEYBOARD_MIN = 80;
/** 키보드가 떴을 때 창 위에 남기는 여백(px) */
const TOP_GAP = 8;

/**
 * 휴대폰 키보드가 떠 있는 동안 창(`ref`)을 키보드 위로 올린다.
 *
 * 왜 필요한가: 요즘 브라우저는 키보드가 떠도 화면(layout viewport) 크기를 바꾸지 않는다.
 * 그래서 `bottom: 0`인 창은 아래쪽이 키보드 뒤에 숨는다.
 * 실제로 보이는 영역(`visualViewport`)을 읽어 창의 바닥과 최대 높이를 맞춘다.
 * 창 안의 내용은 그대로 두므로 넘치는 만큼 창 안에서 스크롤된다.
 *
 * `visualViewport`가 없는 브라우저에서는 아무것도 하지 않는다(CSS 그대로).
 * 두 손가락으로 확대한 동안에는 보이는 영역이 줄어도 키보드가 아니므로 무시한다.
 */
export function useKeyboardInset(ref: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    const element = ref.current;
    if (!active || !viewport || !element) {
      return;
    }
    let last = 0;
    const update = () => {
      const covered = Math.round(window.innerHeight - viewport.height - viewport.offsetTop);
      const keyboard = window.innerHeight - viewport.height >= KEYBOARD_MIN && viewport.scale <= 1.01;
      const inset = keyboard ? Math.max(0, covered) : 0;
      element.style.bottom = keyboard ? `${inset}px` : "";
      element.style.maxHeight = keyboard ? `${Math.round(viewport.height) - TOP_GAP}px` : "";
      if (keyboard && inset !== last) {
        // 창이 줄어든 뒤에도 입력 중인 칸(메모 등)이 보이게 한다
        const focused = document.activeElement;
        if (focused instanceof HTMLElement && element.contains(focused)) {
          focused.scrollIntoView?.({ block: "nearest" });
        }
      }
      last = inset;
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      element.style.bottom = "";
      element.style.maxHeight = "";
    };
  }, [ref, active]);
}
