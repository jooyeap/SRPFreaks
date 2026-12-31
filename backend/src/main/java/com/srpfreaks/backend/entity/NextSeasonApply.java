package com.srpfreaks.backend.entity;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * 다음 시즌 변경을 지금 서열표에 적용한 기록 한 번(D135). 되돌리기에 쓰려고 채보마다 전/후 값을 함께 남긴다.
 * 되돌리면 revertedAt이 차고 다시 되돌릴 수 없다. 누가 했는지는 audit_logs에만 있다.
 */
@Getter
@Entity
@Table(name = "next_season_applies")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class NextSeasonApply extends BaseTimeEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "next_season_apply_id")
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "difficulty_table_id", nullable = false)
    private DifficultyTable difficultyTable;

    @Column(name = "chart_count", nullable = false)
    private int chartCount;

    @Column(name = "reverted_at")
    private Instant revertedAt;

    /** 적용과 함께만 만들어지고 따로 고치지 않는다. */
    @OneToMany(mappedBy = "apply", cascade = CascadeType.PERSIST)
    private List<NextSeasonApplyEntry> entries = new ArrayList<>();

    public static NextSeasonApply create(DifficultyTable difficultyTable) {
        NextSeasonApply apply = new NextSeasonApply();
        apply.difficultyTable = difficultyTable;
        return apply;
    }

    public void add(NextSeasonApplyEntry entry) {
        entries.add(entry);
        chartCount = entries.size();
    }

    public void markReverted(Instant at) {
        this.revertedAt = at;
    }
}
