import type { AchievementStage } from "@/lib/types";
import { formatRate } from "@/lib/format";
import { useTranslations } from "next-intl";

/**
 * `[S | 92.93]` 랭크·달성률 알약(서열표 모바일 줄, 곡 상세의 같은 난이도 곡). 폭 72px 고정(왼쪽 랭크 칸 28px).
 * 두 칸 모두 글자를 가운데 맞춘다(2026-11-01): 오른쪽 정렬이면 `MAX`처럼 짧은 값이 오른쪽으로 쏠려 보였다. 두 칸 사이에는 얇은 구분선을 둔다.
 * 랭크 칸 색은 StageBadge와 같은 .stage-chip, 달성률 색은 .stage-text. 글자를 항상 적어 색만으로 전달하지 않는다.
 * 달성률 색은 알약이 스스로 정한다(2026-12-27).
 * 바깥 줄에 data-stage가 없는 화면에서도 숫자가 단계 색이 되게 숫자 칸에 직접 붙인다.
 * 기록이 없으면(stage가 null) 알약 대신 `기록 없음` 글자다(NoRecordText).
 * `align="end"`(레이팅 카드만, 2026-11-02): 달성률을 오른쪽 끝에 맞추고 안쪽 여백을 4px로 둬서 위 점수 숫자(같은 4px 여백)와 오른쪽 끝이 한 선에 온다.
 * 세로 맞춤(D104): 알약은 `leading-[18px]`인데 달성률 칸은 `text-xs`(줄 높이 16px)라 숫자가 위로 쏠렸다. 두 칸 모두 줄 높이를 18px로 명시해 숫자·랭크 글자의 위아래 여백을 같게 한다.
 * 숫자 폭은 tabular-nums로 고정한다. 기본(center)은 다른 화면 그대로다.
 * `size`(곡 목록 모바일 줄, 2026-12-20): `default`는 위 모양 그대로(서열표·마이페이지 등 다른 화면).
 * `compact` = 높이 24px · 글자 12px · 굵기 600(알약에서 두 칸이 이어받는다) · 최소 폭 84px, 랭크 칸 최소 폭 32px·좌우 패딩 5px.
 * `compactBelowMd` = 모바일(md 미만)만 compact, md 이상은 default와 같다. 곡 목록 줄이 알약 하나를 두 화면에 같이 쓰려고 쓴다
 * (모바일·데스크톱용을 따로 그리면 화면 읽기에 달성 단계가 두 번 읽힌다). Tailwind는 클래스를 글자 그대로 찾으므로 표에 완성된 문자열로 둔다.
 */
export type StageRatePillSize = "default" | "compact" | "compactBelowMd";

const PILL_SIZE: Record<StageRatePillSize, { box: string; stage: string; rate: string }> = {
  default: {
    box: "w-[72px] text-[11px] font-bold leading-[18px]",
    stage: "w-7 leading-[18px]",
    rate: "text-xs leading-[18px]",
  },
  compact: {
    box: "h-6 min-w-[84px] text-xs font-semibold leading-6",
    stage: "min-w-8 px-[5px] leading-6",
    rate: "px-1 text-xs leading-6",
  },
  compactBelowMd: {
    box: "h-6 min-w-[84px] text-xs font-semibold leading-6 md:h-auto md:min-w-0 md:w-[72px] md:text-[11px] md:font-bold md:leading-[18px]",
    stage: "min-w-8 px-[5px] leading-6 md:w-7 md:min-w-0 md:px-0 md:leading-[18px]",
    rate: "px-1 text-xs leading-6 md:px-0 md:leading-[18px]",
  },
};

export function StageRatePill({
  stage,
  rate,
  align = "center",
  size = "default",
}: {
  stage: AchievementStage | null;
  rate: number | null | undefined;
  align?: "center" | "end";
  size?: StageRatePillSize;
}) {
  const t = useTranslations();
  const z = PILL_SIZE[size];
  if (stage === null) {
    return <NoRecordText />;
  }
  return (
    <span className={`inline-flex shrink-0 overflow-hidden rounded font-num ${z.box}`}>
      <span data-stage={stage} aria-label={t("Chart.stage", { stage })} className={`stage-chip shrink-0 text-center ${z.stage}`}>
        {stage}
      </span>
      <span className="w-px shrink-0 bg-row-line" aria-hidden="true" />
      <span data-stage={stage} className={`stage-text flex-1 bg-table-head tabular-nums ${z.rate} ${align === "end" ? "pr-1 text-right" : "text-center"}`}>
        {formatRate(rate)}
      </span>
    </span>
  );
}

/**
 * 내 기록이 없다는 글자(2026-12-27).
 * `– | –` 알약, `–`, `없음`으로 화면마다 달랐던 표시를 이 글자 하나로 모았다.
 * 표의 칸 안에서도 알약의 오른쪽 끝과 맞도록 오른쪽 정렬이다.
 */
export function NoRecordText() {
  const t = useTranslations("Progress");
  return <span className="block shrink-0 whitespace-nowrap text-right text-xs text-fg-dim">{t("noRecord")}</span>;
}
