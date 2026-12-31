package com.srpfreaks.backend.repository;

import org.flywaydb.core.Flyway;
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

            // 이전 앱: V25 파일이 없는 폴더로 시작한다(적용된 V25는 "미래 버전"으로 보고 지나간다)
            for (Resource file : new PathMatchingResourcePatternResolver().getResources("classpath:db/migration/V*.sql")) {
                String name = file.getFilename();
                if (Integer.parseInt(name.substring(1, name.indexOf("__"))) <= 24) {
                    try (InputStream in = file.getInputStream()) {
                        Files.copy(in, oldMigrations.resolve(name));
                    }
                }
            }
            Flyway oldApp = flyway("filesystem:" + oldMigrations, "latest");
            oldApp.validate();
            assertThat(oldApp.migrate().migrationsExecuted).isZero();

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
}
