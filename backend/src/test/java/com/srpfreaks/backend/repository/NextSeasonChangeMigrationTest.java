package com.srpfreaks.backend.repository;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V25(다음 시즌 변경, D135)가 기존 서열표를 건드리지 않고, V25를 모르는 이전 버전의 앱도 그대로 도는지 확인한다.
 * V26(추천도·레이팅 반영 추가)은 V25까지만 아는 이전 앱이 그대로 읽고 쓰는지 본다.
 * 방식은 TesterMigrationTest(V24)와 같다. Docker가 필요하다.
 */
@Testcontainers
class NextSeasonChangeMigrationTest {

    @Container
    static MySQLContainer mysql = new MySQLContainer("mysql:8.4");

    @TempDir
    Path oldMigrations;

    private Flyway flyway(String location, String target) {
        return Flyway.configure()
                .dataSource(mysql.getJdbcUrl(), mysql.getUsername(), mysql.getPassword())
                .locations(location).target(target).load();
    }

    /** 두 테스트가 같은 DB를 서로 다른 버전까지 올리므로 매번 비우고 시작한다. */
    @BeforeEach
    void clean() {
        Flyway.configure().dataSource(mysql.getJdbcUrl(), mysql.getUsername(), mysql.getPassword())
                .cleanDisabled(false).load().clean();
    }

    private static List<String> rows(Statement statement, String sql) throws Exception {
        List<String> rows = new ArrayList<>();
        try (ResultSet rs = statement.executeQuery(sql)) {
            while (rs.next()) {
                StringBuilder row = new StringBuilder();
                for (int i = 1; i <= rs.getMetaData().getColumnCount(); i++) {
                    row.append(rs.getString(i)).append('|');
                }
                rows.add(row.toString());
            }
        }
        return rows;
    }

    /** 이전 앱이 쓰는 것과 같은 INSERT(V25의 표를 모른다). */
    private static void insertEntry(Statement statement, long id) throws Exception {
        statement.executeUpdate("INSERT INTO songs (song_id, title, source, created_at, updated_at) VALUES ("
                + id + ", '곡" + id + "', 'test', UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))");
        statement.executeUpdate("INSERT INTO song_difficulties (song_difficulty_id, song_id, instrument_part, difficulty_type, level, created_at, updated_at)"
                + " VALUES (" + id + ", " + id + ", 'GUITAR', 'MASTER', 9.50, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))");
        statement.executeUpdate("INSERT INTO difficulty_table_entries (difficulty_table_id, song_difficulty_id, tier_label, pattern_type, created_at, updated_at)"
                + " VALUES (900, " + id + ", 5.8, '단일', UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))");
    }

    @Test
    void 기존_서열표는_그대로이고_이전_앱도_그대로_돈다() throws Exception {
        String entries = "SELECT * FROM difficulty_table_entries ORDER BY difficulty_table_entry_id";
        String columns = "SHOW COLUMNS FROM difficulty_table_entries";
        flyway("classpath:db/migration", "24").migrate();
        try (Connection connection = DriverManager.getConnection(mysql.getJdbcUrl(), mysql.getUsername(), mysql.getPassword());
             Statement statement = connection.createStatement()) {
            statement.executeUpdate("INSERT INTO difficulty_tables (difficulty_table_id, name, note_option, status, revision, created_at, updated_at)"
                    + " VALUES (900, '시험 표', 'SUPER_RANDOM_PLUS', 'ACTIVE', 1, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))");
            insertEntry(statement, 901);
            List<String> beforeRows = rows(statement, entries);
            List<String> beforeColumns = rows(statement, columns);

            flyway("classpath:db/migration", "25").migrate();
            assertThat(rows(statement, entries)).isEqualTo(beforeRows);
            assertThat(rows(statement, columns)).isEqualTo(beforeColumns);
            assertThat(rows(statement, "SELECT COUNT(*) FROM next_season_changes")).containsExactly("0|");

            oldAppStarts(24);

            insertEntry(statement, 902);
            statement.executeUpdate("UPDATE difficulty_table_entries SET tier_label = 5.9 WHERE song_difficulty_id = 902");
            // 새 앱이 넣어 둔 변경이 있어도 이전 앱의 하드 삭제가 막히지 않는다(ON DELETE CASCADE)
            statement.executeUpdate("INSERT INTO next_season_changes (difficulty_table_id, song_difficulty_id, tier_changed, tier_label, created_at, updated_at)"
                    + " VALUES (900, 902, TRUE, 6.0, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))");
            statement.executeUpdate("DELETE FROM songs WHERE song_id = 902");
            assertThat(rows(statement, "SELECT COUNT(*) FROM next_season_changes")).containsExactly("0|");
            assertThat(rows(statement, entries)).isEqualTo(beforeRows);
        }
    }

