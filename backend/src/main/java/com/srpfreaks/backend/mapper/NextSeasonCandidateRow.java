package com.srpfreaks.backend.mapper;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * 바뀌는 채보 가운데 내 기록이 있는 것(D135). 앞쪽은 RatingCandidate와 같은 순서이고 난이도·속성은 다음 시즌 값이다.
 * ratingEnabled = 다음 시즌의 레이팅 반영. 꺼져 있어도 돌려준다: 지금 후보에서 빼야 하는 채보이기 때문이다.
 */
public record NextSeasonCandidateRow(Long songDifficultyId, Long songId, String title, String part, String difficulty,
                                     BigDecimal level, BigDecimal tier, String pattern,
                                     BigDecimal bestRate, boolean fullCombo, LocalDateTime achievedAt, boolean ratingEnabled) {

    public RatingCandidate toCandidate() {
        return new RatingCandidate(songDifficultyId, songId, title, part, difficulty, level, tier, pattern, bestRate, fullCombo,
                achievedAt);
    }
}
