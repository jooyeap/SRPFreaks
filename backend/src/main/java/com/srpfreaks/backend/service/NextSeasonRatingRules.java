package com.srpfreaks.backend.service;

import com.srpfreaks.backend.entity.PatternType;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

/**
 * 다음 시즌 레이팅 규칙(시험용, D131). 자주 바뀔 숫자를 이 파일 한 곳에 모은다.
 *
 * 왜 app_settings나 RatingCalculator에 넣지 않는가: 지금 레이팅에 영향을 주지 않으려는 것이다.
 * 이 파일을 고쳐도 지금의 레이팅·티어·순위·스냅샷·알림은 바뀌지 않는다.
 *
 * 채보 점수 = max(0, 기본 + 초과 + 보상). 계산은 BigDecimal로 하고 반올림하지 않는다(표시할 때만 둘째 자리).
 */
public final class NextSeasonRatingRules {

    // ---- 목록 정원 (단일 15 + 복합(단일) 10 + 그 외 25 = 50). 정원 숫자는 여기에만 둔다
    static final int LIST_SINGLE = 15;
    static final int LIST_COMPOSITE_SINGLE = 10;
    static final int LIST_OTHER = 25;

    // ---- 기본: R × 12.8 × min(A, 80) / 80
    static final BigDecimal BASE_MULTIPLIER = new BigDecimal("12.8");
    static final BigDecimal CAP_RATE = new BigDecimal("80");

    // ---- 초과: min(max(A − 80, 0), 15) × 3
    static final BigDecimal OVER_MULTIPLIER = new BigDecimal("3");
    static final BigDecimal OVER_MAX = new BigDecimal("15");

    // ---- 보상 기준 달성률
    static final BigDecimal S_RATE = new BigDecimal("80");
    static final BigDecimal S_PLUS_RATE = new BigDecimal("87.5");
    static final BigDecimal SS_RATE = new BigDecimal("95");
    static final BigDecimal EXC_RATE = new BigDecimal("100");
    /** 이 달성률보다 낮으면(B와 C) 감점한다. */
    static final BigDecimal A_RATE = new BigDecimal("73");

    // ---- 보상 점수 (누적)
    static final BigDecimal S_REWARD = new BigDecimal("3");
    static final BigDecimal S_PLUS_REWARD = new BigDecimal("3");
    static final BigDecimal SS_REWARD = new BigDecimal("2");
    static final BigDecimal FC_REWARD = new BigDecimal("1");
    static final BigDecimal EXC_REWARD = new BigDecimal("1");
    static final BigDecimal BELOW_A_PENALTY = new BigDecimal("-6");

    /** 채보별 차이를 낼 때 지금 점수에 곱하는 비율. 40곡이 50곡이 되므로 40/50 = 0.8이다. */
    static final BigDecimal COMPARE_RATIO = new BigDecimal("0.8");

    /** 나눗셈 자릿수. 달성률 2자리·상수 1~2자리면 80으로 나눈 값이 이 안에서 딱 떨어진다. */
    private static final int SCALE = 12;

    private NextSeasonRatingRules() {
    }

    /** 목록 그룹. 선언 순서가 화면 순서다. */
    public enum Group {
        SINGLE(LIST_SINGLE), COMPOSITE_SINGLE(LIST_COMPOSITE_SINGLE), OTHER(LIST_OTHER);

        private final int limit;

        Group(int limit) {
            this.limit = limit;
        }

        public int limit() {
            return limit;
        }
    }

    /** 보상 한 줄의 종류. 화면 글자는 프론트가 정한다. */
    public enum RewardKind { S, S_PLUS, SS, FC, EXC, BELOW_A }

    public record Reward(RewardKind kind, BigDecimal points) {
    }

    /**
     * 한 채보의 계산 결과(반올림 전). baseRate = 기본에 쓴 달성률(80까지), overRate = 초과에 쓴 달성률(15까지).
     * floored = 더한 값이 음수라 0점으로 올렸는지.
     */
    public record Breakdown(BigDecimal baseRate, BigDecimal base, BigDecimal overRate, BigDecimal over,
                            List<Reward> rewards, BigDecimal reward, boolean floored, BigDecimal score) {
    }

    public static int totalLimit() {
        return LIST_SINGLE + LIST_COMPOSITE_SINGLE + LIST_OTHER;
    }

    /**
     * 다음 시즌의 그룹 판정. 지금 규칙(PatternType.ratingGroup)과 달리 복합(단일)이 따로 한 그룹이라 여기에 둔다.
     * 레이팅 제외와 속성 없음은 null(어느 그룹에도 넣지 않는다).
     */
    public static Group groupOf(PatternType pattern) {
        if (pattern == null) {
            return null;
        }
        return switch (pattern) {
            case SINGLE -> Group.SINGLE;
            case COMPOSITE_SINGLE -> Group.COMPOSITE_SINGLE;
            case COMPOUND, DOUBLE, TRIPLE -> Group.OTHER;
            case EXCLUDED -> null;
        };
    }

    /** 채보 점수. constant = 지금과 같은 레이팅 상수 R, rate = 최고 달성률 A, fullCombo = 기록 중 하나라도 FC인지. */
    public static Breakdown calculate(BigDecimal constant, BigDecimal rate, boolean fullCombo) {
        BigDecimal baseRate = rate.min(CAP_RATE);
        BigDecimal base = constant.multiply(BASE_MULTIPLIER).multiply(baseRate)
                .divide(CAP_RATE, SCALE, RoundingMode.HALF_UP);
        BigDecimal overRate = rate.subtract(CAP_RATE).max(BigDecimal.ZERO).min(OVER_MAX);
        BigDecimal over = overRate.multiply(OVER_MULTIPLIER);
        List<Reward> rewards = rewards(rate, fullCombo);
        BigDecimal reward = rewards.stream().map(Reward::points).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal sum = base.add(over).add(reward);
        return new Breakdown(baseRate, base, overRate, over, rewards, reward,
                sum.signum() < 0, sum.max(BigDecimal.ZERO));
    }

    /** 보상은 누적이다. FC는 달성률과 상관없이 받고, EXC(100)는 FC를 포함한다. */
    private static List<Reward> rewards(BigDecimal rate, boolean fullCombo) {
        boolean exc = rate.compareTo(EXC_RATE) >= 0;
        List<Reward> rewards = new ArrayList<>();
        if (rate.compareTo(A_RATE) < 0) {
            rewards.add(new Reward(RewardKind.BELOW_A, BELOW_A_PENALTY));
        }
        if (rate.compareTo(S_RATE) >= 0) {
            rewards.add(new Reward(RewardKind.S, S_REWARD));
        }
        if (rate.compareTo(S_PLUS_RATE) >= 0) {
            rewards.add(new Reward(RewardKind.S_PLUS, S_PLUS_REWARD));
        }
        if (rate.compareTo(SS_RATE) >= 0) {
            rewards.add(new Reward(RewardKind.SS, SS_REWARD));
        }
        if (fullCombo || exc) {
            rewards.add(new Reward(RewardKind.FC, FC_REWARD));
        }
        if (exc) {
            rewards.add(new Reward(RewardKind.EXC, EXC_REWARD));
        }
        return List.copyOf(rewards);
    }
}
