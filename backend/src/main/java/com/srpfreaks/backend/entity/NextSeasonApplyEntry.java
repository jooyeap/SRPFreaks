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
 * 그래야 되돌릴 때 "적용한 뒤에 또 고쳤는지"를 네 필드 모두로 알 수 있다.
 * V26 전에 적용한 줄에는 추천도와 반영 스위치의 전/후 값이 없다({@link #knowsAllFields}).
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

    @Column(name = "recommend_changed", nullable = false)
    private boolean recommendChanged;

    @Convert(converter = Recommend.DbConverter.class)
    @Column(name = "before_recommend", length = 10)
    private Recommend beforeRecommend;

    @Convert(converter = Recommend.DbConverter.class)
    @Column(name = "after_recommend", length = 10)
    private Recommend afterRecommend;

    @Column(name = "rating_enabled_changed", nullable = false)
    private boolean ratingEnabledChanged;

    @Column(name = "before_rating_enabled")
    private Boolean beforeRatingEnabled;

    @Column(name = "after_rating_enabled")
    private Boolean afterRatingEnabled;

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
        row.beforeRecommend = entry.getRecommend();
        row.afterRecommend = change.recommendOver(entry.getRecommend());
        row.recommendChanged = row.beforeRecommend != row.afterRecommend;
        row.beforeRatingEnabled = entry.isRatingEnabled();
        row.afterRatingEnabled = change.ratingEnabledOver(entry.isRatingEnabled());
        row.ratingEnabledChanged = !row.beforeRatingEnabled.equals(row.afterRatingEnabled);
        return row;
    }

    /** 바꾸는 필드만 적용 후 값으로 고친다. 고친 값의 "?" 표시는 평소 수정처럼 해제한다. */
    public void applyTo(DifficultyTableEntry entry) {
        write(entry, afterTier, afterPattern, afterRecommend, afterRatingEnabled);
    }

    /** 그때 바꾼 필드만 적용 전 값으로 되돌린다. */
    public void revertOn(DifficultyTableEntry entry) {
        write(entry, beforeTier, beforePattern, beforeRecommend, beforeRatingEnabled);
    }

    private void write(DifficultyTableEntry entry, BigDecimal tier, PatternType pattern, Recommend recommend, Boolean ratingEnabled) {
        if (tierChanged) {
            entry.changeTier(tier, false, entry.getTierOrder());
        }
        if (patternChanged) {
            entry.changePattern(pattern, false);
        }
        if (recommendChanged) {
            entry.changeRecommend(recommend, false);
        }
        if (ratingEnabledChanged) {
            entry.changeRatingEnabled(ratingEnabled);
        }
    }

    /** 되돌린 변경을 대기 목록에 다시 넣을 때의 값. 그때 바꾼 필드만 담는다. */
    public NextSeasonChange toChange(DifficultyTable table) {
        NextSeasonChange change = NextSeasonChange.create(table, songDifficulty);
        if (tierChanged) {
            change.changeTier(afterTier);
        }
        if (patternChanged) {
            change.changePattern(afterPattern);
        }
        if (recommendChanged) {
            change.changeRecommend(afterRecommend);
        }
        if (ratingEnabledChanged) {
            change.changeRatingEnabled(afterRatingEnabled);
        }
        return change;
    }

    /**
     * 네 필드의 값이 모두 적힌 줄인가. 반영 스위치에는 "값 없음"이 없어서, 비어 있으면 V26 전에 적용한 줄이다.
     * 추천도는 null이 "추천도 없음"일 수 있어 이 판단에 쓸 수 없다.
     */
    private boolean knowsAllFields() {
        return afterRatingEnabled != null;
    }

    /**
     * 지금 값이 적용한 직후와 같은가. 다르면 그 뒤에 또 고친 채보다.
     * V26 전의 줄은 적용 직후의 추천도와 반영 스위치를 모르므로 아는 두 필드만 견준다(모르는 값을 "또 고쳤다"로 보지 않는다).
     */
    public boolean untouched(DifficultyTableEntry entry) {
        return NextSeasonChange.sameTier(entry.getTierLabel(), afterTier) && entry.getPatternType() == afterPattern
                && (!knowsAllFields()
                        || (entry.getRecommend() == afterRecommend && entry.isRatingEnabled() == afterRatingEnabled));
    }
}
