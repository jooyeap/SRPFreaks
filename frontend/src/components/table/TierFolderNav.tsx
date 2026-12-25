"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { folderHref, tierParam } from "@/lib/difficulty-table";
import { lowestFullStage } from "@/lib/progress";
import { formatTier } from "@/lib/format";
import type { TierGroupResponse } from "@/lib/api-types";
import { useTranslations } from "next-intl";

/** 양 끝을 흐리게 하는 폭(px). globals.css의 .tier-strip과 같은 값이다 */
const FADE_PX = 44;

/**
 * 서열표 폴더 화면의 난이도 칩 띠(2026-11-05 PR 2에서 머리의 `‹ ›` 버튼은 없앴다. 이웃 이동은 화면 아래 버튼과 좌우 스와이프가 맡는다).
 * 모든 난이도를 가로로 늘어놓고 지금 것을 강조한다(내 기록 `n/전체`). 열 때 지금 칩이 가운데 보이게 맞춘다.
 *
 * 이동은 모두 `replace`다. push로 가면 5.7 → 5.8 → 5.9를 누를 때마다 기록이 쌓여서 뒤로 가기를 여러 번 눌러야 서열표로 돌아간다
 * ("위에 쌓이는 느낌"). replace는 지금 주소를 갈아 끼우므로 뒤로 가기 한 번이 곧 서열표/곡 상세다.
 * 모바일 폭은 아래 검색칸과 같고, 칩이 더 있는 쪽 끝 44px을 흐리게 한다(D113 개정, 2026-12-24).
 * groups는 서버 순서(높은 난이도 먼저)이고, 화면은 왼쪽이 낮은 난이도, 오른쪽이 높은 난이도(숫자가 커지는 방향)다.
 */
