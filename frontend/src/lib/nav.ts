/** 메뉴 글자의 번역 키(messages의 Nav 아래). 글자 자체는 messages/ko.json, ja.json에 있다. */
export type NavLabelKey = "home" | "songs" | "players" | "notices" | "suggestions" | "guide" | "myPage" | "myShort" | "more" | "import" | "settings" | "admin" | "testFeatures";

/** 메뉴 아이콘 이름. 그림은 components/NavIcon.tsx가 이름으로 찾아 그린다. */
export type NavIconName =
  "home" | "songs" | "table" | "rating" | "players" | "guide" | "notices" | "suggestions" | "admin" | "more" | "import" | "settings";

/** "곡" 메뉴가 담당하는 경로. 이 아래의 어느 화면에서도 곡 메뉴가 강조된다. */
export const SONG_PATHS: readonly string[] = ["/songs", "/table"];

/**
 * 데스크톱(lg 이상) 헤더의 가로 메뉴 항목. 순서는 시안을 따른다(홈 · 곡 · 유저 · 공지 · 건의 · 설명서 … 마이페이지).
 * `관리`는 역할에 따라 보이므로 DesktopNav가 마이페이지 앞에 AdminNavLink로 따로 넣는다.
 */
export const DESKTOP_NAV_ITEMS: readonly {
  href: string;
  label: NavLabelKey;
  match?: readonly string[];
}[] = [
  { href: "/", label: "home" },
  // 곡 목록과 서열표는 한 메뉴(곡)로 합쳤다. 두 화면(과 곡 상세·서열표 폴더) 모두에서 이 메뉴가 강조된다
  { href: "/table", label: "songs", match: SONG_PATHS },
  { href: "/players", label: "players" },
  { href: "/notices", label: "notices" },
  { href: "/suggestions", label: "suggestions" },
  { href: "/guide", label: "guide" },
];

/** 가로 메뉴 맨 끝의 마이페이지 */
export const MY_PAGE_ITEM = { href: "/me", label: "myPage" } as const;

/**
 * lg 미만 화면 하단 탭바의 링크 항목(홈 · 곡 · 마이). 네 번째 칸 `더보기`는 링크가 아니라 시트를 여는 버튼이라 MobileTabBar가 따로 그린다.
 * label은 탭에 보이는 짧은 글자, name은 화면 읽기 프로그램용 전체 이름이다(보이는 글자가 name에 들어 있다).
 */
export const TAB_ITEMS: readonly {
  href: string;
  label: NavLabelKey;
  name: NavLabelKey;
  icon: NavIconName;
  match?: readonly string[];
}[] = [
  { href: "/", label: "home", name: "home", icon: "home" },
  { href: "/table", label: "songs", name: "songs", icon: "songs", match: SONG_PATHS },
  { href: "/me", label: "myShort", name: "myPage", icon: "rating" },
];

/** `더보기` 시트의 이동 항목 하나 */
export interface MoreItem {
  href: string;
  label: NavLabelKey;
  icon: NavIconName;
  /** ADMIN·ROOT에게만 보이는 항목. 화면 표시 조건일 뿐이고 권한은 서버가 검사한다. */
  adminOnly?: boolean;
}

/** `더보기` 시트의 큰 버튼. 가장 자주 쓰는 기능이라 아이콘 줄과 따로 둔다. */
export const MORE_PRIMARY_ITEM: MoreItem = { href: "/import", label: "import", icon: "import" };

/** `더보기` 시트 머리줄 오른쪽의 설정 버튼 */
export const MORE_SETTINGS_ITEM: MoreItem = { href: "/settings", label: "settings", icon: "settings" };

/**
 * `더보기` 시트의 둥근 아이콘 줄. 자주 쓰지 않는 화면을 모았다.
 * 메뉴를 추가할 때는 여기에 한 줄만 넣으면 된다. 줄 나누기는 moreColumns가 맡는다.
 */
export const MORE_ITEMS: readonly MoreItem[] = [
  { href: "/notices", label: "notices", icon: "notices" },
  { href: "/players", label: "players", icon: "players" },
  { href: "/suggestions", label: "suggestions", icon: "suggestions" },
  { href: "/guide", label: "guide", icon: "guide" },
  { href: "/admin", label: "admin", icon: "admin", adminOnly: true },
];

/** 아이콘 한 줄에 둘 수 있는 최대 개수. 폭 320px에서 일본어 라벨이 겹치지 않는 한계다. */
const MORE_MAX_COLUMNS = 5;

/**
 * 아이콘 개수에 맞는 한 줄 칸 수.
 * 5개까지는 한 줄이고, 넘으면 줄마다 고르게 나눈다(6 = 3+3, 7 = 4+3, 8 = 4+4).
 */
export function moreColumns(count: number): number {
  const rows = Math.max(1, Math.ceil(count / MORE_MAX_COLUMNS));
  return Math.max(1, Math.ceil(count / rows));
}
