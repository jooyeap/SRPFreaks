import { SongJacket } from "@/components/SongJacket";
import type { RivalTopSong } from "@/lib/api-types";
import { useJackets } from "@/lib/jackets";
import { useTranslations } from "next-intl";

/** 카드에 보이는 곡 수. 서버는 5곡까지 준다 */
const SHOWN = 3;

/**
 * 라이벌 카드의 `상대 상위 곡`(D65): 상대 레이팅 목록에서 점수가 높은 곡의 재킷 3개(2026-12-25, 시안 rival-final).
 * 재킷이 꺼져 있으면(운영 설정 + 개인 `재킷 표시`) 숨긴다. 그림이 없으면 어느 곡인지 알 수 없다.
 * 곡이 3곡 미만이면 있는 만큼만 그리고, 하나도 없거나 구버전 응답(필드 없음)이면 그리지 않는다.
 * 곡명을 받지 않아(응답에 곡 id와 점수만 있다) 읽어 줄 내용이 없으므로 화면 읽기에서는 통째로 뺀다.
 */
export function RivalTopSongs({ songs }: { songs: RivalTopSong[] | null | undefined }) {
  const t = useTranslations("Rival");
  const jackets = useJackets();
  if (!jackets.visible || !songs || songs.length === 0) {
    return null;
  }
  return (
    <span aria-hidden="true" data-testid="rival-top-songs" className="flex shrink-0 flex-col gap-1.5">
      <span className="whitespace-nowrap text-xs leading-[18px] text-fg-sub">{t("topSongs")}</span>
      <span className="flex gap-[5px]">
        {songs.slice(0, SHOWN).map((song) => (
          <SongJacket key={song.songId} url={jackets.urlOf(song.songId)} className="size-[38px] rounded-lg" />
        ))}
      </span>
    </span>
  );
}