export function TierFolderNav({
  groups,
  currentTier,
  dragHint = null,
  hrefFor = folderHref,
  onLinkClick,
}: {
  groups: readonly TierGroupResponse[];
  currentTier: number | null;
  /**
   * 스와이프로 끌고 있을 때 이웃 타일을 알려 준다(D68). 80px 전(strong=false)에는 흐린 테두리, 넘기면(strong=true) 진한 테두리.
   * 색만으로 알리지 않는다: 같은 순간 목록 옆 알약과 아래 스테퍼도 함께 바뀐다. 테두리 색만 바꿔서 타일 크기는 그대로다.
   */
  dragHint?: { tier: number | null; strong: boolean } | null;
  /** 칩의 이동 주소. 필터를 싣고 가려고 부모가 바꾼다(D99). 기본은 필터 없는 폴더 주소 */
  hrefFor?: (tier: number | null) => string;
  /** 칩을 눌렀을 때(이동 직전) 부모가 할 일: 필터를 싣고 옮긴다는 표시 등 */
  onLinkClick?: () => void;
}) {
  const t = useTranslations();
  const currentRef = useRef<HTMLAnchorElement>(null);
  const stripRef = useRef<HTMLUListElement>(null);
  const index = groups.findIndex((g) => g.tier === currentTier);

  // 칩 띠가 가로로 길어서(약 20개) 지금 칩이 화면 밖일 수 있다. 가운데로 맞춘다.
  // 칩 띠(ul)의 가로 스크롤만 직접 옮긴다. scrollIntoView는 페이지의 세로 스크롤까지 움직여서(칩이 화면 위로 지나가 있으면 끌어올린다),
  // 이웃 이동 뒤 목록 머리로 맞춘 스크롤(D68)을 되돌려 버린다. 그래서 쓰지 않는다. jsdom(테스트)에서는 위치가 모두 0이라 아무 일도 없다.
  useEffect(() => {
    const chip = currentRef.current;
    const strip = chip?.closest("ul");
    if (!chip || !strip) return;
    const c = chip.getBoundingClientRect();
    const s = strip.getBoundingClientRect();
    strip.scrollLeft += c.left + c.width / 2 - (s.left + s.width / 2);
  }, [currentTier]);

  // 더 스크롤할 칩이 남은 쪽만 흐리게 한다(모양은 globals.css의 .tier-strip).
  // state로 두면 스크롤할 때마다 칩 전체를 다시 그리므로, 값이 바뀔 때만 속성을 직접 쓴다.
  // 가운데 맞춤 다음에 와야 한다: 맞춘 뒤의 위치로 첫 값을 잰다.
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    let frame: number | null = null;
    const update = () => {
      frame = null;
      const end = strip.scrollWidth - strip.clientWidth;
      // 1px 여유: 화면 배율에 따라 scrollLeft가 소수라 끝에서도 딱 맞지 않는다
      strip.toggleAttribute("data-more-left", strip.scrollLeft > 1);
      strip.toggleAttribute("data-more-right", strip.scrollLeft < end - 1);
    };
    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(update); // 한 프레임에 한 번만 잰다
    };
    // Tab으로 간 칩이 흐린 자리에 걸리면 안쪽으로 옮긴다.
    // Chrome은 칩이 이미 띠 안에 보이면 scroll-padding이 있어도 스크롤하지 않아서 직접 맞춘다.
    const onFocus = (event: FocusEvent) => {
      const chip = event.target;
      if (!(chip instanceof HTMLElement) || !chip.matches(":focus-visible")) return;
      const c = chip.getBoundingClientRect();
      const s = strip.getBoundingClientRect();
      if (c.left < s.left + FADE_PX) strip.scrollLeft += c.left - (s.left + FADE_PX);
      else if (c.right > s.right - FADE_PX) strip.scrollLeft += c.right - (s.right - FADE_PX);
    };
    update();
    strip.addEventListener("focusin", onFocus);
    strip.addEventListener("scroll", schedule, { passive: true });
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
    observer?.observe(strip);
    return () => {
      strip.removeEventListener("focusin", onFocus);
      strip.removeEventListener("scroll", schedule);
      observer?.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [groups, currentTier]);

  if (index < 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-2">
      <nav aria-label={t("Table.tierList")}>
        <ul ref={stripRef} className="tier-strip flex gap-1.5 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible">
          {[...groups].reverse().map((g) => {
            const here = g.tier === currentTier;
            const done = g.total > 0 && g.recorded >= g.total;
            const stage = here ? null : lowestFullStage(g);
            const hinted = dragHint !== null && !here && g.tier === dragHint.tier;
            return (
              <li key={tierParam(g.tier)} className="shrink-0" data-done={done ? "true" : undefined}>
                <Link
                  ref={here ? currentRef : undefined}
                  href={hrefFor(g.tier)}
                  replace
                  onClick={onLinkClick}
                  aria-current={here ? "page" : undefined}
                  data-drag-hint={hinted ? (dragHint.strong ? "strong" : "weak") : undefined}
                  // 지금 난이도는 배경으로 강조하고, 전곡 S 이상은 가장 낮은 단계의 글자색이다(타일과 같은 규칙, 숫자 n/n이 같이 있어 색만으로 구분하지 않는다)
                  className={`flex min-w-[3.25rem] flex-col items-center rounded-xl border px-2 py-1 ${
                    here
                      ? "border-transparent bg-chip-on-bg text-chip-on-fg"
                      : hinted
                        ? `${dragHint.strong ? "border-chip-on-bg" : "border-fg-faint"} hover:bg-table-head`
                        : "border-ctl hover:bg-table-head"
                  }`}
                >
                  <span data-stage={stage ?? undefined} className={`font-num text-sm font-bold ${here ? "" : stage ? "stage-text" : "text-fg"}`}>{formatTier(g.tier, t)}</span>
                  <span className={`font-num text-[10px] ${here ? "" : "text-fg-dim"}`}>
                    {g.recorded}/{g.total}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
