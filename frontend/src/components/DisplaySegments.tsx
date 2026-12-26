"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { applyTheme, useCurrentTheme } from "@/components/ThemeToggle";
import { LOCALES, saveLocale, type Locale } from "@/i18n/config";
import type { Theme } from "@/lib/theme";

const THEMES: readonly Theme[] = ["light", "dark"];

// 바깥 상자에 overflow-hidden을 쓰면 before로 넓힌 눌리는 영역이 잘린다.
// 그래서 둥근 모서리는 양끝 버튼이 직접 가진다.
const SEGMENT_BASE =
  "relative flex h-full flex-1 items-center justify-center whitespace-nowrap px-1 before:absolute before:inset-x-0 before:content-['']";

/**
 * 쓰는 곳마다 다른 겉모습.
 *  - strip: 더보기 시트의 설정 띠. 카드 없이 버튼만 둔다. 라벨은 보이지 않고 읽는 이름으로만 남는다.
 *  - card: 설정 화면의 두 칸 카드. 라벨이 보인다.
 * 버튼은 둘 다 보이는 높이 40px, 눌리는 영역 44px이다.
 */
const VARIANTS = {
  strip: {
    root: "min-w-0",
    label: null,
    box: "flex h-10 rounded-[11px] border border-ctl",
    segment: "text-[13px] before:-inset-y-[3px] first:rounded-l-[10px] last:rounded-r-[10px]",
    idle: "font-medium text-fg hover:bg-table-head",
  },
  card: {
    root: "min-w-0 rounded-2xl border border-line bg-card p-3",
    label: "pb-2 text-xs leading-4 text-fg-sub",
    box: "flex h-10 rounded-[11px] border border-ctl",
    segment: "text-[13px] before:-inset-y-[3px] first:rounded-l-[10px] last:rounded-r-[10px]",
    idle: "font-medium text-fg hover:bg-table-head",
  },
} as const;

type Variant = keyof typeof VARIANTS;

/** 분할 버튼 묶음. 현재 값은 채워진 배경 + aria-pressed로 알려 색만으로 구분하지 않는다(글자도 그대로 보인다). */
function Segments<T extends string>({
  variant,
  label,
  options,
  selected,
  onChoose,
}: {
  variant: Variant;
  label: string;
  options: readonly { value: T; text: string; lang?: string }[];
  selected: T | null;
  onChoose: (next: T) => void;
}) {
  const style = VARIANTS[variant];
  return (
    <div role="group" aria-label={label} className={style.root}>
      {style.label ? <div className={style.label}>{label}</div> : null}
      <div className={style.box}>
        {options.map(({ value, text, lang }) => (
          <button
            key={value}
            type="button"
            lang={lang}
            aria-pressed={selected === value}
            onClick={() => onChoose(value)}
            className={`${SEGMENT_BASE} ${style.segment} ${
              selected === value ? "bg-chip-on-bg font-bold text-chip-on-fg" : style.idle
            }`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** [화면 테마: 라이트 | 다크]. 누르는 즉시 적용·저장된다(ThemeToggle의 applyTheme). */
export function ThemeSegments({ variant }: { variant: Variant }) {
  const t = useTranslations("Nav");
  const tc = useTranslations("Common");
  const theme = useCurrentTheme();
  return (
    <Segments
      variant={variant}
      label={t("theme")}
      options={THEMES.map((value) => ({ value, text: tc(value === "light" ? "themeLight" : "themeDark") }))}
      selected={theme}
      onChoose={applyTheme}
    />
  );
}

/** [언어: 한국어 | 日本語]. LocaleSwitcher와 같은 saveLocale + router.refresh()를 쓴다. */
export function LocaleSegments({ variant }: { variant: Variant }) {
  const t = useTranslations("Nav");
  const tl = useTranslations("Locale");
  const locale = useLocale() as Locale;
  const router = useRouter();

  function chooseLocale(next: Locale) {
    if (next === locale) {
      return;
    }
    saveLocale(next);
    router.refresh();
  }

  return (
    <Segments
      variant={variant}
      label={t("language")}
      options={LOCALES.map((value) => ({ value, text: tl(value), lang: value }))}
      selected={locale}
      onChoose={chooseLocale}
    />
  );
}
