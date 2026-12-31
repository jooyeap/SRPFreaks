package com.srpfreaks.backend.controller;

import com.srpfreaks.backend.entity.DifficultyTable;
import com.srpfreaks.backend.entity.DifficultyTableEntry;
import com.srpfreaks.backend.entity.DifficultyType;
import com.srpfreaks.backend.entity.InstrumentPart;
import com.srpfreaks.backend.entity.NoteOption;
import com.srpfreaks.backend.entity.OptionRecord;
import com.srpfreaks.backend.entity.PatternType;
import com.srpfreaks.backend.entity.Recommend;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.entity.Song;
import com.srpfreaks.backend.entity.SongDifficulty;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.security.JwtTokenProvider;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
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
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 다음 시즌 변경(D135)을 실제 서버 + 실제 MySQL로 확인한다. 가장 중요한 두 가지:
 * (1) 변경을 넣어도 일반 유저와 비로그인이 보는 응답이 한 글자도 달라지지 않는다
 * (2) 조회는 테스터와 ADMIN 이상, 입력과 취소는 ADMIN 이상만 된다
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
class NextSeasonChangeApiTest {

    private static final String READ = "/api/v1/next-season-changes";
    private static final String WRITE = "/api/v1/admin/next-season-changes";

    @Container
    @ServiceConnection
    static MySQLContainer mysql = new MySQLContainer("mysql:8.4");

    @Value("${local.server.port}")
    int port;

    @Autowired PlatformTransactionManager transactionManager;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @PersistenceContext EntityManager em;

    private final HttpClient client = HttpClient.newHttpClient();
    private Long userId;
    private Long testerId;
    private Long adminId;
    private Long rootId;
    private Long tableId;
    private Long songId;
    /** 지금 5.8 단일. 유저·테스터·관리자의 기록이 있다. */
    private Long horizon;
    /** 지금 미정 단일. 테스터의 기록이 있다. */
    private Long undecided;
    /** 지금 6.2 이중. 기록이 없다. */
    private Long melody;
    /** 서열표에 없는 채보. */
    private Long outside;

    @BeforeAll
    void seed() {
        tx(() -> {
            User user = person("user", Role.USER);
            User tester = person("tester", Role.USER);
            tester.grantTester();
            User admin = person("admin", Role.ADMIN);
            User root = person("root", Role.ROOT);
            DifficultyTable table = DifficultyTable.create("SRN+ 서열표", null, NoteOption.SUPER_RANDOM_PLUS);
            em.persist(table);
            SongDifficulty a = chart("Sample Horizon", InstrumentPart.GUITAR);
            SongDifficulty b = chart("예시 곡 하나", InstrumentPart.GUITAR);
            SongDifficulty c = chart("샘플 멜로디", InstrumentPart.BASS);
            SongDifficulty d = SongDifficulty.create(a.getSong(), InstrumentPart.BASS, DifficultyType.EXTREME, new BigDecimal("6.90"));
            em.persist(d);
            entry(table, a, "5.8", PatternType.SINGLE);
            entry(table, b, null, PatternType.SINGLE);
            entry(table, c, "6.2", PatternType.DOUBLE);
            for (User who : List.of(user, tester, admin)) {
                record(who, a, "90.21");
            }
            record(tester, b, "80.00");
            em.flush();
            userId = user.getId();
            testerId = tester.getId();
            adminId = admin.getId();
            rootId = root.getId();
            tableId = table.getId();
            songId = a.getSong().getId();
            horizon = a.getId();
            undecided = b.getId();
            melody = c.getId();
            outside = d.getId();
        });
    }

    @BeforeEach
    void clear() {
        tx(() -> {
            em.createQuery("delete from NextSeasonChange").executeUpdate();
            em.createQuery("delete from AuditLog").executeUpdate();
        });
    }

