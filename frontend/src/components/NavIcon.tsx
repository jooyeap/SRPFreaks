import type { NavIconName } from "@/lib/nav";

/** 24x24 선 아이콘(외부 라이브러리 없이 직접 그린다). 글자 옆에 두는 장식이라 화면 읽기 프로그램에는 숨긴다(aria-hidden). */
const PATHS: Record<NavIconName, string> = {
  home: "M3 11l9-8 9 8v10a1 1 0 01-1 1h-5v-7H9v7H4a1 1 0 01-1-1z",
  songs: "M9 18V5l12-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM21 16a3 3 0 11-6 0 3 3 0 016 0z",
  table: "M3 3h18v18H3zM3 9h18M3 15h18M9 3v18",
  rating: "M12 3l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.8 6.1 21l1.2-6.5L2.5 9.9l6.6-.9z",
  players:
    "M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM22 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8",
  guide: "M4 19.5A2.5 2.5 0 016.5 17H20V3H6.5A2.5 2.5 0 004 5.5v14zM20 17v4H6.5A2.5 2.5 0 014 18.5",
  // 확성기. 종 모양은 헤더의 알림 버튼이 쓰므로 공지와 겹치지 않게 한다.
  notices: "M3 10v4h4l9 5V5l-9 5zM19.5 9a4.5 4.5 0 010 6",
  suggestions: "M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z",
  more: "M4 6h16M4 12h16M4 18h16",
  import: "M12 3v12M7 10l5 5 5-5M5 21h14",
  admin: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  settings: "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6",
};

export function NavIcon({ name, className = "h-5 w-5" }: { name: NavIconName; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
