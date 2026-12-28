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

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V24(users.tester, D132)를 실제 MySQL에 적용해 본다.
 *  - 이미 있던 유저는 모두 꺼짐이다.
 *  - 배포를 되돌려도 된다: V23까지만 아는 이전 앱이 V24가 적용된 DB에서 시작하고 유저를 만들 수 있다.
 * Docker가 필요하다.
 */
@Testcontainers
class TesterMigrationTest {

    @Container
    static MySQLContainer mysql = new MySQLContainer("mysql:8.4");

    @TempDir
    Path oldMigrations;

    private Flyway flyway(String location, String target) {
        return Flyway.configure()
                .dataSource(mysql.getJdbcUrl(), mysql.getUsername(), mysql.getPassword())
                .locations(location).target(target).load();
    }

    /** 이전 앱이 쓰는 것과 같은 INSERT(tester 칸을 모른다). */
    private static void insertUser(Statement statement, String key) throws Exception {
        statement.executeUpdate("INSERT INTO users (google_sub, email, role, status, profile_public, rival_notify, tier_notify, created_at, updated_at)"
                + " VALUES ('" + key + "', '" + key + "@example.com', 'USER', 'ACTIVE', FALSE, TRUE, TRUE, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))");
    }

    private static int testers(Statement statement, String where) throws Exception {
        try (ResultSet rs = statement.executeQuery("SELECT COUNT(*) FROM users WHERE " + where)) {
            rs.next();
            return rs.getInt(1);
        }
    }

    @Test
    void 기존_유저는_꺼짐이고_이전_앱도_그대로_돈다() throws Exception {
        flyway("classpath:db/migration", "23").migrate();
        try (Connection connection = DriverManager.getConnection(mysql.getJdbcUrl(), mysql.getUsername(), mysql.getPassword());
             Statement statement = connection.createStatement()) {
            insertUser(statement, "before");

            flyway("classpath:db/migration", "24").migrate();
            assertThat(testers(statement, "tester = FALSE")).isEqualTo(1);

            // 이전 앱: V24 파일이 없는 폴더로 시작한다(적용된 V24는 "미래 버전"으로 보고 지나간다)
            for (Resource file : new PathMatchingResourcePatternResolver().getResources("classpath:db/migration/V*.sql")) {
                String name = file.getFilename();
                if (Integer.parseInt(name.substring(1, name.indexOf("__"))) <= 23) {
                    try (InputStream in = file.getInputStream()) {
                        Files.copy(in, oldMigrations.resolve(name));
                    }
                }
            }
            Flyway oldApp = flyway("filesystem:" + oldMigrations, "latest");
            oldApp.validate();
            assertThat(oldApp.migrate().migrationsExecuted).isZero();

            insertUser(statement, "after");
            assertThat(testers(statement, "tester = FALSE")).isEqualTo(2);
            assertThat(testers(statement, "tester = TRUE")).isZero();
        }
    }
}
