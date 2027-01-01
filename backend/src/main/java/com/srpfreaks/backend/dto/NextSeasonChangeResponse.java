package com.srpfreaks.backend.dto;

import com.srpfreaks.backend.entity.DifficultyType;
import com.srpfreaks.backend.entity.InstrumentPart;
import com.srpfreaks.backend.mapper.NextSeasonChangeRow;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneOffset;

/**
 * 다음 시즌 변경 목록(D135) 한 줄. 앞쪽은 공개 서열표 변경(TierChangeResponse)과 같은 모양이라 화면이 같은 줄 컴포넌트를 쓴다(created는 항상 false).
 * 그 응답에 필드를 더하지 않고 따로 둔 이유: 레이팅 반영의 전·후는 비로그인도 읽는 공개 응답에 나가면 안 되기 때문이다.
 * 바꾸지 않는 필드는 전·후가 같다. 누가 바꿨는지는 내보내지 않는다.
 */
public record NextSeasonChangeResponse(Instant changedAt, boolean created, Long songId, String title, Long songDifficultyId,
                                       InstrumentPart part, DifficultyType difficulty, BigDecimal level,
                                       BigDecimal beforeTier, BigDecimal afterTier, String beforePattern, String afterPattern,
                                       String beforeRecommend, String afterRecommend,
                                       boolean beforeRatingEnabled, boolean afterRatingEnabled) {

    public static NextSeasonChangeResponse of(NextSeasonChangeRow row) {
        return new NextSeasonChangeResponse(row.changedAt().toInstant(ZoneOffset.UTC), false, row.songId(), row.title(),
                row.songDifficultyId(), InstrumentPart.valueOf(row.part()), DifficultyType.valueOf(row.difficulty()), row.level(),
                row.beforeTier(), row.afterTier(), row.beforePattern(), row.afterPattern(), row.beforeRecommend(),
                row.afterRecommend(), row.beforeRatingEnabled(), row.afterRatingEnabled());
    }
}
