package com.srpfreaks.backend.mapper;

import java.math.BigDecimal;

/** 바뀌는 채보 하나의 다음 시즌 기준 난이도와 속성(D135). 미정·속성 없음은 null이고, 속성은 한글 라벨 그대로다. */
public record NextSeasonValueRow(Long songDifficultyId, BigDecimal tier, String pattern) {
}
