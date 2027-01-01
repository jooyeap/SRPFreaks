package com.srpfreaks.backend.mapper;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * 다음 시즌 변경 목록(D135) 한 줄. before = 지금 값, after = 다음 시즌 값이고 시각은 DB의 UTC 값 그대로다.
 * 공개 서열표 변경(TierChangeRow)과 나눠 둔 이유: 레이팅 반영의 전·후는 공개 응답에 넣지 않기 때문이다.
 */
public record NextSeasonChangeRow(LocalDateTime changedAt, Long songId, String title, Long songDifficultyId,
                                  String part, String difficulty, BigDecimal level, BigDecimal beforeTier, BigDecimal afterTier,
                                  String beforePattern, String afterPattern, String beforeRecommend, String afterRecommend,
                                  boolean beforeRatingEnabled, boolean afterRatingEnabled) {
}
