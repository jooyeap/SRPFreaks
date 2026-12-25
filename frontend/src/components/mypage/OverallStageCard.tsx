import { StageCells } from "@/components/mypage/StageCells";
import { StageBar } from "@/components/table/StageBar";
import type { OverallStages } from "@/lib/my-page";
import { useTranslations } from "next-intl";

function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

/**
 * 전체 달성 현황: 전체 채보 중 내 기록이 EXC / FC / SS / S+ / S / S 미만으로 얼마나 있는지 막대와 6칸 한 줄로 보여 준다.
 * 홈의 서열표 진행도와 같은 막대·색을 쓴다(색 값은 globals.css). 막대는 장식이고 같은 숫자가 글자로 있다.
 * 제목은 탭 바로 아래라 화면 읽기용으로만 둔다(2026-12-25, 시안 stats-3 B안).
 */
export function OverallStageCard({ stages }: { stages: OverallStages }) {
  const t = useTranslations("MyPage");
  return (
    <section aria-label={t("overallTitle")} className="rounded-2xl border border-line bg-card px-4 py-3.5">
      <h2 className="sr-only">{t("overallTitle")}</h2>
      <p className="flex items-baseline gap-2 text-[13px] text-fg-sub">
        {t.rich("overallCount", {
          n: (c) => <span className="font-num text-[26px] font-bold leading-none text-fg">{c}</span>,
          recorded: stages.recorded,
          total: stages.total,
        })}
        <span className="ml-auto font-num text-[15px] font-bold text-fg">{percent(stages.recorded, stages.total)}%</span>
      </p>
      <StageBar counts={stages} total={stages.total} className="stage-track mb-2.5 mt-[11px] h-2" motionKey="mypage-overall-stage" />
      <StageCells counts={stages} />
    </section>
  );
}
