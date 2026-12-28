"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { LoginLink } from "@/components/LoginLink";
import { isActivePath } from "@/components/DesktopNav";
import { AdminMenuIcon } from "@/components/admin/AdminMenuIcon";
import { MoreSettingsStrip } from "@/components/MoreSettingsStrip";
import { NavIcon } from "@/components/NavIcon";
import { canSeeAdminMenu, visibleTestFeatures } from "@/lib/admin";
import { MORE_ITEMS, MORE_PRIMARY_ITEM, MORE_SETTINGS_ITEM, SONG_PATHS, TAB_ITEMS, moreColumns } from "@/lib/nav";
import { useSongHomeHref } from "@/lib/song-tab";
import { useHistoryClose } from "@/lib/use-history-close";
import { EXIT_SHEET_MS, useExitPresence } from "@/lib/use-exit-presence";

const TAB_CLASS = "flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px]";

// 머리줄의 로그인·로그아웃. 글자는 작아도 누르는 영역은 44px이다.
const ACCOUNT_CLASS = "flex min-h-11 min-w-11 items-center justify-center px-2 text-[13px] text-fg-sub hover:text-fg";

// 시트 안에서 지금 보고 있는 화면의 표시. 색만으로 알리지 않도록 굵은 글자와 밑줄을 쓴다.
const CURRENT_CLASS = "font-bold underline decoration-2 underline-offset-4";

/**
 * lg(1024px) 미만 화면 하단에 고정되는 탭바(홈 · 곡 · 마이 · 더보기). 예전 헤더의 ☰ 메뉴는 이 `더보기`로 합쳤다. lg 이상은 헤더의 가로 메뉴(DesktopNav)가 있어 숨긴다.
 * `더보기`는 링크가 아니라 버튼이다. 누르면 탭바 위로 시트가 열린다.
 * 시트 순서: 머리줄(로그인/로그아웃, 설정) → 가져오기 큰 버튼 → 둥근 아이콘 줄(lib/nav.ts의 MORE_ITEMS) → 설정 띠 → 고지 문구.
 * 높이는 56px + 아이폰 하단 안전 영역이고, 같은 값을 CSS 변수 `--tabbar-h`(globals.css)로 두어
 * 본문 아래 여백·맨 위로 버튼·곡 검색 버튼·토스트가 탭바에 가려지지 않게 한다.
 * 현재 화면은 굵은 글자 + 진한 색 + aria-current로 알린다(색만으로 구분하지 않는다).
 * z-40: ☰ 슬라이드 메뉴(z-50)보다 아래, 일반 화면보다 위. 모달(dialog)은 top layer라 항상 탭바 위에 뜬다.
 */
