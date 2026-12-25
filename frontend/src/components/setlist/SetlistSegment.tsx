import type { ReactNode } from "react";

/**
 * 세트리스트 화면의 두 칸 전환(`담은 곡 | 추천`, `SS 목표 | S 목표`). 서열표의 `폴더 | 속성별`과 같은 모양이다.
 * 보이는 칸은 38px이지만 누르는 칸은 44px다(안쪽 span만 3px 들여 칠한다).
 * 켜진 칸은 색과 함께 굵은 글씨로도 보이고 aria-pressed가 있다.
 */
export function SetlistSegment<T extends string>({
  label,
  items,
  value,
  onChange,
  className = "",
}: {
  label: string;
  items: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`grid min-w-0 grid-cols-2 rounded-xl bg-table-head ring-1 ring-inset ring-line ${className}`}>
      {items.map((item) => {
        const on = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(item.value)}
            className="motion-press group flex min-h-11 min-w-0 items-stretch rounded-xl p-[3px] text-[13px] max-[359px]:text-xs"
          >
            <span
              className={`flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-[9px] px-1 ${
                on ? "bg-chip-on-bg font-bold text-chip-on-fg" : "text-fg-sub group-hover:bg-card"
              }`}
            >
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
