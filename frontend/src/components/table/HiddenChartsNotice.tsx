import { recommendLabel } from "@/lib/chart-labels";
import type { HiddenCharts } from "@/lib/table-hidden";
import { useTranslations } from "next-intl";

/**
 * 필터가 숨긴 채보를 알리는 작은 글자 한 줄(D93 개정, 2026-12-24).
 * 예: `추천 하 38곡을 숨겼습니다.` + `모두 보기`.
 *
 * 버튼은 44px 높이로 눌린다.
 * 그만큼 줄이 두꺼워 보이지 않게 위아래 간격을 8px씩 당긴다(-my-2).
 */
export function HiddenChartsNotice({ hidden, onShowAll }: { hidden: HiddenCharts; onShowAll: () => void }) {
  const t = useTranslations();
  const { count, recommend, includesUnrated } = hidden;
  const values = recommend.map((v) => recommendLabel(v, t)).join("·");
  const text =
    recommend.length === 0
      ? t("Table.hiddenByFilter", { count })
      : t(includesUnrated ? "Table.hiddenRecommendEtc" : "Table.hiddenRecommend", { values, count });
  return (
    <div className="-my-2 flex flex-wrap items-center gap-x-1 text-xs text-fg-sub">
      <p className="break-keep">{text}</p>
      <button type="button" onClick={onShowAll} className="min-h-11 whitespace-nowrap px-1.5 font-bold text-fg underline underline-offset-4">
        {t("Table.hiddenShowAll")}
      </button>
    </div>
  );
}
