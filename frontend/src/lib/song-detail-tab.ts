/**
 * 곡 상세 `내 기록` 아래의 탭: `비교 | 레이팅 | 다른 곡 | 서열표`(2026-12-25).
 *
 * 왜 주소에 두나: 순위나 다른 곡을 보고 돌아오거나 새로고침해도 보던 탭이 그대로 열리게 한다.
 * 마이페이지 레이팅의 탭(`?sub=`)과 같은 방식이다. 첫 탭(`compare`)은 주소에 쓰지 않는다.
 * 마지막 탭은 서열표에서 들어오면 `서열표`, 곡 목록에서 들어오면 `정보`로 보이지만 주소 값은 `info` 하나다.
 */
export const SONG_DETAIL_TABS = ["compare", "rating", "songs", "info"] as const;
export type SongDetailTab = (typeof SONG_DETAIL_TABS)[number];
export const DEFAULT_SONG_DETAIL_TAB: SongDetailTab = "compare";

/** 주소는 사용자가 고칠 수 있으므로 목록에 있는 값만 받고, 나머지는 첫 탭으로 본다. */
export function parseSongDetailTab(value: string | null | undefined): SongDetailTab {
  return SONG_DETAIL_TABS.find((tab) => tab === value) ?? DEFAULT_SONG_DETAIL_TAB;
}

/** 비로그인 방문자에게는 로그인해야 내용이 있는 `비교`·`레이팅`을 보이지 않는다. */
export function songDetailTabsFor(loggedIn: boolean): readonly SongDetailTab[] {
  return loggedIn ? SONG_DETAIL_TABS : ["songs", "info"];
}

/** 지금 볼 수 있는 탭으로 맞춘다. 볼 수 없는 탭이면 보이는 첫 탭이다. */
export function visibleSongDetailTab(tab: SongDetailTab, loggedIn: boolean): SongDetailTab {
  const tabs = songDetailTabsFor(loggedIn);
  return tabs.includes(tab) ? tab : tabs[0];
}

/** 곡 상세 주소에 탭을 붙인다. 첫 탭이면 주소를 그대로 둔다. */
export function withSongDetailTab(href: string, tab: SongDetailTab): string {
  return tab === DEFAULT_SONG_DETAIL_TAB ? href : `${href}${href.includes("?") ? "&" : "?"}tab=${tab}`;
}
