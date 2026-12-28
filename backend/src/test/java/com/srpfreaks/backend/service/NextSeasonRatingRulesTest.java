package com.srpfreaks.backend.service;

import com.srpfreaks.backend.entity.PatternType;
import com.srpfreaks.backend.service.NextSeasonRatingRules.Breakdown;
import com.srpfreaks.backend.service.NextSeasonRatingRules.Group;
import com.srpfreaks.backend.service.NextSeasonRatingRules.Reward;
import com.srpfreaks.backend.service.NextSeasonRatingRules.RewardKind;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/** 다음 시즌 채보 점수(D131)를 직접 계산한 값으로 확인한다. 상수 R은 지금 수식(6.0 초과 5T−15, 이하 10T−45)의 값이다. */
class NextSeasonRatingRulesTest {

    private static Breakdown calc(String constant, String rate, boolean fc) {
        return NextSeasonRatingRules.calculate(new BigDecimal(constant), new BigDecimal(rate), fc);
    }

    @ParameterizedTest(name = "R={0} A={1} FC={2} -> {3}")
    @CsvSource({
            // 사용자가 확정한 예시값
            "15.0, 95.18, false, 245.00",     // T6.0: 192 + 45 + 8
            "15.0, 94.72, false, 242.16",     // T6.0: 192 + 44.16 + 6
            "16.0, 89.04, false, 237.92",     // T6.2: 204.8 + 27.12 + 6
            "16.0, 86.91, false, 228.53",     // T6.2: 204.8 + 20.73 + 3
            "19.0, 72.47, false, 214.3088",   // T6.8: 220.3088 − 6
            "15.0, 77.54, false, 186.096",    // T6.0: 186.096
            "20.0, 100.00, true, 311",        // T7.0: 256 + 45 + 10
            "0.0, 50.00, false, 0",           // T4.5: 0 − 6 -> 0점
            // 경계 (T6.0)
            "15.0, 72.99, false, 169.176",    // 175.176 − 6
            "15.0, 73.00, false, 175.2",
            "15.0, 79.99, false, 191.976",
            "15.0, 80.00, false, 195",        // 192 + 3
            "15.0, 87.49, false, 217.47",     // 192 + 22.47 + 3
            "15.0, 87.50, false, 220.5",      // 192 + 22.5 + 6
            "15.0, 94.99, false, 242.97",     // 192 + 44.97 + 6
            "15.0, 95.00, false, 245",        // 192 + 45 + 8
            "15.0, 99.99, false, 245",
            "15.0, 100.00, false, 247",       // EXC는 FC 표시가 없어도 FC를 포함한다: 192 + 45 + 10
            "15.0, 100.00, true, 247",
            "15.0, 78.00, true, 188.2",       // 80% 미만도 FC +1: 187.2 + 1
            "15.0, 50.00, true, 115",         // 120 − 6 + 1
    })
    void 채보_점수는_직접_계산한_값과_같다(String constant, String rate, boolean fc, String expected) {
        assertThat(calc(constant, rate, fc).score()).isEqualByComparingTo(expected);
    }

    @Test
    void 합이_음수이면_0점이고_보정했다고_알린다() {
        Breakdown floored = calc("0.0", "50.00", false);
        assertThat(floored.floored()).isTrue();
        assertThat(floored.reward()).isEqualByComparingTo("-6");

        // 합이 딱 0이거나 양수이면 보정이 아니다
        assertThat(calc("0.0", "75.00", false).floored()).isFalse();
        assertThat(calc("15.0", "50.00", false).floored()).isFalse();
    }

    @Test
    void 보상_내역은_받은_것만_낮은_단계부터_담는다() {
        assertThat(calc("15.0", "100.00", false).rewards()).extracting(Reward::kind)
                .containsExactly(RewardKind.S, RewardKind.S_PLUS, RewardKind.SS, RewardKind.FC, RewardKind.EXC);
        assertThat(calc("15.0", "89.50", false).rewards()).extracting(Reward::kind)
                .containsExactly(RewardKind.S, RewardKind.S_PLUS);
        assertThat(calc("15.0", "50.00", true).rewards()).extracting(Reward::kind)
                .containsExactly(RewardKind.BELOW_A, RewardKind.FC);
        assertThat(calc("15.0", "75.00", false).rewards()).isEmpty();
    }

    @Test
    void 기본은_80까지_초과는_15까지만_쓴다() {
        Breakdown high = calc("16.5", "98.20", false);
        assertThat(high.baseRate()).isEqualByComparingTo("80");
        assertThat(high.base()).isEqualByComparingTo("211.2");
        assertThat(high.overRate()).isEqualByComparingTo("15");
        assertThat(high.over()).isEqualByComparingTo("45");

        Breakdown low = calc("16.5", "78.60", false);
        assertThat(low.baseRate()).isEqualByComparingTo("78.60");
        assertThat(low.overRate()).isEqualByComparingTo("0");
    }

    @Test
    void 복합단일은_따로_한_그룹이고_제외와_속성_없음은_그룹이_없다() {
        assertThat(NextSeasonRatingRules.groupOf(PatternType.SINGLE)).isEqualTo(Group.SINGLE);
        assertThat(NextSeasonRatingRules.groupOf(PatternType.COMPOSITE_SINGLE)).isEqualTo(Group.COMPOSITE_SINGLE);
        for (PatternType other : new PatternType[] {PatternType.COMPOUND, PatternType.DOUBLE, PatternType.TRIPLE}) {
            assertThat(NextSeasonRatingRules.groupOf(other)).isEqualTo(Group.OTHER);
        }
        assertThat(NextSeasonRatingRules.groupOf(PatternType.EXCLUDED)).isNull();
        assertThat(NextSeasonRatingRules.groupOf(null)).isNull();
        assertThat(NextSeasonRatingRules.totalLimit()).isEqualTo(50);
    }
}
