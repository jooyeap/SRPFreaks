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
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 다음 시즌 미리보기 API(D131)와 테스터 표시(D132)의 권한, "본인 기록만"을 실제 서버 + 실제 MySQL로 확인한다.
 * 필터(토큰 종류) -> 주소 규칙 -> 메서드 권한 -> 서비스(TesterAccessPolicy)까지 한 번에 지나가야 해서 가짜 객체를 쓰지 않는다.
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
    private static final String PATH = "/api/v1/next-season-rating";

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

    // ---- 모드용 조회 (D133)

    private Long chartOf(String title) {
        return em.createQuery("select d.id from SongDifficulty d where d.song.title = :title", Long.class)
                .setParameter("title", title).getSingleResult();
    }

    @Test
    void 모드용_조회는_비로그인_401_USER_403_ADMIN은_본인_기록만이다() throws Exception {
        String preview = "/preview?songDifficultyId=" + chartOf("관리자 곡") + "&achievement=95.18";
        for (String path : new String[] {"/candidates", "/charts?tier=6.0", preview}) {
            assertThat(get(PATH + path, null).statusCode()).as(path).isEqualTo(401);
            assertThat(get(PATH + path, jwtTokenProvider.generateAccessToken(userId)).statusCode()).as(path).isEqualTo(403);
            HttpResponse<String> response = get(PATH + path + (path.contains("?") ? "&" : "?") + "userId=" + userId,
                    jwtTokenProvider.generateAccessToken(adminId));
            assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
            assertThat(response.body()).as(path).doesNotContain("유저 곡");
        }
        String charts = get(PATH + "/charts?tier=6.0", jwtTokenProvider.generateAccessToken(adminId)).body();
        assertThat(charts).contains("\"songDifficultyId\":" + chartOf("관리자 곡")).contains("\"score\":245.00")
                .doesNotContain("\"songDifficultyId\":" + chartOf("유저 곡"));
    }

    @Test
    void 예상은_기록을_저장하지_않고_잘못된_달성률은_400이다() throws Exception {
        String token = jwtTokenProvider.generateAccessToken(adminId);
        String base = PATH + "/preview?songDifficultyId=" + chartOf("유저 곡") + "&achievement=";
        long before = em.createQuery("select count(r) from OptionRecord r", Long.class).getSingleResult();

        HttpResponse<String> ok = get(base + "80.00&fullCombo=true", token);
        assertThat(ok.body()).contains("\"score\":196.00").contains("\"entered\":true").contains("\"currentRate\":null");

        for (String rate : new String[] {"-0.01", "100.01", "90.123", "abc"}) {
            assertThat(get(base + rate, token).statusCode()).as(rate).isEqualTo(400);
        }
        assertThat(get(base + "0.00", token).statusCode()).isEqualTo(200);
        assertThat(get(base + "100.00", token).statusCode()).isEqualTo(200);
        assertThat(get(PATH + "/preview?songDifficultyId=999999&achievement=90", token).statusCode()).isEqualTo(404);
        assertThat(em.createQuery("select count(r) from OptionRecord r", Long.class).getSingleResult()).isEqualTo(before);
    }

    // ---- 테스터 (D132)

    /** 테스트마다 새 유저를 쓴다. 테스터를 켜고 끄는 값이 다른 테스트로 새지 않게 하려는 것이다. */
    private Long newUser(String key) {
        return new TransactionTemplate(transactionManager).execute(status -> {
            User user = User.create("sub-next-" + key, "next-" + key + "@example.com", "T" + key);
            user.changeProfilePublic(true);
            em.persist(user);
            em.flush();
            return user.getId();
        });
    }

    private int patch(String path, String token, String body) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Authorization", "Bearer " + token).header("Content-Type", "application/json")
                .method("PATCH", HttpRequest.BodyPublishers.ofString(body)).build();
        return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
    }

    private int setTester(Long actorId, Long targetId, boolean tester) throws Exception {
        return patch("/api/v1/admin/users/" + targetId + "/tester", jwtTokenProvider.generateAccessToken(actorId),
                "{\"tester\": " + tester + "}");
    }

    @Test
    void ROOT가_켜면_테스터가_볼_수_있고_끄면_같은_토큰으로_바로_403이다() throws Exception {
        Long id = newUser("onoff");
        String token = jwtTokenProvider.generateAccessToken(id);
        assertThat(get(PATH, token).statusCode()).isEqualTo(403);

        assertThat(setTester(rootId, id, true)).isEqualTo(200);
        assertThat(get(PATH, token).statusCode()).isEqualTo(200);

        assertThat(setTester(rootId, id, false)).isEqualTo(200);
        assertThat(get(PATH, token).statusCode()).isEqualTo(403);

        List<?> actions = em.createQuery("select a.action from AuditLog a where a.targetId = :id order by a.id")
                .setParameter("id", String.valueOf(id)).getResultList();
        assertThat(actions).isEqualTo(List.of("TESTER_GRANT", "TESTER_REVOKE"));
    }

    @Test
    void 차단된_테스터는_쓸_수_없고_차단된_유저는_지정할_수_없다() throws Exception {
        Long id = newUser("block");
        String token = jwtTokenProvider.generateAccessToken(id);
        assertThat(setTester(rootId, id, true)).isEqualTo(200);
        String rootToken = jwtTokenProvider.generateAccessToken(rootId);
        assertThat(patch("/api/v1/admin/users/" + id + "/status", rootToken, "{\"status\": \"BLOCKED\"}")).isEqualTo(200);

        assertThat(get(PATH, token).statusCode()).isEqualTo(401);   // 차단된 유저는 인증 단계에서 이미 거절된다

        assertThat(setTester(rootId, id, false)).isEqualTo(200);
        assertThat(setTester(rootId, id, true)).isEqualTo(400);
    }

    @Test
    void 테스터_지정은_ROOT만_하고_본인이_본인을_켤_수_없다() throws Exception {
        Long id = newUser("self");
        assertThat(setTester(adminId, id, true)).isEqualTo(403);
        assertThat(setTester(id, id, true)).isEqualTo(403);
        assertThat(setTester(rootId, rootId, true)).isEqualTo(403);
        assertThat(patch("/api/v1/admin/users/" + id + "/tester", jwtTokenProvider.generateAccessToken(rootId), "{}")).isEqualTo(400);
        assertThat(get(PATH, jwtTokenProvider.generateAccessToken(id)).statusCode()).isEqualTo(403);
    }

    @Test
    void 테스터_표시는_본인_정보에만_있고_유저_목록과_상세에는_없다() throws Exception {
        Long id = newUser("shown");
        assertThat(setTester(rootId, id, true)).isEqualTo(200);

        assertThat(get("/api/v1/users/me", jwtTokenProvider.generateAccessToken(id)).body()).contains("\"tester\":true");
        String other = jwtTokenProvider.generateAccessToken(userId);
        for (String path : new String[] {"/api/v1/players", "/api/v1/players/" + id}) {
            HttpResponse<String> response = get(path, other);
            assertThat(response.statusCode()).as(path).isEqualTo(200);
            assertThat(response.body()).as(path).contains("Tshown").doesNotContain("\"tester\"");
        }
    }

    @Test
    void 탈퇴하면_테스터_표시도_유저와_함께_사라진다() throws Exception {
        Long id = newUser("leave");
        assertThat(setTester(rootId, id, true)).isEqualTo(200);
        String token = jwtTokenProvider.generateAccessToken(id);

        HttpRequest request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/users/me"))
                .header("Authorization", "Bearer " + token).DELETE().build();
        assertThat(HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.discarding()).statusCode()).isBetween(200, 204);

        Number rows = (Number) em.createNativeQuery("select count(*) from users where user_id = :id")
                .setParameter("id", id).getSingleResult();
        assertThat(rows.intValue()).isZero();
        assertThat(get(PATH, token).statusCode()).isEqualTo(401);
    }

    // ---- 테스터끼리 보기 (D132 개정)

    /** 프로필이 비공개인 유저를 만들고 기록 하나를 넣는다. */
    private Long privateUserWithRecord(String key, String song) {
        return new TransactionTemplate(transactionManager).execute(status -> {
            User user = User.create("sub-next-" + key, "next-" + key + "@example.com", "P" + key);
            em.persist(user);
            DifficultyTable table = em.createQuery("select t from DifficultyTable t", DifficultyTable.class)
                    .setMaxResults(1).getSingleResult();
            record(table, user, song, "95.18", PatternType.SINGLE);
            em.flush();
            return user.getId();
        });
    }

    private HttpResponse<String> asUser(Long id, String path) throws Exception {
        return get(path, jwtTokenProvider.generateAccessToken(id));
    }

    @Test
    void 비공개_테스터도_서로_보이고_응답에_금지_항목이_없다() throws Exception {
        Long viewer = newUser("viewer");
        Long hidden = privateUserWithRecord("hidden", "비공개 곡");
        setTester(rootId, viewer, true);
        setTester(rootId, hidden, true);

        for (Long id : new Long[] {viewer, adminId, rootId}) {
            String list = asUser(id, PATH + "/testers?size=100").body();
            // 테스터와 ADMIN·ROOT가 함께 나오고, 비공개여도 0점이 아니다
            assertThat(list).contains("Phidden", "Tviewer", "NextAdmin", "NextRoot").contains("\"nextScore\":245.00");
            assertThat(list).doesNotContain("NextUser");   // 테스터가 아닌 유저는 없다
            HttpResponse<String> detail = asUser(id, PATH + "/testers/" + hidden);
            assertThat(detail.statusCode()).as(detail.body()).isEqualTo(200);
            assertThat(detail.body()).contains("비공개 곡").contains("Phidden").contains("245.00");
            for (String body : new String[] {list, detail.body()}) {
                assertThat(body).doesNotContain("@example.com").doesNotContain("sub-next")
                        .doesNotContain("\"role\"").doesNotContain("\"tester\"").doesNotContain("\"email\"");
            }
        }
    }

    @Test
    void 테스터가_아닌_사람은_403이고_비로그인은_401이다() throws Exception {
        for (String path : new String[] {PATH + "/testers", PATH + "/testers/" + adminId}) {
            assertThat(get(path, null).statusCode()).as(path).isEqualTo(401);
            assertThat(asUser(userId, path).statusCode()).as(path).isEqualTo(403);
        }
    }

    @Test
    void 대상이_테스터가_아니거나_차단됐거나_없으면_모두_같은_404다() throws Exception {
        Long blocked = newUser("tblock");
        setTester(rootId, blocked, true);
        assertThat(asUser(adminId, PATH + "/testers/" + blocked).statusCode()).isEqualTo(200);
        patch("/api/v1/admin/users/" + blocked + "/status", jwtTokenProvider.generateAccessToken(rootId), "{\"status\": \"BLOCKED\"}");

        for (Long target : new Long[] {userId, blocked, 999_999L}) {
            HttpResponse<String> response = asUser(adminId, PATH + "/testers/" + target);
            assertThat(response.statusCode()).isEqualTo(404);
            assertThat(response.body()).contains("NOT_FOUND").doesNotContain("NextUser").doesNotContain("Ttblock");
        }
        assertThat(asUser(adminId, PATH + "/testers?size=100").body()).doesNotContain("Ttblock");
    }

    @Test
    void 표시를_끄면_바로_목록과_상세에서_빠지고_본인도_볼_수_없다() throws Exception {
        Long id = privateUserWithRecord("off", "꺼질 곡");
        setTester(rootId, id, true);
        assertThat(asUser(adminId, PATH + "/testers?size=100").body()).contains("Poff");

        setTester(rootId, id, false);
        assertThat(asUser(adminId, PATH + "/testers?size=100").body()).doesNotContain("Poff");
        assertThat(asUser(adminId, PATH + "/testers/" + id).statusCode()).isEqualTo(404);
        assertThat(asUser(id, PATH + "/testers").statusCode()).isEqualTo(403);
    }

    @Test
    void 비공개_테스터는_다른_화면에서는_테스터에게도_보이지_않는다() throws Exception {
        Long viewer = newUser("other");
        Long hidden = privateUserWithRecord("secret", "숨은 곡");
        setTester(rootId, viewer, true);
        setTester(rootId, hidden, true);
        Object chartId = em.createQuery("select r.songDifficulty.id from OptionRecord r where r.user.id = :id")
                .setParameter("id", hidden).getSingleResult();

        assertThat(asUser(viewer, "/api/v1/players?size=100").body()).doesNotContain("Psecret");
        assertThat(asUser(viewer, "/api/v1/players/" + hidden).statusCode()).isEqualTo(404);
        assertThat(asUser(viewer, "/api/v1/players/" + hidden + "/compare/rating").statusCode()).isEqualTo(404);
        HttpResponse<String> ranking = asUser(viewer, "/api/v1/difficulties/" + chartId + "/ranking");
        assertThat(ranking.statusCode()).isEqualTo(200);
        assertThat(ranking.body()).doesNotContain("Psecret");
    }
}
