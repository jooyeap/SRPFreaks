package com.srpfreaks.backend.dto;

import com.srpfreaks.backend.dto.SkillResponse.PlayerTierResponse;

import java.math.BigDecimal;

/**
 * 다음 시즌 미리보기의 테스터 목록 한 줄(D132 개정). 테스터와 ADMIN 이상에게만 나간다.
 * 이메일·역할·Google ID·테스터 여부는 넣지 않는다. 닉네임이 없으면 null이고 이메일로 대신하지 않는다.
 * lackCount = 정원에서 모자란 곡 수, totalDiff = 다음 시즌 총점 − 지금 총점, me = 보는 사람 본인인지.
 */
public record NextSeasonTesterResponse(int rank, Long userId, String nickname, BigDecimal currentScore,
                                       BigDecimal nextScore, PlayerTierResponse nextTier, int chartCount, int limit,
                                       int lackCount, BigDecimal totalDiff, boolean me) {
}
