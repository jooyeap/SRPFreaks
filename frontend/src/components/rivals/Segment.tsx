import { TierChip as SharedTierChip } from "@/components/rating/TierChip";
import type { PlayerTierResponse } from "@/lib/api-types";

/** 둘 중 하나만 고르는 작은 전환(레이팅 목록 / 곡별 승패 같은). 선택은 굵은 글씨·테두리로도 보인다. */
export function Segment<T extends string>({ label, items, value, onChange, nowrap = false, tall = false, fit = false }: {
  label: string;
  items: readonly { value: T; text: string }[];
  value: T;
  onChange: (value: T) => void;
  /** true면 칸 글자를 줄바꿈하지 않고 좌우 여백을 줄여 좁은 폭(360px)에서도 한 줄에 넣는다(곡별 승패 탭). */
  nowrap?: boolean;
  /** true면 칸 높이가 44px 이상이다(라이벌 비교 화면). 다른 화면의 칸 높이는 그대로 둔다. */
  tall?: boolean;
  /**
   * true면 글자 크기는 그대로 두고 칸 폭을 글자 길이에 맞춘다.
   * 똑같이 나누면 일본어 `レーティング一覧`가 360px에서 두 줄이 되기 때문이다.
   */
  fit?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-xl border border-line bg-table-head p-1">
      {items.map((item) => {
        const on = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(item.value)}
            className={`${tall ? "min-h-11" : "min-h-10"} rounded-lg ${nowrap ? "flex-auto whitespace-nowrap px-0.5 text-xs" : fit ? "flex-auto whitespace-nowrap px-1 text-sm" : "flex-1 px-2 text-sm"} ${on ? "bg-card font-bold text-fg shadow-sm ring-1 ring-chip-line" : "text-fg-sub hover:text-fg"}`}
          >
            {item.text}
          </button>
        );
      })}
    </div>
  );
}

/** 작은 티어 칩. 디자인은 공용 TierChip 하나다(D95). 관리자 대시보드가 이 이름으로 가져다 쓴다. */
export function TierChip({ tier }: { tier: PlayerTierResponse }) {
  return <SharedTierChip tier={tier} />;
}
