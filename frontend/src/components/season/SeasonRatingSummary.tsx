import { useTranslations } from "next-intl";
import { RatingSummaryCard } from "@/components/rating/RatingSummary";
import { formatScore } from "@/lib/format";
import { SEASON_SUMMARY_PARTS, seasonSummaryParts, type NextSeasonRatingResponse } from "@/lib/next-season";

/** 칸과 비율 막대의 색. 막대 조각과 칸 이름 앞 네모가 같은 색이다 */
const PART_COLORS = { single: "bg-split-single", other: "bg-split-other" } as const;

/**
 * 레이팅 카드의 다음 시즌 값(홈·마이페이지, D133): 총점 → 다음 티어 막대 → 두 합산의 비율 막대 → 두 칸(이름, 채운 수/정원, 합산).
 * 단일과 복합(단일)은 정원만 따로이고 여기서는 한 칸으로 더해 보인다(아래 목록은 구역별 합산 그대로).
 */
export function SeasonRatingSummary({ data }: { data: NextSeasonRatingResponse }) {
  return <RatingSummaryCard totalScore={data.next.totalScore} tier={data.next.tier} footer={<Split data={data} />} />;
}

function Split({ data }: { data: NextSeasonRatingResponse }) {
  const t = useTranslations();
  const parts = seasonSummaryParts(data.groups);
  return (
    <div className="flex flex-col gap-2">
      {/* 장식이다. 같은 값이 아래 두 칸에 글자로 있다. 0점인 쪽은 조각을 그리지 않고, 둘 다 0점이면 빈 막대다 */}
      <div aria-hidden="true" data-testid="season-split" className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-table-head">
        {parts.map((part) => (part.score > 0 ? <span key={part.key} className={`min-w-0 basis-0 ${PART_COLORS[part.key]}`} style={{ flexGrow: part.score }} /> : null))}
      </div>
      {/*
       * 칸은 두 줄(이름·곡 수 / 합산)이고 두 칸이 줄 높이를 함께 쓴다(subgrid). 좁으면 곡 수가 이름 아래로 내려가는데,
       * 한쪽만 내려가도 합산의 높이가 어긋나지 않는다.
       */}
      <dl className="grid grid-cols-2 gap-x-2">
        {parts.map((part) => (
          <div key={part.key} className="row-span-2 grid min-w-0 grid-rows-subgrid gap-y-0.5 rounded-xl bg-page p-2 sm:px-3">
            <dt className="flex flex-wrap items-baseline justify-between gap-x-1 text-[11.5px] text-fg-sub sm:text-xs">
              <span className="flex min-w-0 items-baseline gap-1">
                <span aria-hidden="true" className={`size-2 shrink-0 rounded-[2px] ${PART_COLORS[part.key]}`} />
                {t(SEASON_SUMMARY_PARTS[part.key].labelKey)}
              </span>{" "}
              <span className="font-num">
                {part.count}/{part.limit}
              </span>
            </dt>
            <dd className="font-num text-xl font-bold leading-tight text-fg">{formatScore(part.score)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
