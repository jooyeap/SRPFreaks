package com.srpfreaks.backend.mapper;

import java.math.BigDecimal;

/** 바뀌는 채보 하나의 다음 시즌 값(D135). 미정·속성 없음·추천도 없음은 null이고, 속성과 추천도는 한글 라벨 그대로다. */
public record NextSeasonValueRow(Long songDifficultyId, BigDecimal tier, String pattern, String recommend, Boolean ratingEnabled) {
}
