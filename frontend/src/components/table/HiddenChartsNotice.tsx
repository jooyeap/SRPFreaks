import { recommendLabel } from "@/lib/chart-labels";
import type { HiddenCharts } from "@/lib/table-hidden";
import { useTranslations } from "next-intl";

/**
 * 타일 바로 위의 작은 글자 한 줄(D93 개정, 2026-12-25 재개정).
 * 예: `정렬: 쉬운 순 · 추천 하 38곡을 숨겼습니다.` + 오른쪽 끝 `모두 보기`.
 *
 * 정렬은 아이콘 버튼으로 바꾸므로 바꾼 순서를 여기 글자로 보인다(orderText).
 * 화면 읽기에도 바뀐 순서를 알리려고 status 자리는 글자가 없을 때도 남겨 둔다.
 *
 * 버튼은 44px 높이로 눌린다.
 * 그만큼 줄이 두꺼워 보이지 않게 위아래 간격을 6px씩 당긴다(-my-1.5 → 32px).
 */
export function HiddenChartsNotice({
  hidden,
  orderText = null,
  onShowAll,
}: {
  hidden: HiddenCharts | null;
  orderText?: string | null;
  onShowAll: () => void;
}) {
  return (
    <div className={hidden || orderText ? "-my-1.5 flex min-h-11 items-center justify-between gap-x-2 text-xs text-fg-sub" : "sr-only"}>
      <div className="min-w-0 break-keep">
        <span role="status">{orderText}</span>
        {hidden && orderText ? <span aria-hidden="true"> · </span> : null}
        {hidden ? <HiddenText hidden={hidden} /> : null}
      </div>
      {hidden ? <ShowAllButton onClick={onShowAll} /> : null}
    </div>
  );
}

function HiddenText({ hidden }: { hidden: HiddenCharts }) {
  const t = useTranslations();
  const { count, recommend, includesUnrated } = hidden;
  const values = recommend.map((v) => recommendLabel(v, t)).join("·");
  return (
    <span>
      {recommend.length === 0
        ? t("Table.hiddenByFilter", { count })
        : t(includesUnrated ? "Table.hiddenRecommendEtc" : "Table.hiddenRecommend", { values, count })}
    </span>
  );
}

function ShowAllButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("Table");
  return (
    <button type="button" onClick={onClick} className="min-h-11 shrink-0 whitespace-nowrap pl-1.5 font-bold text-fg underline underline-offset-4">
      {t("hiddenShowAll")}
    </button>
  );
}
