import Link from "next/link";
import { ChartBadge } from "@/components/table/Badges";
import { StageRatePill } from "@/components/table/StageRatePill";
import type { ChartRowResponse } from "@/lib/api-types";
import { songListDetailHref } from "@/lib/song-list";
import { SongJacket } from "@/components/SongJacket";
import { STAGE_EDGE_CLIP, StageEdgeBar } from "@/components/StageEdgeBar";
import { useJackets } from "@/lib/jackets";
import { stagger } from "@/lib/motion";
import { useTranslations } from "next-intl";

/**
 * 데스크톱 열(2026-11-01, 서열표 표와 같은 규칙): 곡명(재킷 40px) · 채보 알약 190 · `[랭크 | 달성률]` 알약 72.
 * 모든 행이 같은 열 너비를 써서 줄마다 위치가 맞는다. 열 머리글(ChartList)도 같은 값을 쓴다.
 */
export const ROW_COLUMNS = "md:grid-cols-[minmax(0,1fr)_190px_72px]";
const ROW_GRID = `md:grid ${ROW_COLUMNS} md:items-center md:gap-x-3`;

/**
 * 곡 목록의 채보 한 줄 (모바일·데스크톱 공용, 폭에 따라 배치만 바뀐다).
 * 모바일: 왼쪽에 곡명 / `Guitar | MAS 9.99` 알약, 오른쪽에 `[단계 | 달성률]` 알약 하나(서열표 줄과 같은 모양, 2026-12-20).
 * 데스크톱: 곡명 · 채보 · `[단계 | 달성률]` 알약이 한 줄에 정렬된다. 버전은 행에 보이지 않고 필터로만 쓴다.
 * 알약은 모바일·데스크톱이 같은 요소 하나다(`size="compactBelowMd"`: 모바일만 24px·12px·600·최소 84px로 키우고 md 이상은 지금 모양).
 * 두 번 그리지 않으므로 화면 읽기에서 달성 단계가 중복되지 않는다. 알약은 기록이 없어도 `[– | –]`로 자리를 남겨 알약 위치가 줄마다 같다.
 * 알약의 파트 칸은 최소 폭이 있어 Guitar/Bass가 섞여도 오른쪽 칸 시작 위치가 같다(ChartBadge).
 * href: 곡 상세 주소를 바꿀 때 쓴다(기본은 곡 목록에서 들어간 상세). 마이페이지 서열표 난이도 목록은 서열표 상세로 보낸다.
 * 전체 곡 목록에는 속성을 보이지 않는다 (DESIGN-UI 9장). 기록이 있으면 서열표와 같은 왼쪽 막대·배경 틴트를 준다.
 *
 * md:contents — 모바일의 묶음(div, p)을 데스크톱에서는 없는 것처럼 풀어서 자식들이 위 격자의 칸이 되게 한다.
 * 그러면 칸 순서가 DOM 순서(곡명, 채보 알약, 단계·달성률 알약)가 되므로 md:order-*로 데스크톱 순서만 따로 정한다.
 */
/**
 * index: 목록 안 번호(0부터). 처음 8줄만 차례로 나타난다(lib/motion.ts)
 * noRecord: 기록 없는 줄의 오른쪽 칸. `pill`은 `– | –` 알약, `text`는 `기록 없음` 글자(곡 목록), `hidden`은 비움(비로그인 곡 목록).
 */
export function ChartRow({
  row,
  href,
  index,
  noRecord = "pill",
}: {
  row: ChartRowResponse;
  href?: string;
  index?: number;
  noRecord?: "pill" | "text" | "hidden";
}) {
  const t = useTranslations();
  const s = stagger(index);
  const stage = row.mine?.stage ?? null;
  const jackets = useJackets();
  const jacketUrl = jackets.urlOf(row.songId);
  return (
    <li
      data-stage={stage ?? undefined}
      style={s.style}
      className={`${s.className} relative ${STAGE_EDGE_CLIP} flex min-h-14 items-center gap-3 border-t border-row-line py-2 ${jackets.visible ? "pl-3 md:pl-4" : "pl-4"} pr-3 first:border-t-0 md:h-14 md:min-h-0 md:py-0 ${ROW_GRID} ${
        stage ? "stage-tint" : ""
      }`}
    >
      {stage ? <StageEdgeBar /> : null}
      {/* 재킷(D54): 모바일은 줄 가운데 44px 둥근 썸네일, 데스크톱은 곡명 앞 40px 둥근 칸(서열표 표와 같다) */}
      {jackets.visible ? <SongJacket url={jacketUrl} title={row.title} className="size-11 rounded-lg md:hidden" /> : null}
      {/* w-0 + flex-1: 폴더 펼침 칸(.motion-collapse, 열 크기 auto)이 긴 곡명의 글자 폭만큼 넓어져 알약이 화면 밖으로 밀리는 것을 막는다(곡명 truncate는 이 폭 안에서 동작) */}
      <div className="w-0 min-w-0 flex-1 md:contents">
        <Link
          href={href ?? songListDetailHref(row)}
          className={`flex min-w-0 items-center gap-2 md:gap-2.5 ${jackets.visible ? "text-[13px] md:text-sm" : "text-sm"} hover:underline md:order-1 ${stage === "EXC" || stage === "FC" ? "stage-name" : "text-fg"}`}
        >
          {jackets.visible ? <SongJacket url={jacketUrl} title={row.title} className="hidden size-10 rounded-lg md:block" /> : null}
          <span className="truncate">{row.title}</span>
        </Link>
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 md:contents">
          <span className="md:order-2">
            <ChartBadge part={row.part} difficulty={row.difficulty} level={row.level} />
          </span>
        </p>
      </div>
      {/* 줄 오른쪽 `[단계 | 달성률]` 알약. shrink-0이라 곡명이 길어도 곡명만 줄어든다(truncate) */}
      <span className="shrink-0 md:order-3">
        {stage || noRecord === "pill" ? (
          <StageRatePill stage={stage} rate={row.mine?.rate} size="compactBelowMd" />
        ) : noRecord === "text" ? (
          <span className="block text-right text-xs text-fg-dim">{t("Progress.noRecord")}</span>
        ) : null}
      </span>
    </li>
  );
}
