package com.srpfreaks.backend.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

/**
 * 적용한 채보 하나의 전/후 값과 그때 바꾼 필드(D135). 바꾸지 않은 필드도 그때의 값을 전·후에 같게 남긴다.
 * 그래야 되돌릴 때 "적용한 뒤에 또 고쳤는지"를 두 필드 모두로 알 수 있다.
 */
@Getter
@Entity
@Table(name = "next_season_apply_entries")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class NextSeasonApplyEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "next_season_apply_entry_id")
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "next_season_apply_id", nullable = false)
    private NextSeasonApply apply;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "song_difficulty_id", nullable = false)
    private SongDifficulty songDifficulty;

    @Column(name = "tier_changed", nullable = false)
    private boolean tierChanged;

    @Column(name = "before_tier", precision = 3, scale = 1)
    private BigDecimal beforeTier;

    @Column(name = "after_tier", precision = 3, scale = 1)
    private BigDecimal afterTier;

    @Column(name = "pattern_changed", nullable = false)
    private boolean patternChanged;

    @Convert(converter = PatternType.DbConverter.class)
    @Column(name = "before_pattern", length = 20)
    private PatternType beforePattern;

    @Convert(converter = PatternType.DbConverter.class)
    @Column(name = "after_pattern", length = 20)
    private PatternType afterPattern;

    /** 지금 값(entry)을 change로 바꿀 때의 전/후 기록. 값이 실제로 달라지는 필드만 changed다. */
    public static NextSeasonApplyEntry of(NextSeasonApply apply, DifficultyTableEntry entry, NextSeasonChange change) {
        NextSeasonApplyEntry row = new NextSeasonApplyEntry();
        row.apply = apply;
        row.songDifficulty = entry.getSongDifficulty();
        row.beforeTier = entry.getTierLabel();
        row.afterTier = change.tierOver(entry.getTierLabel());
        row.tierChanged = !NextSeasonChange.sameTier(row.beforeTier, row.afterTier);
        row.beforePattern = entry.getPatternType();
        row.afterPattern = change.patternOver(entry.getPatternType());
        row.patternChanged = row.beforePattern != row.afterPattern;
        return row;
    }

    /** 지금 값이 적용한 직후와 같은가. 다르면 그 뒤에 또 고친 채보다. */
    public boolean untouched(DifficultyTableEntry entry) {
        return NextSeasonChange.sameTier(entry.getTierLabel(), afterTier) && entry.getPatternType() == afterPattern;
    }
}
