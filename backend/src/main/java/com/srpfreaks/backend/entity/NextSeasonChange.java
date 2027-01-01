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
 * 다음 시즌에 바꿀 채보 하나의 기준 난이도·속성·추천도·레이팅 반영(D135). 적용하기 전에는 테스터의 다음 시즌 화면에만 쓴다.
 * 지금 서열표(DifficultyTableEntry)와 다른 테이블이라, 이 값을 읽지 않는 화면에는 새어 나갈 길이 없다.
 *
 * 필드마다 "바꾸는지"를 따로 둔다: 값이 null인 것은 "미정으로 바꿈"일 수 있고, 바꾸지 않는 필드는 지금 값을 따라가야 한다.
 */
@Getter
@Entity
@Table(name = "next_season_changes")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class NextSeasonChange extends BaseTimeEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "next_season_change_id")
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "difficulty_table_id", nullable = false)
    private DifficultyTable difficultyTable;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "song_difficulty_id", nullable = false)
    private SongDifficulty songDifficulty;

    @Column(name = "tier_changed", nullable = false)
    private boolean tierChanged;

    @Column(name = "tier_label", precision = 3, scale = 1)
    private BigDecimal tierLabel;

    @Column(name = "pattern_changed", nullable = false)
    private boolean patternChanged;

    @Convert(converter = PatternType.DbConverter.class)
    @Column(name = "pattern_type", length = 20)
    private PatternType patternType;

    @Column(name = "recommend_changed", nullable = false)
    private boolean recommendChanged;

    @Convert(converter = Recommend.DbConverter.class)
    @Column(name = "recommend", length = 10)
    private Recommend recommend;

    @Column(name = "rating_enabled_changed", nullable = false)
    private boolean ratingEnabledChanged;

    /** 바꿀 반영 스위치 값. 바꾸지 않으면 null이다. */
    @Column(name = "rating_enabled")
    private Boolean ratingEnabled;

    private NextSeasonChange(DifficultyTable difficultyTable, SongDifficulty songDifficulty) {
        this.difficultyTable = difficultyTable;
        this.songDifficulty = songDifficulty;
    }

    public static NextSeasonChange create(DifficultyTable difficultyTable, SongDifficulty songDifficulty) {
        if (difficultyTable == null || songDifficulty == null) {
            throw new IllegalArgumentException("난이도표와 채보는 필수입니다.");
        }
        return new NextSeasonChange(difficultyTable, songDifficulty);
    }

    /** 기준 난이도를 이 값으로 바꾼다. null이면 미정으로 바꾼다. */
    public void changeTier(BigDecimal tier) {
        this.tierChanged = true;
        this.tierLabel = tier == null ? null : tier.setScale(1);   // 소수 둘째 자리가 있으면 예외(요청 검증이 먼저 막는다)
    }

    /** 기준 난이도는 바꾸지 않는다(지금 값을 따라간다). */
    public void keepTier() {
        this.tierChanged = false;
        this.tierLabel = null;
    }

    /** 속성을 이 값으로 바꾼다. null이면 속성 없음으로 바꾼다. */
    public void changePattern(PatternType pattern) {
        this.patternChanged = true;
        this.patternType = pattern;
    }

    /** 속성은 바꾸지 않는다(지금 값을 따라간다). */
    public void keepPattern() {
        this.patternChanged = false;
        this.patternType = null;
    }

    /** 추천도를 이 값으로 바꾼다. null이면 추천도 없음으로 바꾼다. */
    public void changeRecommend(Recommend value) {
        this.recommendChanged = true;
        this.recommend = value;
    }

    /** 추천도는 바꾸지 않는다(지금 값을 따라간다). */
    public void keepRecommend() {
        this.recommendChanged = false;
        this.recommend = null;
    }

    /** 레이팅 반영 스위치를 이 값으로 바꾼다. */
    public void changeRatingEnabled(boolean value) {
        this.ratingEnabledChanged = true;
        this.ratingEnabled = value;
    }

    /** 레이팅 반영 스위치는 바꾸지 않는다(지금 값을 따라간다). */
    public void keepRatingEnabled() {
        this.ratingEnabledChanged = false;
        this.ratingEnabled = null;
    }

    /** 다음 시즌의 기준 난이도: 바꾸면 바꿀 값, 아니면 지금 값. */
    public BigDecimal tierOver(BigDecimal now) {
        return tierChanged ? tierLabel : now;
    }

    /** 다음 시즌의 속성: 바꾸면 바꿀 값, 아니면 지금 값. */
    public PatternType patternOver(PatternType now) {
        return patternChanged ? patternType : now;
    }

    /** 다음 시즌의 추천도: 바꾸면 바꿀 값, 아니면 지금 값. */
    public Recommend recommendOver(Recommend now) {
        return recommendChanged ? recommend : now;
    }

    /** 다음 시즌의 레이팅 반영: 바꾸면 바꿀 값, 아니면 지금 값. */
    public boolean ratingEnabledOver(boolean now) {
        return ratingEnabledChanged ? Boolean.TRUE.equals(ratingEnabled) : now;
    }

    /** 기준 난이도 비교. 5.7과 5.70은 같고, 미정(null)끼리도 같다. */
    public static boolean sameTier(BigDecimal a, BigDecimal b) {
        return a == null || b == null ? a == b : a.compareTo(b) == 0;
    }
}
