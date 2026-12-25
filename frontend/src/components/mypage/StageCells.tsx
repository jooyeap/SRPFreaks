import type { StageCounts } from "@/components/table/StageBar";
import { chipsOf } from "@/components/table/TierGroupSection";
import { useTranslations } from "next-intl";

/**
 * 단계별 개수 6칸 한 줄(EXC · FC · SS · S+ · S · S 미만). 통계 탭의 전체 현황과 펼친 폴더가 같이 쓴다.
 * 칸 자리가 고정이라 0도 그대로 적고 흐리게 한다. 단계 이름이 글자로 있어 색만으로 구분하지 않는다.
 */
export function StageCells({ counts }: { counts: StageCounts & { total: number } }) {
  const t = useTranslations();
  return (
    <ul aria-label={t("MyPage.stageDistAria")} className="grid grid-cols-6 gap-1 text-center">
      {chipsOf(counts).map((chip) => (
        <li key={chip.key} className="flex min-w-0 flex-col">
          <span data-stage={chip.stage ?? undefined} className={`whitespace-nowrap text-[11px] font-bold leading-4 ${chip.stage ? "stage-text" : "text-fg-sub"}`}>
            {chip.stage ? chip.label : t("Progress.belowS")}
          </span>{" "}
          <span className={`font-num text-[15px] font-bold leading-5 ${chip.count === 0 ? "text-fg-dim" : "text-fg"}`}>{chip.count}</span>
        </li>
      ))}
    </ul>
  );
}
