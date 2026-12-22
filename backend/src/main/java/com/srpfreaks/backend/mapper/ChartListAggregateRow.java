package com.srpfreaks.backend.mapper;

import java.math.BigDecimal;

/**
 * 서열표 분석 곡 목록(D122) 채보 한 줄 = 공개 유저의 SRN+ 기록 집계. 레이팅 후보 채보(tier·pattern 있음)와 미정 채보(tier 없음)가 함께 온다.
 * {@link DeviationAggregateRow}에 최근 7일 증가분(recentRecords)을 더하고, 미정 채보도 담으려고 tier가 null일 수 있다.
 * 유저 식별 정보(user_id, 닉네임, 이메일 등)는 이 줄에 없다. 컬럼 별칭의 순서가 컴포넌트 순서와 같다.
 */
public record ChartListAggregateRow(Long songDifficultyId, Long songId, String title, String part, String difficulty, BigDecimal level,
                                    BigDecimal tier, String pattern, int players, long records, BigDecimal sumRate, BigDecimal sumSqRate,
                                    long recentRecords) {
}
