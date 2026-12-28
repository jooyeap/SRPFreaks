package com.srpfreaks.backend.dto;

/** 테스터 한 사람의 다음 시즌 점수와 목록(D132 개정). rating은 본인용 미리보기와 같은 모양이다. 닉네임이 없으면 null. */
public record NextSeasonTesterDetailResponse(Long userId, String nickname, NextSeasonRatingResponse rating) {
}
