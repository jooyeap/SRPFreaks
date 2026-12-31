package com.srpfreaks.backend.dto;

import com.srpfreaks.backend.entity.DifficultyTableEntry;
import com.srpfreaks.backend.entity.DifficultyType;
import com.srpfreaks.backend.entity.InstrumentPart;
import com.srpfreaks.backend.entity.NextSeasonChange;
import com.srpfreaks.backend.entity.PatternType;
import com.srpfreaks.backend.entity.SongDifficulty;

import java.math.BigDecimal;
import java.util.Objects;

/**
 * 채보 하나의 지금 값과 다음 시즌 값(D135, 관리자 입력 화면). changed가 false면 두 값이 같다.
 * inTable이 false면 서열표에 없는 채보라 다음 시즌 값을 넣을 수 없다.
 */
public record NextSeasonChartResponse(Long songDifficultyId, InstrumentPart part, DifficultyType difficulty, BigDecimal level,
                                      boolean inTable, BigDecimal tier, String pattern, boolean changed,
                                      BigDecimal nextTier, String nextPattern) {

    /** entry가 null이면 서열표에 없는 채보, change가 null이면 넣어 둔 변경이 없는 채보다. */
    public static NextSeasonChartResponse of(SongDifficulty chart, DifficultyTableEntry entry, NextSeasonChange change) {
        BigDecimal tier = entry == null ? null : entry.getTierLabel();
        PatternType pattern = entry == null ? null : entry.getPatternType();
        BigDecimal nextTier = entry == null || change == null ? tier : change.tierOver(tier);
        PatternType nextPattern = entry == null || change == null ? pattern : change.patternOver(pattern);
        boolean changed = !NextSeasonChange.sameTier(tier, nextTier) || !Objects.equals(pattern, nextPattern);
        return new NextSeasonChartResponse(chart.getId(), chart.getInstrumentPart(), chart.getDifficultyType(), chart.getLevel(),
                entry != null, tier, label(pattern), changed, nextTier, label(nextPattern));
    }

    private static String label(PatternType pattern) {
        return pattern == null ? null : pattern.getLabel();
    }
}