export function MobileTabBar() {
  const t = useTranslations("Nav");
  const tAll = useTranslations();
  const tc = useTranslations("Common");
  const pathname = usePathname();
  const songHref = useSongHomeHref();
  const { status, user, logout } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const showAdmin = status === "authenticated" && canSeeAdminMenu(user?.role);
  const moreItems = MORE_ITEMS.filter((item) => !item.adminOnly || showAdmin);
  const testFeatures = visibleTestFeatures(user);
  const currentOf = (href: string) => (isActivePath(pathname, href) ? ("page" as const) : undefined);
  // 더보기 시트가 열려 있을 때 뒤로 가기를 누르면 시트만 닫힌다. 시트 안·탭바 링크로 이동할 때는 링크 클릭을 감지해 history를 되돌리지 않는다(lib/history-layers.ts)
  useHistoryClose(moreOpen, () => setMoreOpen(false));
  // 닫힘 모션(D82, 모션 PR 4): 시트가 아래로 내려가는 동안(240ms)만 남긴다. 닫는 중에는 눌림을 받지 않는다(pointer-events-none)
  const exit = useExitPresence(moreOpen, { ms: EXIT_SHEET_MS });
  const closingAttr = exit.closing ? "true" : undefined;

  // Esc로 닫는다. 화면을 이동하면(pathname 변경) 시트 안 링크 클릭 핸들러가 닫아 준다.
  useEffect(() => {
    if (!moreOpen) {
      return;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMoreOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [moreOpen]);

  // 선택 지시선 자리: 탭 칸은 모두 같은 폭(flex-1)이라 칸 번호만 알면 translateX(번호 × 100%)로 옮길 수 있다. 더보기가 열려 있으면 마지막 칸, 선택이 없으면 -1(투명).
  const itemCount = TAB_ITEMS.length + 1;
  const activeIndex = moreOpen ? TAB_ITEMS.length : TAB_ITEMS.findIndex((item) => isActivePath(pathname, item.href, item.match));

  return (
    <>
      {exit.present ? (
        <div className={`fixed inset-0 z-40 lg:hidden${exit.closing ? " pointer-events-none" : ""}`}>
          {/* 바깥을 누르면 닫는다. 키보드 사용자는 Esc나 더보기 버튼을 쓴다 */}
          <div data-closing={closingAttr} className="motion-fade absolute inset-0 bg-black/55" onClick={() => setMoreOpen(false)} aria-hidden="true" />
          <section
            aria-label={t("more")}
            data-closing={closingAttr}
            className="motion-sheet absolute inset-x-0 bottom-[var(--tabbar-h)] max-h-[calc(100dvh-var(--tabbar-h)-3rem)] overflow-y-auto rounded-t-2xl border border-b-0 border-line bg-card px-4 pb-4 pt-2"
          >
            <div className="flex min-h-11 items-center justify-between">
              <h2 className="px-1 text-[15px] font-bold text-fg">{t("more")}</h2>
              {/* 로그아웃과 설정은 잘못 누르지 않게 12px 띄운다 */}
              <div className="flex items-center gap-3">
                {status === "authenticated" && user ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      void logout();
                    }}
                    className={ACCOUNT_CLASS}
                  >
                    {t("logout")}
                  </button>
                ) : status === "anonymous" ? (
                  <LoginLink onClick={() => setMoreOpen(false)} className={ACCOUNT_CLASS}>
                    {t("login")}
                  </LoginLink>
                ) : null}
                <Link
                  href={MORE_SETTINGS_ITEM.href}
                  aria-current={currentOf(MORE_SETTINGS_ITEM.href)}
                  onClick={() => setMoreOpen(false)}
                  className="motion-press flex min-h-11 items-center gap-1.5 rounded-[11px] border border-ctl px-3 text-[13px] font-semibold text-fg"
                >
                  <NavIcon name={MORE_SETTINGS_ITEM.icon} className="h-[17px] w-[17px] shrink-0" />
                  <span className={currentOf(MORE_SETTINGS_ITEM.href) && CURRENT_CLASS}>{t(MORE_SETTINGS_ITEM.label)}</span>
                </Link>
              </div>
            </div>
            <Link
              href={MORE_PRIMARY_ITEM.href}
              aria-current={currentOf(MORE_PRIMARY_ITEM.href)}
              onClick={() => setMoreOpen(false)}
              className="motion-press mt-3 flex min-h-[52px] items-center gap-2.5 rounded-[14px] bg-chip-on-bg px-4 text-[15px] font-bold text-chip-on-fg"
            >
              <NavIcon name={MORE_PRIMARY_ITEM.icon} className="h-5 w-5 shrink-0" />
              <span className="flex-1">
                <span className={currentOf(MORE_PRIMARY_ITEM.href) && CURRENT_CLASS}>{t(MORE_PRIMARY_ITEM.label)}</span>
              </span>
              <span aria-hidden="true" className="text-lg leading-none">
                ›
              </span>
            </Link>
            {/* 칸 전체(원 + 글자)가 링크다. 좌우를 6px씩 넓혀 320px의 일본어 라벨 자리를 만든다 */}
            <ul
              className="-mx-1.5 my-4 grid gap-x-1 gap-y-3"
              style={{ gridTemplateColumns: `repeat(${moreColumns(moreItems.length)}, minmax(0, 1fr))` }}
            >
              {moreItems.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={currentOf(item.href)}
                    onClick={() => setMoreOpen(false)}
                    className="motion-press flex flex-col items-center gap-2 whitespace-nowrap text-[13px] font-semibold leading-[18px] text-fg"
                  >
                    <span className="flex h-[54px] w-[54px] items-center justify-center rounded-full border border-line bg-table-head">
                      <NavIcon name={item.icon} className="h-[23px] w-[23px]" />
                    </span>
                    <span className={currentOf(item.href) && CURRENT_CLASS}>{t(item.label)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {/* 시험 기능(D132): 테스터에게만 있다. 정식 메뉴와 섞이지 않게 제목이 있는 묶음으로 둔다 */}
            {testFeatures.length > 0 ? (
              <section aria-labelledby="more-test-features" className="mb-4">
                <h3 id="more-test-features" className="px-1 pb-2 text-xs font-bold text-fg-sub">
                  {t("testFeatures")}
                </h3>
                <ul className="flex flex-col gap-2">
                  {testFeatures.map((feature) => (
                    <li key={feature.href}>
                      <Link
                        href={feature.href}
                        aria-current={currentOf(feature.href)}
                        onClick={() => setMoreOpen(false)}
                        className="motion-press flex min-h-11 items-center gap-2.5 rounded-[11px] border border-ctl px-3 text-[13px] font-semibold text-fg"
                      >
                        <AdminMenuIcon name={feature.icon} className="h-[17px] w-[17px] shrink-0" />
                        <span className={currentOf(feature.href) && CURRENT_CLASS}>{tAll(feature.titleKey)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {/* 화면 테마·언어 설정 띠: 이동 메뉴와 섞이지 않게 맨 아래(문구 바로 위)에 둔다. 로그인 전에도 쓴다 */}
            <MoreSettingsStrip />
            <p className="mt-3 text-center text-[11px] text-fg-dim">
              <strong>{tc("unofficial")}</strong> · {t("notKonami")}
            </p>
          </section>
        </div>
      ) : null}
      <nav
        aria-label={t("bottom")}
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {/* 선택 지시선(D82, 모션 PR 2): 굵은 글자·aria-current가 있으므로 색 외 표시는 그대로고, 이 막대는 이동을 보여 주는 보조다. 눌림을 가로채지 않게 pointer-events-none */}
        <span
          aria-hidden="true"
          data-testid="tabbar-indicator"
          className="motion-indicator pointer-events-none absolute left-0 top-0 flex h-0.5 justify-center px-5"
          style={{ width: `${100 / itemCount}%`, transform: `translateX(${Math.max(activeIndex, 0) * 100}%)`, opacity: activeIndex >= 0 ? 1 : 0 }}
        >
          <span className="h-full w-full rounded-full bg-fg" />
        </span>
        {TAB_ITEMS.map((item) => {
          const active = !moreOpen && isActivePath(pathname, item.href, item.match);
          return (
            <Link
              key={item.href}
              href={item.match === SONG_PATHS ? songHref : item.href}
              aria-label={t(item.name)}
              aria-current={active ? "page" : undefined}
              onClick={() => setMoreOpen(false)}
              className={`${TAB_CLASS} ${active ? "font-bold text-fg" : "text-fg-dim hover:text-fg"}`}
            >
              <NavIcon name={item.icon} className="h-5 w-5" />
              <span>{t(item.label)}</span>
            </Link>
          );
        })}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((open) => !open)}
          className={`${TAB_CLASS} ${moreOpen ? "font-bold text-fg" : "text-fg-dim hover:text-fg"}`}
        >
          <NavIcon name="more" className="h-5 w-5" />
          <span>{t("more")}</span>
        </button>
      </nav>
    </>
  );
}
