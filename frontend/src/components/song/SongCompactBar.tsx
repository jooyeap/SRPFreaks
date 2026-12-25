"use client";

import type { ReactNode } from "react";
import { SongJacket } from "@/components/SongJacket";
import type { SongChartResponse } from "@/lib/api-types";
import { difficultyLabel, formatLevel, partLabel } from "@/lib/format";
import { useJackets } from "@/lib/jackets";

/** 바와 뒤로가기 버튼이 붙는 자리. 연결 끊김 안내(OfflineBanner)가 있으면 그 아래다 */
const TOP = "top-[var(--top-banner-h,0px)]";

/** 모인 바의 한 줄: 뒤로가기 버튼 자리(44px) + 재킷 + 글자. 안쪽 여백은 본문과 같은 16px */
const ROW = "flex h-14 items-center gap-[11px] px-4";

/** 채보 한 줄: `Guitar · MAS 9.40` */
export function compactChartText(chart: SongChartResponse): string {
  return `${partLabel(chart.instrumentPart)} · ${difficultyLabel(chart.difficultyType)} ${formatLevel(chart.level)}`;
}

/**
 * 곡 정보가 모인 56px 바. 곡 상세(스크롤하면 모임)와 전체 순위(처음부터 고정)가 함께 쓴다.
 *
 * - `floating`: 곡 상세용. 자리를 차지하지 않고 위에 겹쳐 두며, 처음에는 투명하다.
 *   나타나고 사라지는 것은 useCollapsingHeader가 맡는다.
 *   제목은 이미 화면에 있으므로 이 바는 통째로 `aria-hidden`이고, 뒤로가기 버튼도 넣지 않는다.
 * - 기본: 전체 순위용. 본문 맨 위에 자리를 차지하고 스크롤하면 화면 위에 붙는다.
 *   이때는 이 바의 곡명이 화면의 제목(h1)이고 `back`에 뒤로가기 버튼을 넣는다.
 *
 * 이전/다음 곡 막대(z-30)와 하단 탭바(z-40)·창보다 아래, 본문보다 위(z-20)에 놓인다.
 */
export function SongCompactBar({
  songId,
  title,
  chart,
  floating = false,
  back,
}: {
  songId: number;
  title: string;
  chart: SongChartResponse | null;
  floating?: boolean;
  back?: ReactNode;
}) {
  const jackets = useJackets();
  const hidden = floating ? "opacity-0" : "";
  const jacket = jackets.visible ? (
    <div data-collapse={floating ? "bar-jacket" : undefined} className={`shrink-0 ${hidden}`}>
      <SongJacket url={jackets.urlOf(songId)} title="" className="size-10 rounded-[6px]">
        {chart ? <span data-difficulty={chart.difficultyType} className="diff-band absolute inset-x-0 bottom-0 h-[2px]" /> : null}
      </SongJacket>
    </div>
  ) : null;
  const titleClass = "truncate font-num text-base font-bold leading-[1.3] text-fg";
  const sub = chart ? (
    <p data-collapse={floating ? "bar-sub" : undefined} className={`truncate font-num text-xs leading-[1.4] text-fg-sub ${hidden}`}>
      {compactChartText(chart)}
    </p>
  ) : null;

  if (floating) {
    return (
      // 높이 0: 본문 자리를 밀지 않는다. 부모의 줄 간격(16px)도 되돌린다
      <div aria-hidden="true" data-collapse="bar" data-testid="song-compact-bar" className={`pointer-events-none sticky z-20 -mb-4 h-0 ${TOP}`}>
        <div className="absolute -inset-x-4 top-0 pt-[env(safe-area-inset-top)]">
          <div
            data-collapse="bar-bg"
            data-on="false"
            className="absolute inset-0 border-b border-transparent bg-page opacity-0 data-[on=true]:pointer-events-auto data-[on=true]:border-line"
          />
          <div className={`relative ${ROW}`}>
            <span className="-mr-px w-11 shrink-0" />
            {jacket}
            <div className="min-w-0 flex-1">
              <p data-collapse="bar-title" className={`${titleClass} opacity-0`}>
                {title}
              </p>
              {sub}
            </div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div data-testid="song-compact-bar" className={`sticky z-20 -mx-4 border-b border-line bg-page pt-[env(safe-area-inset-top)] ${TOP}`}>
      <div className={ROW}>
        {back}
        {jacket}
        <div className="min-w-0 flex-1">
          <h1 title={title} className={titleClass}>
            {title}
          </h1>
          {sub}
        </div>
      </div>
    </div>
  );
}
