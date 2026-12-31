-- 다음 시즌에 바꿀 난이도·속성을 미리 넣어 두는 곳(D135). 추가만 한다(새 테이블 3개).
-- 지금 서열표(difficulty_table_entries)는 열 하나도 건드리지 않는다. 그래서 적용하기 전에는 이 테이블을 읽지 않는 화면이 달라질 수 없고,
-- 이 테이블을 모르는 이전 버전의 앱도 그대로 돈다.
--
-- next_season_changes: (표, 채보)당 한 줄.
--  - tier_changed / pattern_changed: 그 필드를 바꾸는지. "미정으로 바꿈"(값 NULL)과 "바꾸지 않음"을 구분하고,
--    지금 시즌에서 다른 필드를 고쳐도 적용할 때 예전 값으로 되돌리지 않으려고 필드마다 둔다.
CREATE TABLE next_season_changes (
    next_season_change_id BIGINT       NOT NULL AUTO_INCREMENT,
    difficulty_table_id   BIGINT       NOT NULL,
    song_difficulty_id    BIGINT       NOT NULL,
    tier_changed          BOOLEAN      NOT NULL DEFAULT FALSE,
    tier_label            DECIMAL(3,1) NULL,
    pattern_changed       BOOLEAN      NOT NULL DEFAULT FALSE,
    pattern_type          VARCHAR(20)  NULL,
    created_at            DATETIME(6)  NOT NULL,
    updated_at            DATETIME(6)  NOT NULL,
    PRIMARY KEY (next_season_change_id),
    UNIQUE KEY uk_next_season_changes (difficulty_table_id, song_difficulty_id),
    KEY ix_next_season_changes_song_difficulty (song_difficulty_id),
    CONSTRAINT fk_next_season_changes_table FOREIGN KEY (difficulty_table_id) REFERENCES difficulty_tables (difficulty_table_id) ON DELETE CASCADE,
    CONSTRAINT fk_next_season_changes_song_difficulty FOREIGN KEY (song_difficulty_id) REFERENCES song_difficulties (song_difficulty_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 지금 시즌에 적용한 기록(되돌리기용). 적용 한 번이 한 줄이고, 되돌리면 reverted_at이 찬다.
CREATE TABLE next_season_applies (
    next_season_apply_id BIGINT      NOT NULL AUTO_INCREMENT,
    difficulty_table_id  BIGINT      NOT NULL,
    chart_count          INT         NOT NULL,
    reverted_at          DATETIME(6) NULL,
    created_at           DATETIME(6) NOT NULL,
    updated_at           DATETIME(6) NOT NULL,
    PRIMARY KEY (next_season_apply_id),
    KEY ix_next_season_applies_table (difficulty_table_id),
    CONSTRAINT fk_next_season_applies_table FOREIGN KEY (difficulty_table_id) REFERENCES difficulty_tables (difficulty_table_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 적용한 채보마다 전/후 값과 그때 바꾼 필드.
CREATE TABLE next_season_apply_entries (
    next_season_apply_entry_id BIGINT       NOT NULL AUTO_INCREMENT,
    next_season_apply_id       BIGINT       NOT NULL,
    song_difficulty_id         BIGINT       NOT NULL,
    tier_changed               BOOLEAN      NOT NULL,
    before_tier                DECIMAL(3,1) NULL,
    after_tier                 DECIMAL(3,1) NULL,
    pattern_changed            BOOLEAN      NOT NULL,
    before_pattern             VARCHAR(20)  NULL,
    after_pattern              VARCHAR(20)  NULL,
    PRIMARY KEY (next_season_apply_entry_id),
    UNIQUE KEY uk_next_season_apply_entries (next_season_apply_id, song_difficulty_id),
    KEY ix_next_season_apply_entries_song_difficulty (song_difficulty_id),
    CONSTRAINT fk_next_season_apply_entries_apply FOREIGN KEY (next_season_apply_id) REFERENCES next_season_applies (next_season_apply_id) ON DELETE CASCADE,
    CONSTRAINT fk_next_season_apply_entries_song_difficulty FOREIGN KEY (song_difficulty_id) REFERENCES song_difficulties (song_difficulty_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
