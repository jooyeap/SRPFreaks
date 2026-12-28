"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { AdminNavLink } from "@/components/AdminNavLink";
import { TestFeaturesMenu } from "@/components/TestFeaturesMenu";
import { DESKTOP_NAV_ITEMS, MY_PAGE_ITEM, SONG_PATHS, type NavLabelKey } from "@/lib/nav";
import { useSongHomeHref } from "@/lib/song-tab";

// 1024~1279px은 일본어 메뉴(ADMIN은 8개)가 한 줄에 들어가게 좌우 여백을 줄인다. 1280px부터는 원래 간격이다
const BASE = "flex min-h-9 items-center whitespace-nowrap rounded-lg px-2 text-sm xl:px-3";
const ACTIVE = `${BASE} bg-table-head font-bold text-fg`;
const IDLE = `${BASE} text-fg-sub hover:text-fg`;

/** 현재 경로가 이 메뉴 항목의 화면인가. 홈("/")은 정확히 같을 때만, 나머지는 하위 경로(/songs/12 등)도 같은 메뉴로 본다. */
export function isActivePath(pathname: string, href: string, match?: readonly string[]): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  // match가 있으면 그 경로들 중 하나라도 해당하면 같은 메뉴다 (곡 메뉴 = /songs + /table)
  return (match ?? [href]).some((base) => pathname === base || pathname.startsWith(`${base}/`));
}

/**
 * 데스크톱(lg 이상) 헤더의 가로 메뉴. lg 미만에서는 숨기고 하단 탭바(MobileTabBar)의 `더보기`를 쓴다.
 * 현재 화면은 배경 + 굵은 글자로 강조하고 aria-current="page"를 단다(색만으로 구분하지 않는다).
 * usePathname을 쓰려고 클라이언트 컴포넌트로 뒀다. 헤더 자체는 서버 컴포넌트로 남는다.
 */
export function DesktopNav() {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  const songHref = useSongHomeHref();
  const items: readonly { href: string; label: NavLabelKey; match?: readonly string[] }[] = [...DESKTOP_NAV_ITEMS, MY_PAGE_ITEM];
  return (
    <nav aria-label={t("main")} className="hidden flex-1 items-center lg:flex xl:gap-1">
      {items.map((item) => {
        // 관리 링크는 마이페이지 바로 앞에 끼운다 (ADMIN·ROOT에게만 그려진다). 테스터에게는 같은 자리에 시험 기능이 보인다
        const active = isActivePath(pathname, item.href, item.match);
        return (
          <span key={item.href} className="contents">
            {item.href === MY_PAGE_ITEM.href ? (
              <>
                <AdminNavLink className={IDLE} />
                <TestFeaturesMenu idleClass={IDLE} activeClass={ACTIVE} />
              </>
            ) : null}
            <Link href={item.match === SONG_PATHS ? songHref : item.href} className={active ? ACTIVE : IDLE} aria-current={active ? "page" : undefined}>
              {t(item.label)}
            </Link>
          </span>
        );
      })}
    </nav>
  );
}