    /** 이전 앱: known보다 새 파일이 없는 폴더로 시작한다(적용된 새 버전은 "미래 버전"으로 보고 지나간다). */
    private void oldAppStarts(int known) throws Exception {
        for (Resource file : new PathMatchingResourcePatternResolver().getResources("classpath:db/migration/V*.sql")) {
            String name = file.getFilename();
            if (Integer.parseInt(name.substring(1, name.indexOf("__"))) <= known) {
                try (InputStream in = file.getInputStream()) {
                    Files.copy(in, oldMigrations.resolve(name));
                }
            }
        }
        Flyway oldApp = flyway("filesystem:" + oldMigrations, "latest");
        oldApp.validate();
        assertThat(oldApp.migrate().migrationsExecuted).isZero();
    }

    @Test
    void V26은_넣어_둔_변경과_적용_기록을_그대로_두고_V25의_앱도_그대로_쓴다() throws Exception {
        String entries = "SELECT * FROM difficulty_table_entries ORDER BY difficulty_table_entry_id";
        String changes = "SELECT next_season_change_id, song_difficulty_id, tier_changed, tier_label, pattern_changed, pattern_type, created_at, updated_at"
                + " FROM next_season_changes ORDER BY next_season_change_id";
        String applied = "SELECT next_season_apply_entry_id, song_difficulty_id, tier_changed, before_tier, after_tier, pattern_changed, before_pattern, after_pattern"
                + " FROM next_season_apply_entries ORDER BY next_season_apply_entry_id";
        flyway("classpath:db/migration", "25").migrate();
        try (Connection connection = DriverManager.getConnection(mysql.getJdbcUrl(), mysql.getUsername(), mysql.getPassword());
             Statement statement = connection.createStatement()) {
            statement.executeUpdate("INSERT INTO difficulty_tables (difficulty_table_id, name, note_option, status, revision, created_at, updated_at)"
                    + " VALUES (900, '시험 표', 'SUPER_RANDOM_PLUS', 'ACTIVE', 1, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))");
            insertEntry(statement, 901);
            insertEntry(statement, 902);
            statement.executeUpdate("INSERT INTO next_season_applies (next_season_apply_id, difficulty_table_id, chart_count, created_at, updated_at)"
                    + " VALUES (900, 900, 2, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))");
            insertOldChange(statement, 901);
            insertOldApplyEntry(statement, 901);
            List<String> beforeEntries = rows(statement, entries);
            List<String> beforeColumns = rows(statement, "SHOW COLUMNS FROM difficulty_table_entries");
            List<String> beforeChanges = rows(statement, changes);
            List<String> beforeApplied = rows(statement, applied);

            flyway("classpath:db/migration", "26").migrate();

            assertThat(rows(statement, entries)).isEqualTo(beforeEntries);
            assertThat(rows(statement, "SHOW COLUMNS FROM difficulty_table_entries")).isEqualTo(beforeColumns);
            assertThat(rows(statement, changes)).isEqualTo(beforeChanges);
            assertThat(rows(statement, applied)).isEqualTo(beforeApplied);

            oldAppStarts(25);
            insertOldChange(statement, 902);
            insertOldApplyEntry(statement, 902);
            // 예전 줄도, 이전 앱이 V26 뒤에 넣은 줄도 새 필드는 "바꾸지 않음"과 "모름"이다
            assertThat(rows(statement, "SELECT COUNT(*) FROM next_season_changes WHERE recommend_changed = FALSE AND recommend IS NULL"
                    + " AND rating_enabled_changed = FALSE AND rating_enabled IS NULL")).containsExactly("2|");
            assertThat(rows(statement, "SELECT COUNT(*) FROM next_season_apply_entries WHERE recommend_changed = FALSE AND before_recommend IS NULL"
                    + " AND after_recommend IS NULL AND rating_enabled_changed = FALSE AND before_rating_enabled IS NULL AND after_rating_enabled IS NULL"))
                    .containsExactly("2|");
        }
    }

    /** V25까지만 아는 앱의 INSERT(새 열을 쓰지 않는다). */
    private static void insertOldChange(Statement statement, long chartId) throws Exception {
        statement.executeUpdate("INSERT INTO next_season_changes (difficulty_table_id, song_difficulty_id, tier_changed, tier_label, pattern_changed,"
                + " pattern_type, created_at, updated_at) VALUES (900, " + chartId + ", TRUE, 6.0, FALSE, NULL, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))");
    }

    private static void insertOldApplyEntry(Statement statement, long chartId) throws Exception {
        statement.executeUpdate("INSERT INTO next_season_apply_entries (next_season_apply_id, song_difficulty_id, tier_changed, before_tier, after_tier,"
                + " pattern_changed, before_pattern, after_pattern) VALUES (900, " + chartId + ", TRUE, 5.8, 5.9, FALSE, '단일', '단일')");
    }
}