    private void tx(Runnable work) {
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> work.run());
    }

    private User person(String key, Role role) {
        User user = User.create("sub-change-" + key, "change-" + key + "@example.com", "C" + key, role);
        user.changeProfilePublic(true);
        em.persist(user);
        return user;
    }

    private SongDifficulty chart(String title, InstrumentPart part) {
        Song song = Song.create(title, "아티스트", "test", null);
        em.persist(song);
        SongDifficulty chart = SongDifficulty.create(song, part, DifficultyType.MASTER, new BigDecimal("8.75"));
        em.persist(chart);
        return chart;
    }

    private void entry(DifficultyTable table, SongDifficulty chart, String tier, PatternType pattern) {
        DifficultyTableEntry entry = DifficultyTableEntry.create(table, chart);
        entry.changeTier(tier == null ? null : new BigDecimal(tier), false, null);
        entry.changePattern(pattern, false);
        entry.changeRecommend(Recommend.HIGH, false);
        entry.changeRatingEnabled(true);
        em.persist(entry);
    }

    private void record(User user, SongDifficulty chart, String rate) {
        em.persist(OptionRecord.create(user, chart, NoteOption.SUPER_RANDOM_PLUS, new BigDecimal(rate), false, null, null, null));
    }

    private HttpResponse<String> send(String method, String path, Long actor, String body) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body))
                .header("Content-Type", "application/json");
        if (actor != null) {
            request.header("Authorization", "Bearer " + jwtTokenProvider.generateAccessToken(actor));
        }
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private String get(String path, Long actor) throws Exception {
        HttpResponse<String> response = send("GET", path, actor, null);
        assertThat(response.statusCode()).as("%s -> %s", path, response.body()).isEqualTo(200);
        return response.body();
    }

    private String save(Long chartId, String tier, String pattern) throws Exception {
        HttpResponse<String> response = send("PUT", WRITE + "/" + chartId, adminId, body(tier, pattern));
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return response.body();
    }

    private static String body(String tier, String pattern) {
        return "{\"tierLabel\": " + tier + ", \"pattern\": " + (pattern == null ? "null" : "\"" + pattern + "\"") + "}";
    }

    private List<String> actions() {
        return em.createQuery("select a.action from AuditLog a order by a.id", String.class).getResultList();
    }

    // ---- 새지 않음

    /** 일반 유저와 비로그인이 보는 화면의 응답을 모두 받는다. */
    private Map<String, String> visibleToEveryone() throws Exception {
        List<String> open = List.of(
                "/api/v1/difficulty-tables",
                "/api/v1/difficulty-tables/" + tableId + "/entries?undecided=true&size=20",
                "/api/v1/songs",
                "/api/v1/songs/charts",
                "/api/v1/songs/chart-folders",
                "/api/v1/songs/" + songId,
                "/api/v1/songs/" + songId + "/tier-history",
                "/api/v1/songs/tier-changes",
                "/api/v1/players");
        List<String> signedIn = List.of(
                "/api/v1/difficulty-tables/" + tableId + "/entries?mine=true&undecided=true&size=20",
                "/api/v1/songs/charts",
                "/api/v1/songs/chart-folders",
                "/api/v1/songs/chart-folders?pattern=" + URLEncoder.encode("단일", StandardCharsets.UTF_8),
                "/api/v1/skills/me",
                "/api/v1/skills/me/candidates",
                "/api/v1/skills/me/play-level",
                "/api/v1/players/" + testerId,
                "/api/v1/notifications",
                "/api/v1/notifications/unread-count");
        Map<String, String> bodies = new LinkedHashMap<>();
        for (String path : open) {
            bodies.put("비로그인 " + path, get(path, null));
        }
        // 테스터와 관리자도 다음 시즌 전용 API가 아니면 지금 값만 본다
        for (Long actor : List.of(userId, testerId, adminId)) {
            for (String path : signedIn) {
                bodies.put(actor + " " + path, get(path, actor));
            }
        }
        return bodies;
    }

    @Test
    void 변경을_넣고_고치고_취소해도_다른_화면의_응답은_한_글자도_바뀌지_않는다() throws Exception {
        visibleToEveryone();   // 알림 커서처럼 처음 읽을 때 생기는 값을 먼저 만들어 둔다
        Map<String, String> before = visibleToEveryone();

        save(horizon, "5.7", "복합(단일)");
        save(undecided, "5.2", "단일");
        save(melody, null, "레이팅 제외");
        assertThat(visibleToEveryone()).isEqualTo(before);

        save(horizon, "6.4", "삼중");
        assertThat(send("DELETE", WRITE + "/" + melody, adminId, null).statusCode()).isEqualTo(204);
        assertThat(visibleToEveryone()).isEqualTo(before);

        // 넣어 둔 것은 실제로 있다(아무것도 안 해서 같은 것이 아니다)
        assertThat(get(READ + "/counts", testerId)).contains("\"all\":2");
        assertThat(actions()).doesNotContain("TABLE_ENTRY_CREATE", "TABLE_ENTRY_UPDATE")
                .containsExactly("NEXT_SEASON_CHANGE_SAVE", "NEXT_SEASON_CHANGE_SAVE", "NEXT_SEASON_CHANGE_SAVE",
                        "NEXT_SEASON_CHANGE_SAVE", "NEXT_SEASON_CHANGE_CANCEL");
    }

    // ---- 권한

    @Test
    void 조회는_테스터와_ADMIN_이상만_된다() throws Exception {
        for (String path : List.of(READ, READ + "/counts", "/api/v1/next-season-table/entries")) {
            assertThat(send("GET", path, null, null).statusCode()).as(path).isEqualTo(401);
            assertThat(send("GET", path, userId, null).statusCode()).as(path).isEqualTo(403);
            for (Long actor : List.of(testerId, adminId, rootId)) {
                assertThat(send("GET", path, actor, null).statusCode()).as(path).isEqualTo(200);
            }
        }
    }

    @Test
    void 입력과_취소와_채보_찾기는_ADMIN_이상만_된다() throws Exception {
        String path = WRITE + "/" + horizon;
        String request = body("5.7", "단일");
        String search = WRITE + "/charts?q=sample";
        assertThat(send("PUT", path, null, request).statusCode()).isEqualTo(401);
        assertThat(send("DELETE", path, null, null).statusCode()).isEqualTo(401);
        assertThat(send("GET", search, null, null).statusCode()).isEqualTo(401);
        for (Long actor : List.of(userId, testerId)) {
            assertThat(send("PUT", path, actor, request).statusCode()).isEqualTo(403);
            assertThat(send("DELETE", path, actor, null).statusCode()).isEqualTo(403);
            assertThat(send("GET", search, actor, null).statusCode()).isEqualTo(403);
        }
        assertThat(get(READ + "/counts", adminId)).contains("\"all\":0");
        for (Long actor : List.of(adminId, rootId)) {
            assertThat(send("PUT", path, actor, request).statusCode()).isEqualTo(200);
            assertThat(send("GET", search, actor, null).statusCode()).isEqualTo(200);
            assertThat(send("DELETE", path, actor, null).statusCode()).isEqualTo(204);
        }
    }

    // ---- 목록과 개수

    @Test
    void 목록은_최근에_고친_것이_먼저이고_필터와_개수가_맞는다() throws Exception {
        save(horizon, "5.7", "복합(단일)");
        save(melody, "6.2", "삼중");
        save(undecided, "5.2", "단일");

        // 난이도 = horizon·undecided, 속성 = horizon·melody, 테스터의 기록 = horizon·undecided, 관리자의 기록 = horizon
        assertThat(get(READ + "/counts", testerId)).isEqualTo("{\"all\":3,\"tier\":2,\"pattern\":2,\"mine\":2}");
        assertThat(get(READ + "/counts", adminId)).isEqualTo("{\"all\":3,\"tier\":2,\"pattern\":2,\"mine\":1}");

        String all = get(READ, testerId);
        assertThat(all.indexOf("예시 곡 하나")).isLessThan(all.indexOf("샘플 멜로디"));
        assertThat(all.indexOf("샘플 멜로디")).isLessThan(all.indexOf("Sample Horizon"));
        assertThat(all).contains("\"beforeTier\":5.8,\"afterTier\":5.7,\"beforePattern\":\"단일\",\"afterPattern\":\"복합(단일)\"")
                .contains("\"beforeTier\":null,\"afterTier\":5.2").contains("\"created\":false")
                .doesNotContain("Cadmin").doesNotContain("actor").doesNotContain("@example.com");
        assertThat(get(READ + "?filter=TIER", testerId)).doesNotContain("샘플 멜로디").contains("\"totalElements\":2");
        assertThat(get(READ + "?filter=PATTERN", testerId)).doesNotContain("예시 곡 하나").contains("\"totalElements\":2");
        assertThat(get(READ + "?filter=MINE", adminId)).contains("Sample Horizon").contains("\"totalElements\":1");
        assertThat(get(READ + "?songId=" + songId, testerId)).contains("Sample Horizon").contains("\"totalElements\":1");
        assertThat(get(READ + "?size=1&page=1", testerId)).contains("샘플 멜로디").doesNotContain("Sample Horizon")
                .contains("\"totalPages\":3");
        assertThat(send("GET", READ + "?filter=NONE", testerId, null).statusCode()).isEqualTo(400);

        // 다시 고치면 맨 위로 온다
        save(horizon, "5.6", "복합(단일)");
        String again = get(READ, testerId);
        assertThat(again.indexOf("Sample Horizon")).isLessThan(again.indexOf("예시 곡 하나"));
    }

    @Test
    void 지금_값과_같게_넣으면_변경이_지워지고_같은_필드는_지금_값을_따라간다() throws Exception {
        save(horizon, "5.7", "단일");
        assertThat(get(READ + "/counts", testerId)).contains("\"tier\":1,\"pattern\":0");
        save(horizon, "5.8", "단일");
        assertThat(get(READ + "/counts", testerId)).contains("\"all\":0");
        assertThat(actions()).containsExactly("NEXT_SEASON_CHANGE_SAVE", "NEXT_SEASON_CHANGE_CANCEL");

        // 난이도만 바꿔 두면, 지금 시즌에서 고친 속성은 그대로 따라온다
        save(horizon, "5.7", "단일");
        now(horizon, "5.8", PatternType.TRIPLE);
        try {
            assertThat(get(READ, testerId)).contains("\"beforePattern\":\"삼중\",\"afterPattern\":\"삼중\"");
            // 지금 시즌에서 먼저 같은 난이도로 고치면 변경으로 세지 않는다
            now(horizon, "5.7", PatternType.TRIPLE);
            assertThat(get(READ + "/counts", testerId)).contains("\"all\":0");
            assertThat(get(READ, testerId)).contains("\"totalElements\":0");
        } finally {
            now(horizon, "5.8", PatternType.SINGLE);
        }
    }

    /** 지금 시즌의 값을 직접 고친다. */
    private void now(Long chartId, String tier, PatternType pattern) {
        tx(() -> {
            DifficultyTableEntry entry = em.createQuery("select e from DifficultyTableEntry e where e.songDifficulty.id = :id",
                    DifficultyTableEntry.class).setParameter("id", chartId).getSingleResult();
            entry.changeTier(new BigDecimal(tier), false, null);
            entry.changePattern(pattern, false);
        });
    }

    @Test
    void 삭제된_채보의_변경은_목록과_개수와_계산에서_빠진다() throws Exception {
        save(horizon, "5.7", "단일");
        deleted(horizon, true);
        try {
            assertThat(get(READ + "/counts", testerId)).contains("\"all\":0");
            assertThat(get(READ, testerId)).doesNotContain("Sample Horizon");
            assertThat(get("/api/v1/next-season-rating", testerId)).doesNotContain("Sample Horizon");
        } finally {
            deleted(horizon, false);
        }
    }

    private void deleted(Long chartId, boolean value) {
        tx(() -> em.createNativeQuery("UPDATE song_difficulties SET is_deleted = :value WHERE song_difficulty_id = :id")
                .setParameter("value", value).setParameter("id", chartId).executeUpdate());
    }

    // ---- 입력 검증

    @Test
    void 잘못된_값은_400이고_서열표에_없는_채보는_넣을_수_없다() throws Exception {
        for (String bad : List.of(body("5.75", "단일"), body("-0.1", "단일"), body("100.0", "단일"), body("5.7", "사중"))) {
            assertThat(send("PUT", WRITE + "/" + horizon, adminId, bad).statusCode()).as(bad).isEqualTo(400);
        }
        assertThat(send("PUT", WRITE + "/" + outside, adminId, body("5.7", "단일")).statusCode()).isEqualTo(400);
        assertThat(send("PUT", WRITE + "/999999", adminId, body("5.7", "단일")).statusCode()).isEqualTo(404);
        assertThat(send("DELETE", WRITE + "/" + horizon, adminId, null).statusCode()).isEqualTo(204);   // 없는 변경의 취소는 그냥 지나간다
        assertThat(actions()).isEmpty();
    }

    @Test
    void 채보_찾기는_지금_값과_다음_시즌_값을_함께_주고_서열표에_없으면_알린다() throws Exception {
        save(horizon, "5.7", "복합(단일)");

        String found = get(WRITE + "/charts?q=HORIZON", adminId);

        assertThat(found).contains("\"totalElements\":1").contains("\"songDifficultyId\":" + horizon)
                .contains("\"inTable\":true,\"tier\":5.8,\"pattern\":\"단일\",\"changed\":true,\"nextTier\":5.7,\"nextPattern\":\"복합(단일)\"")
                .contains("\"inTable\":false,\"tier\":null,\"pattern\":null,\"changed\":false");
        assertThat(get(WRITE + "/charts?q=", adminId)).contains("\"totalElements\":0");
    }

    // ---- 계산

    @Test
    void 다음_시즌_점수만_바뀐_값으로_나오고_테스터_목록과_상세도_같다() throws Exception {
        String before = get("/api/v1/next-season-rating", testerId);
        // 5.8 단일 90.21% = 203.03. 미정 채보는 아직 없다
        assertThat(before).contains("\"totalScore\":203.03").doesNotContain("예시 곡 하나");
        String current = before.substring(before.indexOf("\"current\""), before.indexOf("\"next\""));

        save(horizon, "5.7", "복합(단일)");
        save(undecided, "5.2", "단일");

        String after = get("/api/v1/next-season-rating", testerId);
        // 190.23 + 5.2 단일 80.00%(7 × 12.8 + 3 = 92.60) = 282.83
        assertThat(after).contains("\"totalScore\":282.83").contains("\"score\":190.23").contains("\"score\":92.60")
                .contains("\"currentScore\":251.56").contains(current);
        assertThat(get("/api/v1/next-season-rating/testers/" + testerId, adminId)).contains("\"totalScore\":282.83");
        assertThat(get("/api/v1/next-season-rating/testers", adminId)).contains("\"nextScore\":282.83").contains("\"nextScore\":190.23");
        assertThat(get("/api/v1/next-season-rating/charts?tier=5.7", testerId)).contains("\"score\":190.23");
        assertThat(get("/api/v1/next-season-rating/charts?tier=5.8", testerId)).contains("\"charts\":[]");
        assertThat(get("/api/v1/next-season-rating/preview?songDifficultyId=" + horizon + "&achievement=90.21", testerId))
                .contains("\"score\":190.23");
    }

    // ---- 다음 시즌 서열표

    @Test
    void 다음_시즌_서열표는_바뀐_난이도와_속성으로_묶이고_지금_서열표는_그대로다() throws Exception {
        String table = "/api/v1/next-season-table/entries?size=20";
        String now = get("/api/v1/difficulty-tables/" + tableId + "/entries?mine=true&undecided=true&size=20", testerId);
        // 바뀔 것이 없으면 묶음은 6.2 · 5.8 · 미정이고 바뀐 채보도 없다
        assertThat(get(table, testerId)).contains("\"totalElements\":3").contains("\"incoming\":0,\"outgoing\":0,\"changes\":[]")
                .doesNotContain("\"incoming\":1");

        save(horizon, "6.2", "복합(단일)");
        save(undecided, "5.8", "단일");
        String next = get(table, testerId);

        // 6.2 = 멜로디 + 5.8에서 온 Horizon(내 기록 90.21, S+), 5.8 = 미정에서 온 채보(내 기록 80.00, S). 미정 묶음은 비어서 사라진다
        assertThat(next).contains("\"totalElements\":2")
                .contains("{\"group\":{\"tier\":6.2,\"total\":2,\"recorded\":1,\"exc\":0,\"fc\":0,\"ss\":0,\"sPlus\":1,\"s\":0,\"belowS\":0,\"averageRecorded\":90.21,\"averageWithZero\":45.11")
                .contains("{\"group\":{\"tier\":5.8,\"total\":1,\"recorded\":1,\"exc\":0,\"fc\":0,\"ss\":0,\"sPlus\":0,\"s\":1,\"belowS\":0,\"averageRecorded\":80.00,\"averageWithZero\":80.00")
                .contains("\"incoming\":1,\"outgoing\":0,\"changes\":[{\"songDifficultyId\":" + horizon + ",\"nowTier\":5.8,\"nowPattern\":\"단일\"}]")
                .contains("\"incoming\":1,\"outgoing\":1,\"changes\":[{\"songDifficultyId\":" + undecided + ",\"nowTier\":null,\"nowPattern\":\"단일\"}]")
                .contains("\"pattern\":\"복합(단일)\"");
        assertThat(get("/api/v1/difficulty-tables/" + tableId + "/entries?mine=true&undecided=true&size=20", testerId)).isEqualTo(now);

        // 속성만 바뀌면 들어오고 나간 수에 넣지 않는다
        send("DELETE", WRITE + "/" + horizon, adminId, null);
        send("DELETE", WRITE + "/" + undecided, adminId, null);
        save(melody, "6.2", "삼중");
        assertThat(get(table, testerId)).doesNotContain("\"incoming\":1").doesNotContain("\"outgoing\":1")
                .contains("\"changes\":[{\"songDifficultyId\":" + melody + ",\"nowTier\":6.2,\"nowPattern\":\"이중\"}]");
    }

    @Test
    void 레이팅_반영을_끈_채보는_난이도가_생겨도_계속_빠진다() throws Exception {
        rated(undecided, false);
        try {
            save(undecided, "5.2", "단일");
            assertThat(get("/api/v1/next-season-rating", testerId)).doesNotContain("예시 곡 하나").contains("\"totalScore\":203.03");
        } finally {
            rated(undecided, true);
        }
    }

    private void rated(Long chartId, boolean value) {
        tx(() -> em.createNativeQuery("UPDATE difficulty_table_entries SET rating_enabled = :value WHERE song_difficulty_id = :id")
                .setParameter("value", value).setParameter("id", chartId).executeUpdate());
    }
}
