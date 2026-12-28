package com.srpfreaks.backend.controller;

import com.srpfreaks.backend.entity.DifficultyTable;
import com.srpfreaks.backend.entity.DifficultyTableEntry;
import com.srpfreaks.backend.entity.DifficultyType;
import com.srpfreaks.backend.entity.InstrumentPart;
import com.srpfreaks.backend.entity.NoteOption;
import com.srpfreaks.backend.entity.OptionRecord;
import com.srpfreaks.backend.entity.PatternType;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.entity.Song;
import com.srpfreaks.backend.entity.SongDifficulty;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.security.JwtTokenProvider;
import com.srpfreaks.backend.security.RefreshTokenCodec;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;

import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 다음 시즌 미리보기 API(D131)의 권한과 "본인 기록만"을 실제 서버 + 실제 MySQL로 확인한다.
 * 필터(토큰 종류) -> 주소 규칙 -> 메서드 권한 -> 서비스까지 한 번에 지나가야 해서 가짜 객체를 쓰지 않는다.
 * Docker가 필요하다. 비밀값은 다른 통합 테스트와 같은 테스트용 더미 값이다.
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
                "spring.datasource.password=unused",
                "jwt.secret=" + NextSeasonRatingApiTest.SECRET,
                "app.google.client-id=test-client-id.apps.googleusercontent.com"
        })
@Testcontainers
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class NextSeasonRatingApiTest {

    static final String SECRET = "test-only-secret-key-at-least-32-bytes-long";
    private static final String PATH = "/api/v1/admin/next-season-rating";

    @Container
    @ServiceConnection
    static MySQLContainer mysql = new MySQLContainer("mysql:8.4");

    @Value("${local.server.port}")
    int port;

    @Autowired PlatformTransactionManager transactionManager;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @PersistenceContext EntityManager em;

    private Long userId;
    private Long adminId;
    private Long rootId;

    @BeforeAll
    void seed() {
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            User user = User.create("sub-next-user", "next-user@example.com", "NextUser");
            User admin = User.create("sub-next-admin", "next-admin@example.com", "NextAdmin", Role.ADMIN);
            User root = User.create("sub-next-root", "next-root@example.com", "NextRoot", Role.ROOT);
            em.persist(user);
            em.persist(admin);
            em.persist(root);
            DifficultyTable table = DifficultyTable.create("SRN+ 서열표", null, NoteOption.SUPER_RANDOM_PLUS);
            em.persist(table);
            record(table, user, "유저 곡", "95.18", PatternType.SINGLE);
            record(table, admin, "관리자 곡", "95.18", PatternType.COMPOSITE_SINGLE);
            em.flush();
            userId = user.getId();
            adminId = admin.getId();
            rootId = root.getId();
        });
    }

    /** 곡·채보·서열표 항목(기준 6.0)을 만들고 그 유저의 기록 하나를 넣는다. */
    private void record(DifficultyTable table, User user, String title, String rate, PatternType pattern) {
        Song song = Song.create(title, "아티스트", "test", user);
        em.persist(song);
        SongDifficulty chart = SongDifficulty.create(song, InstrumentPart.GUITAR, DifficultyType.MASTER, new BigDecimal("9.50"));
        em.persist(chart);
        DifficultyTableEntry entry = DifficultyTableEntry.create(table, chart);
        entry.changeTier(new BigDecimal("6.0"), false, null);
        entry.changePattern(pattern, false);
        entry.changeRatingEnabled(true);
        em.persist(entry);
        em.persist(OptionRecord.create(user, chart, NoteOption.SUPER_RANDOM_PLUS, new BigDecimal(rate), false, null, null, null));
    }

    private HttpResponse<String> get(String path, String token) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).GET();
        if (token != null) {
            request.header("Authorization", "Bearer " + token);
        }
        return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void 비로그인은_401이고_USER는_403이다() throws Exception {
        assertThat(get(PATH, null).statusCode()).isEqualTo(401);
        assertThat(get(PATH, jwtTokenProvider.generateAccessToken(userId)).statusCode()).isEqualTo(403);
    }

    @Test
    void ADMIN은_본인_기록만_보고_유저_id를_보내도_무시된다() throws Exception {
        HttpResponse<String> response = get(PATH + "?userId=" + userId, jwtTokenProvider.generateAccessToken(adminId));

        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        assertThat(response.body())
                .contains("관리자 곡").doesNotContain("유저 곡")
                .contains("\"key\":\"COMPOSITE_SINGLE\"")
                .contains("\"score\":245.00")                       // T6.0, 95.18%
                .doesNotContain("next-admin@example.com").doesNotContain("NextAdmin");
    }

    @Test
    void ROOT도_볼_수_있고_기록이_없으면_빈_목록이다() throws Exception {
        HttpResponse<String> response = get(PATH, jwtTokenProvider.generateAccessToken(rootId));

        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        assertThat(response.body()).doesNotContain("관리자 곡").doesNotContain("유저 곡");
    }

    @Test
    void refresh_토큰으로는_부를_수_없다() throws Exception {
        assertThat(get(PATH, RefreshTokenCodec.generate()).statusCode()).isEqualTo(401);

        String refreshJwt = Jwts.builder()
                .issuer("srpfreaks").subject(String.valueOf(adminId)).claim("typ", "refresh")
                .issuedAt(new Date()).expiration(Date.from(Instant.now().plusSeconds(600)))
                .signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8)), Jwts.SIG.HS256)
                .compact();
        assertThat(get(PATH, refreshJwt).statusCode()).isEqualTo(401);
    }
}
