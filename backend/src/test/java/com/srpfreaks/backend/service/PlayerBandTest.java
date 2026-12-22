package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.entity.PlayerTier;
import org.junit.jupiter.api.Test;
import org.springframework.beans.BeanUtils;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * 플레이어 구간(D124) 정의. DB 없이 구간표를 직접 만들어 경계를 확인한다. 실제 DB 시드와 같은지는 PlayerBandDbTest(Testcontainers)가 본다.
 */
class PlayerBandTest {

    /** DB 시드(V1 + V10 + V23)와 같은 24단계 구간표. */
    static List<PlayerTier> seededTiers() {
        String[][] rows = {
                {"WHITE", "0"}, {"WHITE_GRADIENT", "500"}, {"ORANGE", "1000"}, {"ORANGE_GRADIENT", "1500"}, {"YELLOW", "2000"},
                {"YELLOW_GRADIENT", "2500"}, {"GREEN", "3000"}, {"GREEN_GRADIENT", "3500"}, {"BLUE", "4000"}, {"BLUE_GRADIENT", "4500"},
                {"PURPLE", "5000"}, {"PURPLE_GRADIENT", "5500"}, {"RED", "6000"}, {"RED_GRADIENT", "6500"}, {"BRONZE", "7000"},
                {"SILVER", "7500"}, {"GOLD", "8000"}, {"RAINBOW", "8500"}, {"RAINBOW_GRADIENT", "9000"}, {"IRIDESCENT", "9500"},
                {"SIX_FINGERS", "10000"}, {"MUTANT", "10500"}, {"ALIEN", "11000"}, {"HSB", "11500"}};
        List<PlayerTier> tiers = new ArrayList<>();
        for (int i = 0; i < rows.length; i++) {
            PlayerTier tier = BeanUtils.instantiateClass(PlayerTier.class);
            ReflectionTestUtils.setField(tier, "tierKey", rows[i][0]);
            ReflectionTestUtils.setField(tier, "displayName", rows[i][0]);
            ReflectionTestUtils.setField(tier, "minScore", Integer.parseInt(rows[i][1]));
            ReflectionTestUtils.setField(tier, "sortOrder", i + 1);
            tiers.add(tier);
        }
        return tiers;
    }

    @Test
    void 경계는_구간표에서_읽는다_중은_Bronze부터_고는_Iridescent_다음_티어부터() {
        PlayerBand.Bounds bounds = PlayerBand.boundsOf(seededTiers());

        assertThat(bounds.midMin()).isEqualTo(7000);
        assertThat(bounds.highMin()).isEqualTo(10000);
    }

    @Test
    void 경계_총점_6999와_7000과_9999와_10000이_갈린다() {
        PlayerBand.Bounds bounds = PlayerBand.boundsOf(seededTiers());

        assertThat(bounds.of(new BigDecimal("0"))).isEqualTo(PlayerBand.LOW);
        assertThat(bounds.of(new BigDecimal("6999"))).isEqualTo(PlayerBand.LOW);
        assertThat(bounds.of(new BigDecimal("7000"))).isEqualTo(PlayerBand.MID);
        assertThat(bounds.of(new BigDecimal("9999"))).isEqualTo(PlayerBand.MID);
        assertThat(bounds.of(new BigDecimal("10000"))).isEqualTo(PlayerBand.HIGH);
        assertThat(bounds.of(new BigDecimal("12345.67"))).isEqualTo(PlayerBand.HIGH);
    }

    @Test
    void 소수는_티어처럼_버린다_6999_99는_저_9999_99는_중이다() {
        PlayerBand.Bounds bounds = PlayerBand.boundsOf(seededTiers());

        assertThat(bounds.of(new BigDecimal("6999.99"))).isEqualTo(PlayerBand.LOW);
        assertThat(bounds.of(new BigDecimal("7000.00"))).isEqualTo(PlayerBand.MID);
        assertThat(bounds.of(new BigDecimal("9999.99"))).isEqualTo(PlayerBand.MID);
        assertThat(bounds.of(new BigDecimal("10000.00"))).isEqualTo(PlayerBand.HIGH);
    }

    @Test
    void 구간표의_순서가_섞여도_점수_순서로_읽는다() {
        List<PlayerTier> shuffled = new ArrayList<>(seededTiers());
        Collections.reverse(shuffled);

        assertThat(PlayerBand.boundsOf(shuffled)).isEqualTo(new PlayerBand.Bounds(7000, 10000));
    }

    @Test
    void ROOT가_구간표를_고치면_경계가_따라간다() {
        List<PlayerTier> tiers = seededTiers();
        ReflectionTestUtils.setField(tiers.get(14), "minScore", 7100);   // BRONZE
        ReflectionTestUtils.setField(tiers.get(20), "minScore", 10200);  // IRIDESCENT 다음(6 Fingers)

        assertThat(PlayerBand.boundsOf(tiers)).isEqualTo(new PlayerBand.Bounds(7100, 10200));
    }

    @Test
    void 기준_티어가_구간표에_없으면_예외다() {
        List<PlayerTier> withoutBronze = new ArrayList<>(seededTiers());
        withoutBronze.removeIf(t -> t.getTierKey().equals("BRONZE"));

        assertThatThrownBy(() -> PlayerBand.boundsOf(withoutBronze)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void band_값은_low_mid_high만_받는다() {
        assertThat(PlayerBand.parse("low")).isEqualTo(PlayerBand.LOW);
        assertThat(PlayerBand.parse("mid")).isEqualTo(PlayerBand.MID);
        assertThat(PlayerBand.parse("high")).isEqualTo(PlayerBand.HIGH);
        for (String bad : new String[] {"LOW", "High", "all", "", "1; DROP", "mid "}) {
            assertThatThrownBy(() -> PlayerBand.parse(bad)).isInstanceOf(ApiException.class)
                    .extracting("errorCode").isEqualTo(ErrorCode.VALIDATION_ERROR);
        }
    }
}
