package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.entity.PlayerTier;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Comparator;
import java.util.List;

/**
 * 서열표 분석 곡 상세(D124)의 플레이어 구간 3개(저·중·고). 레이팅 점수 합계(총점)로 나눈다.
 * 프론트의 티어군(`tierGroupRange`, D88)과 같은 정의다: 저 = 처음~Red Gradient, 중 = Bronze~Iridescent, 고 = Iridescent 다음 티어~끝.
 * 경계 숫자(7,000·10,000)를 코드에 적지 않고 구간표(player_tiers)에서 읽는다: 중의 시작 = {@value #MID_FIRST_TIER_KEY}의 시작 점수,
 * 고의 시작 = {@value #MID_LAST_TIER_KEY} 다음 티어의 시작 점수. 그래서 ROOT가 구간표를 고치거나 새 티어가 들어와도 따라간다.
 * (프론트는 같은 두 티어 이름을 PLAYER_TIER_MINS 순서에서 읽는다. 둘이 같은지는 프론트 테스트 chart-stats-bands.test.ts와 이 클래스의 테스트가 같이 확인한다.)
 *
 * 구간은 티어와 같이 합계의 정수부(소수 버림)로 정한다: 6,999.99 → 저, 7,000.00 → 중, 9,999.99 → 중, 10,000.00 → 고.
 * 요청 값(`band`)은 {@link #key()}(low|mid|high)만 받는 화이트리스트이고 밖의 값은 400이다.
 */
public enum PlayerBand {
    LOW("low"), MID("mid"), HIGH("high");

    /** 중 구간의 첫 티어와 마지막 티어. 프론트 folder-distribution.ts의 tierGroupRange와 같은 이름이다. */
    static final String MID_FIRST_TIER_KEY = "BRONZE";
    static final String MID_LAST_TIER_KEY = "IRIDESCENT";

    private final String key;

    PlayerBand(String key) {
        this.key = key;
    }

    public String key() {
        return key;
    }

    public static PlayerBand parse(String value) {
        for (PlayerBand band : values()) {
            if (band.key.equals(value)) {
                return band;
            }
        }
        throw new ApiException(ErrorCode.VALIDATION_ERROR);
    }

    /** 구간 경계. midMin = 중의 시작 점수, highMin = 고의 시작 점수(둘 다 "이상"). */
    public record Bounds(int midMin, int highMin) {

        /** 총점이 들어가는 구간. 티어와 같이 소수는 버리고 정수부로 비교한다. */
        public PlayerBand of(BigDecimal totalScore) {
            int whole = totalScore.setScale(0, RoundingMode.DOWN).intValue();
            if (whole >= highMin) {
                return HIGH;
            }
            return whole >= midMin ? MID : LOW;
        }
    }

    /** 티어 구간표(순서는 상관없다)에서 경계를 읽는다. 기준 티어가 표에 없으면 설정 오류라 예외(500, 내용은 응답에 나가지 않는다). */
    public static Bounds boundsOf(List<PlayerTier> tiers) {
        List<PlayerTier> sorted = tiers.stream().sorted(Comparator.comparingInt(PlayerTier::getMinScore)).toList();
        int midMin = -1;
        int highMin = -1;
        for (int i = 0; i < sorted.size(); i++) {
            String tierKey = sorted.get(i).getTierKey();
            if (MID_FIRST_TIER_KEY.equals(tierKey)) {
                midMin = sorted.get(i).getMinScore();
            } else if (MID_LAST_TIER_KEY.equals(tierKey) && i + 1 < sorted.size()) {
                highMin = sorted.get(i + 1).getMinScore();
            }
        }
        if (midMin < 0 || highMin < 0 || highMin <= midMin) {
            throw new IllegalStateException("플레이어 티어 구간표에서 구간 경계를 찾을 수 없습니다.");
        }
        return new Bounds(midMin, highMin);
    }
}
