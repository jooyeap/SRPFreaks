package com.srpfreaks.backend.dto;

/**
 * 유저 목록에서의 내 줄(D26, 본인 전용). 목록의 한 줄(PlayerSummaryResponse)과 같은 모양이고 순위도 같은 값이다.
 * 공개하지 않은 사용자는 순위를 계산하지 않으므로 player가 null이다(오류가 아니다).
 */
public record MyPlayerRankResponse(PlayerSummaryResponse player) {

    /** 공개 목록에 없는 사용자. */
    public static MyPlayerRankResponse notListed() {
        return new MyPlayerRankResponse(null);
    }
}
