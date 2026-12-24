"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useLayoutEffect } from "react";
import { fetchSongDetail, songKeys } from "@/lib/songs";

/**
 * 곡 상세·전체 순위 화면의 탭 제목을 `곡 이름 | SRPFreaks`로 바꾼다. 화면에 그리는 것은 없다.
 *
 * 왜 서버 메타데이터가 아니라 여기서 바꾸는지:
 * 서버에서 곡 이름을 알려면 곡 API를 한 번 더 불러야 한다.
 * 그러면 비로그인 요청 제한을 같이 쓰고 첫 화면도 늦어진다.
 *
 * 그래서 화면이 이미 받는 곡 정보(songKeys.detail)를 `enabled: false`로 지켜보기만 한다.
 * 이 쿼리는 스스로 요청을 보내지 않는다.
 * 곡을 아직 못 받았거나 못 불러오면 layout이 정한 `곡 | SRPFreaks`가 그대로 남는다.
 */
export function SongPageTitle({ songId }: { songId: number }) {
  const t = useTranslations();
  const { data } = useQuery({
    queryKey: songKeys.detail(songId),
    queryFn: ({ signal }) => fetchSongDetail(songId, signal),
    enabled: false,
  });
  const base = `${t("Nav.songs")} | SRPFreaks`;
  const title = data ? `${data.title} | SRPFreaks` : null;

  // 화면이 바뀌는 순간에 맞추려고 useEffect가 아니라 useLayoutEffect를 쓴다(이전 곡 이름이 잠깐 남지 않게).
  useLayoutEffect(() => {
    if (title === null) return;
    document.title = title;
    // 곡 상세 → 전체 순위처럼 곡을 이미 받아 둔 이동에서는, Next가 이 화면의 기본 제목을 우리보다 늦게 넣을 때가 있다.
    // 그때만 곡 이름으로 다시 맞춘다. 기본 제목이 아닌 값(다음 화면의 제목)은 건드리지 않는다.
    const observer = new MutationObserver(() => {
      if (document.title === base) document.title = title;
    });
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      // 곡 목록은 이 화면과 기본 제목이 같아서 Next가 제목을 다시 쓰지 않는다. 그래서 떠날 때 직접 되돌린다.
      // 이미 다음 화면이 제목을 바꿨으면 건드리지 않는다.
      if (document.title === title) document.title = base;
    };
  }, [title, base]);

  return null;
}
