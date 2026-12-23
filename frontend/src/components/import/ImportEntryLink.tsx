import Link from "next/link";
import { useTranslations } from "next-intl";

/**
 * 최근 플레이 가져오기(/import)로 바로 가는 안내 카드. 홈과 마이페이지에서 같이 쓴다.
 * 눈에 띄되 레이팅 등 주요 칸을 밀어내지 않도록 한 줄 요약 + 이동 링크만 둔다.
 *
 * compact: 설명 없이 제목과 화살표만 있는 한 줄(높이 44px 이상)이다.
 * 마이페이지에서 레이팅 탭을 첫 화면 위쪽으로 올리려고 쓴다(D112 개정, 2026-12-24).
 */
export function ImportEntryLink({ compact = false }: { compact?: boolean }) {
  const t = useTranslations();
  if (compact) {
    return (
      <Link
        href="/import"
        className="motion-press flex min-h-11 items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 text-sm font-bold text-fg hover:bg-table-head"
      >
        <span className="min-w-0 break-keep">{t("Import.title")}</span>
        <span aria-hidden="true" className="shrink-0">→</span>
      </Link>
    );
  }
  return (
    <Link
      href="/import"
      className="motion-press flex items-center justify-between gap-3 rounded-2xl border border-ctl bg-card p-4 hover:bg-table-head"
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-bold text-fg">{t("Import.title")}</span>
        <span className="break-keep text-xs text-fg-sub">{t("Import.entryLead")}</span>
      </span>
      <span aria-hidden="true" className="shrink-0 text-sm font-bold text-fg">→</span>
    </Link>
  );
}
