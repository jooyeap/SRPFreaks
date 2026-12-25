import type { AchievementStage } from "@/lib/types";
import { useTranslations } from "next-intl";

const SIZE = {
  sm: "rounded px-1.5 py-px text-[11px] leading-4",
  fixed: "w-8 rounded py-px text-center text-[11px] leading-4",
  lg: "rounded-[5px] px-[7px] py-0.5 text-[13px] leading-[18px]",
  xl: "rounded-md px-2 py-0.5 text-[15px] leading-5",
} as const;

/**
 * 달성 단계 표시. 색만으로 구분하지 않도록 항상 글자(C/B/A/S/SS/FC/EXC)를 같이 쓴다 (DESIGN-UI 1장).
 * 색은 data-stage에 따라 globals.css가 정한다. 컴포넌트에는 색 값이 없다.
 *
 * `size`는 곡 상세와 기록 창에서만 쓴다. 다른 화면은 기본값(sm) 그대로다.
 * - `fixed`: 줄마다 칩 폭이 같아 열이 맞는다(곡별 순위, 라이벌 기록).
 * - `lg`: 내 기록의 큰 달성률 옆에 두는 조금 큰 칩.
 * - `xl`: 기록 창의 36px 달성률 옆에 두는 칩.
 */
export function StageBadge({ stage, size = "sm" }: { stage: AchievementStage; size?: keyof typeof SIZE }) {
  const t = useTranslations();
  return (
    <span
      data-stage={stage}
      aria-label={t("Chart.stage", { stage })}
      className={`stage-chip inline-block shrink-0 font-num font-bold ${SIZE[size]}`}
    >
      {stage}
    </span>
  );
}
