package com.srpfreaks.backend.mapper;

import java.math.BigDecimal;

/**
 * 편차(D121) 전용 채보 한 줄 = 레이팅 후보 채보(서열표 기준 난이도·속성 있음, 속성이 '레이팅 제외' 아님, 레이팅 반영 켜짐)의 공개 유저 SRN+ 기록 집계.
 * {@link ChartAggregateRow}와 달리 tier·pattern이 항상 있고, 곡 SE(표준오차)를 내려고 유저별 최고 달성률의 제곱합(sumSqRate)을 같이 읽는다.
 * 유저 식별 정보(user_id, 닉네임, 이메일 등)는 이 줄에 없다.
 */
public record DeviationAggregateRow(Long songDifficultyId, Long songId, String title, String part, String difficulty, BigDecimal level,
                                    BigDecimal tier, String pattern, int players, long records, BigDecimal sumRate, BigDecimal sumSqRate) {
}
