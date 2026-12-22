package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.entity.AchievementStage;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** 곡 상세 히스토그램 구간(D123)의 경계: 달성 단계 규칙({@link AchievementStage})과 같은 자리에서 갈려야 한다. */
class RateBinTest {

    private static RateBin of(String rate) {
        return RateBin.of(new BigDecimal(rate));
    }

    @Test
    void 경계_값이_각각_맞는_구간에_들어간다() {
        assertThat(of("0.00")).isEqualTo(RateBin.LT80);
        assertThat(of("79.99")).isEqualTo(RateBin.LT80);
        assertThat(of("80.00")).isEqualTo(RateBin.S);
        assertThat(of("87.49")).isEqualTo(RateBin.S);
        assertThat(of("87.50")).isEqualTo(RateBin.SP);
        assertThat(of("94.99")).isEqualTo(RateBin.SP);
        assertThat(of("95.00")).isEqualTo(RateBin.SS);
        assertThat(of("99.99")).isEqualTo(RateBin.SS);
        assertThat(of("100.00")).isEqualTo(RateBin.MAX);
    }

    @Test
    void 구간_경계는_달성_단계_규칙과_어긋나지_않는다() {
        // 80 미만은 S 미만 단계(A/B/C), 80~87.49 = S, 87.50~94.99 = S+, 95 이상 100 미만 = SS(풀콤보 제외), 100 = EXC
        assertThat(AchievementStage.of(new BigDecimal("79.99"), false)).isEqualTo(AchievementStage.A);
        assertThat(AchievementStage.of(new BigDecimal("80.00"), false)).isEqualTo(AchievementStage.S);
        assertThat(AchievementStage.of(new BigDecimal("87.50"), false)).isEqualTo(AchievementStage.S_PLUS);
        assertThat(AchievementStage.of(new BigDecimal("95.00"), false)).isEqualTo(AchievementStage.SS);
        assertThat(AchievementStage.of(new BigDecimal("100.00"), false)).isEqualTo(AchievementStage.EXC);
    }

    @Test
    void bin_값은_화이트리스트이고_밖의_값은_400이다() {
        assertThat(RateBin.parse("lt80")).isEqualTo(RateBin.LT80);
        assertThat(RateBin.parse("s")).isEqualTo(RateBin.S);
        assertThat(RateBin.parse("sp")).isEqualTo(RateBin.SP);
        assertThat(RateBin.parse("ss")).isEqualTo(RateBin.SS);
        assertThat(RateBin.parse("max")).isEqualTo(RateBin.MAX);
        for (String bad : new String[] {"", "LT80", "S+", "fc", "1; DROP"}) {
            assertThatThrownBy(() -> RateBin.parse(bad)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.VALIDATION_ERROR);
        }
    }
}
