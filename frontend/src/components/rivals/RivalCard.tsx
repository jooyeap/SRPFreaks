import Link from "next/link";
import { TierChip } from "@/components/rating/TierChip";
import { RivalTopSongs } from "@/components/rivals/RivalTopSongs";
import type { PlayerTierResponse, RivalCounts, RivalResponse } from "@/lib/api-types";
import { formatScore } from "@/lib/format";
import { formatScoreDiff, myScoreDiff } from "@/lib/rivals";
import { useTranslations } from "next-intl";

const DIFF_TONE = { up: "text-done-text", down: "text-weak-text", even: "text-fg-sub" } as const;

/**
 * 내 라이벌 카드 (2026-12-25, 시안 rival-final C안). 누르면 비교 화면으로 간다.
 *
 * 윗줄 이름 · `서로` · 티어, 왼쪽 총점과 나와의 차이 · 승무패 막대와 숫자, 오른쪽 상대 상위 곡 3개.
 * 차이는 비교 화면의 `총점 차`와 같은 `내 점수 − 상대 점수`다(D56): 앞이면 +(초록), 뒤면 −(주황).
 * `상대만` 곡 수와 상위 곡 점수는 비교 화면(곡별 승패·레이팅 목록)에 있어 여기서는 뺐다.
 */
export function RivalCard({ rival, tier, counts }: { rival: RivalResponse; tier: PlayerTierResponse; counts: RivalCounts }) {
  const t = useTranslations("Rival");
  const diff = formatScoreDiff(myScoreDiff(rival.scoreDiff));
  return (
    <Link
      href={`/players/${rival.userId}/compare`}
      className="motion-press block h-full rounded-2xl border border-line bg-card px-3.5 pb-2.5 pt-3 hover:bg-table-head"
    >
      <span className="flex items-center gap-2">
        <b className="min-w-0 truncate text-[15px] text-fg">{rival.nickname}</b>
        {rival.mutual ? <MutualChip /> : null}
        <span className="ml-auto shrink-0">
          <TierChip tier={tier} />
        </span>
      </span>
      <span className="mt-2 flex items-end gap-3.5">
        <span className="min-w-0 flex-1">
          <span className="mb-2 flex flex-wrap items-baseline gap-x-2 whitespace-nowrap font-num font-bold">
            <span className="text-[15px] text-fg">
              <span className="sr-only">{t("totalScore")} </span>
              {formatScore(rival.totalScore)}
            </span>{" "}
            {diff ? (
              <span className={`text-[13px] ${DIFF_TONE[diff.sign]}`}>
                <span className="sr-only">{t("totalDiff")} </span>
                {diff.text}
              </span>
            ) : null}
          </span>
          <WinLossBar counts={counts} />
          <span className="mt-[5px] flex justify-between gap-1 whitespace-nowrap text-xs">
            <span className="font-bold text-done-text">{t.rich("cardWin", { n: (c) => <span className="font-num">{c}</span>, count: counts.win })}</span>{" "}
            <span className="text-fg-sub">{t.rich("cardTie", { n: (c) => <span className="font-num">{c}</span>, count: counts.tie })}</span>{" "}
            <span className="font-bold text-danger">{t.rich("cardLose", { n: (c) => <span className="font-num">{c}</span>, count: counts.lose })}</span>
          </span>
        </span>
        <RivalTopSongs songs={rival.topSongs} />
      </span>
    </Link>
  );
}

/** `서로 라이벌` 칩. 좁은 줄에서는 `서로`만 보이고 화면 읽기에는 전체 이름으로 읽힌다 */
export function MutualChip() {
  const t = useTranslations("Rival");
  return (
    <span className="shrink-0 whitespace-nowrap rounded-full border border-ctl px-[7px] text-[11px] leading-[18px] text-fg-sub">
      <span aria-hidden="true">{t("mutualShort")}</span>
      <span className="sr-only">{t("mutualChip")}</span>
    </span>
  );
}

/**
 * 승·무·패 비율 막대(왼쪽부터). 같은 값이 바로 아래에 글자로 있어 장식이다.
 * 칸 사이를 2px 띄워 색을 구분하지 못해도 경계가 보인다. 겹치는 기록이 없으면(0승 0무 0패) 빈 막대다.
 */
function WinLossBar({ counts }: { counts: RivalCounts }) {
  const parts = [
    { key: "win", count: counts.win, color: "bg-done-text" },
    { key: "tie", count: counts.tie, color: "bg-chip-line" },
    { key: "lose", count: counts.lose, color: "bg-danger" },
  ].filter((part) => part.count > 0);
  return (
    <span aria-hidden="true" data-testid="rival-wl-bar" className={`flex h-[7px] gap-0.5 overflow-hidden rounded-full ${parts.length === 0 ? "stage-track" : ""}`}>
      {parts.map((part) => (
        <span key={part.key} data-result={part.key} className={part.color} style={{ flex: `${part.count} 1 0%`, minWidth: 2 }} />
      ))}
    </span>
  );
}
