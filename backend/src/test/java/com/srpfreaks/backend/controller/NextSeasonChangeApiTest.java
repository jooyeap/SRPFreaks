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
 * (2) 조회는 테스터와 ADMIN 이상, 입력과 취소는 ADMIN 이상, 적용과 되돌리기는 ROOT만 된다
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
            em.createQuery("delete from NextSeasonApplyEntry").executeUpdate();
            em.createQuery("delete from NextSeasonApply").executeUpdate();
            em.createQuery("delete from AuditLog").executeUpdate();
        });
        now(horizon, "5.8", PatternType.SINGLE);
        now(undecided, null, PatternType.SINGLE);
        now(melody, "6.2", PatternType.DOUBLE);
        for (Long chart : List.of(horizon, undecided, melody)) {
            recommended(chart, "상");
            rated(chart, true);
        }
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

    /** 네 필드를 모두 보낸다(새 화면). body()는 추천도와 레이팅 반영이 없는 옛 화면의 요청이다. */
    private static String fullBody(String tier, String pattern, String recommend, boolean ratingEnabled) {
        String old = body(tier, pattern);
        return old.substring(0, old.length() - 1) + ", \"recommend\": " + (recommend == null ? "null" : "\"" + recommend + "\"")
                + ", \"ratingEnabled\": " + ratingEnabled + "}";
    }

    private String saveAll(Long chartId, String tier, String pattern, String recommend, boolean ratingEnabled) throws Exception {
        HttpResponse<String> response = send("PUT", WRITE + "/" + chartId, adminId, fullBody(tier, pattern, recommend, ratingEnabled));
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return response.body();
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

    @Test
    void 추천도와_레이팅_반영_변경도_적용하기_전에는_새지_않는다() throws Exception {
        rated(undecided, false);
        visibleToEveryone();
        Map<String, String> before = visibleToEveryone();

        saveAll(horizon, "5.8", "단일", "하", false);       // 지금 켜짐 → 다음 시즌 꺼짐
        saveAll(undecided, "5.2", "단일", "중", true);      // 지금 꺼짐 → 다음 시즌 켜짐
        saveAll(melody, "6.2", "이중", null, true);         // 추천도만 없앤다

        assertThat(visibleToEveryone()).isEqualTo(before);
        assertThat(get(READ + "/counts", testerId)).contains("\"all\":3");
        assertThat(actions()).containsOnly("NEXT_SEASON_CHANGE_SAVE");
        assertThat(nowOf(horizon)).isEqualTo("5.8|단일|상|true");
        // 공개 서열표 변경의 줄에는 레이팅 반영이 없다
        assertThat(apply(text(status(), "version")).statusCode()).isEqualTo(200);
        assertThat(get("/api/v1/songs/tier-changes", null)).contains("\"afterRecommend\":\"하\"").doesNotContain("RatingEnabled");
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

    @Test
    void 추천도나_반영만_바뀐_채보는_전체에서만_보이고_네_필드가_지금과_같으면_지워진다() throws Exception {
        saveAll(horizon, "5.8", "단일", "중", true);
        saveAll(melody, "6.2", "이중", "상", false);

        // 내 기록: horizon에만 있다
        assertThat(get(READ + "/counts", testerId)).isEqualTo("{\"all\":2,\"tier\":0,\"pattern\":0,\"mine\":1}");
        assertThat(get(READ + "?filter=TIER", testerId)).contains("\"totalElements\":0");
        assertThat(get(READ + "?filter=PATTERN", testerId)).contains("\"totalElements\":0");
        assertThat(get(READ, testerId))
                .contains("\"beforeRecommend\":\"상\",\"afterRecommend\":\"중\",\"beforeRatingEnabled\":true,\"afterRatingEnabled\":true")
                .contains("\"beforeRecommend\":\"상\",\"afterRecommend\":\"상\",\"beforeRatingEnabled\":true,\"afterRatingEnabled\":false");

        // 지금 시즌에서 먼저 같은 값으로 고치면 세지 않는다
        recommended(horizon, "중");
        rated(melody, false);
        assertThat(get(READ + "/counts", testerId)).contains("\"all\":0");
        recommended(horizon, "상");
        rated(melody, true);

        assertThat(saveAll(horizon, "5.8", "단일", "상", true)).contains("\"changed\":false");
        saveAll(melody, "6.2", "이중", "상", true);
        assertThat(count("NextSeasonChange")).isZero();
    }

    @Test
    void 추천도와_반영이_빠진_옛_화면의_요청은_그_두_필드를_건드리지_않는다() throws Exception {
        // 넣어 둔 변경이 없으면 바뀌지 않는다
        assertThat(save(horizon, "5.7", "단일")).contains("\"recommend\":\"상\",\"nextRecommend\":\"상\",\"ratingEnabled\":true,\"nextRatingEnabled\":true");

        saveAll(horizon, "5.7", "단일", "하", false);
        assertThat(save(horizon, "5.6", "단일")).contains("\"nextTier\":5.6").contains("\"nextRecommend\":\"하\"").contains("\"nextRatingEnabled\":false");
        // 난이도를 지금 값으로 되돌려도 추천도와 반영의 변경이 남아 있어 지우지 않는다
        assertThat(save(horizon, "5.8", "단일")).contains("\"changed\":true").contains("\"nextRecommend\":\"하\"");

        // 명시적 null은 다르다: 추천도는 "없음으로 바꿈"이고, 값이 없을 수 없는 반영은 빠진 것과 같다
        String nulls = "{\"tierLabel\": 5.8, \"pattern\": \"단일\", \"recommend\": null, \"ratingEnabled\": null}";
        HttpResponse<String> cleared = send("PUT", WRITE + "/" + horizon, adminId, nulls);
        assertThat(cleared.body()).contains("\"recommend\":\"상\",\"nextRecommend\":null,\"ratingEnabled\":true,\"nextRatingEnabled\":false");
        assertThat(send("PUT", WRITE + "/" + horizon, adminId, fullBody("5.8", "단일", "최상", true)).statusCode()).isEqualTo(400);
    }

    private void recommended(Long chartId, String value) {
        tx(() -> em.createNativeQuery("UPDATE difficulty_table_entries SET recommend = :value WHERE song_difficulty_id = :id")
                .setParameter("value", value).setParameter("id", chartId).executeUpdate());
    }

    /** 지금 시즌의 값을 직접 고친다. */
    private void now(Long chartId, String tier, PatternType pattern) {
        tx(() -> {
            DifficultyTableEntry entry = em.createQuery("select e from DifficultyTableEntry e where e.songDifficulty.id = :id",
                    DifficultyTableEntry.class).setParameter("id", chartId).getSingleResult();
            entry.changeTier(tier == null ? null : new BigDecimal(tier), false, null);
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
                .contains("\"incoming\":1,\"outgoing\":0,\"changes\":[{\"songDifficultyId\":" + horizon + ",\"nowTier\":5.8,\"nowPattern\":\"단일\",\"nowRecommend\":\"상\",\"nowRatingEnabled\":true}]")
                .contains("\"incoming\":1,\"outgoing\":1,\"changes\":[{\"songDifficultyId\":" + undecided + ",\"nowTier\":null,\"nowPattern\":\"단일\",\"nowRecommend\":\"상\",\"nowRatingEnabled\":true}]")
                .contains("\"pattern\":\"복합(단일)\"");
        assertThat(get("/api/v1/difficulty-tables/" + tableId + "/entries?mine=true&undecided=true&size=20", testerId)).isEqualTo(now);

        // 속성만 바뀌면 들어오고 나간 수에 넣지 않는다
        send("DELETE", WRITE + "/" + horizon, adminId, null);
        send("DELETE", WRITE + "/" + undecided, adminId, null);
        save(melody, "6.2", "삼중");
        assertThat(get(table, testerId)).doesNotContain("\"incoming\":1").doesNotContain("\"outgoing\":1")
                .contains("\"changes\":[{\"songDifficultyId\":" + melody + ",\"nowTier\":6.2,\"nowPattern\":\"이중\",\"nowRecommend\":\"상\",\"nowRatingEnabled\":true}]");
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

    @Test
    void 다음_시즌의_반영_값으로_들어오고_빠지며_추천도만_바뀌면_점수가_같다() throws Exception {
        String rating = "/api/v1/next-season-rating";
        String start = get(rating, testerId);
        saveAll(horizon, "5.8", "단일", "하", true);
        assertThat(get(rating, testerId)).isEqualTo(start);   // 추천도만 바뀌었다

        rated(undecided, false);
        String before = get(rating, testerId);
        String current = before.substring(before.indexOf("\"current\""), before.indexOf("\"next\""));
        saveAll(horizon, "5.8", "단일", "상", false);
        saveAll(undecided, "5.2", "단일", "상", true);

        // 203.03이 빠지고 5.2 단일 80.00%(7 × 12.8 + 3 = 92.60)가 들어온다. 지금 총점은 그대로다
        assertThat(get(rating, testerId)).contains("\"totalScore\":92.60").contains("예시 곡 하나").doesNotContain("Sample Horizon")
                .contains("\"currentScore\":null").contains(current);
        assertThat(get(rating + "/preview?songDifficultyId=" + horizon + "&achievement=95", testerId)).contains("\"notRatedReason\":\"EXCLUDED\"");
        assertThat(get(rating + "/preview?songDifficultyId=" + undecided + "&achievement=80", testerId)).contains("\"score\":92.60");
    }

    @Test
    void 다음_시즌_서열표의_추천도와_반영도_다음_값이고_지금_값을_따로_준다() throws Exception {
        saveAll(horizon, "5.8", "단일", "하", false);

        assertThat(get("/api/v1/next-season-table/entries?size=20", testerId))
                .contains("\"recommend\":\"하\"").contains("\"ratingEnabled\":false")
                .doesNotContain("\"incoming\":1").doesNotContain("\"outgoing\":1")
                .contains("\"changes\":[{\"songDifficultyId\":" + horizon
                        + ",\"nowTier\":5.8,\"nowPattern\":\"단일\",\"nowRecommend\":\"상\",\"nowRatingEnabled\":true}]");
    }

    private void rated(Long chartId, boolean value) {
        tx(() -> em.createNativeQuery("UPDATE difficulty_table_entries SET rating_enabled = :value WHERE song_difficulty_id = :id")
                .setParameter("value", value).setParameter("id", chartId).executeUpdate());
    }

    // ---- 적용과 되돌리기 (ROOT)

    private static final String APPLY = "/api/v1/admin/next-season-applies";

    private static String text(String json, String field) {
        java.util.regex.Matcher matcher = java.util.regex.Pattern.compile("\"" + field + "\":\"?([^\",}]+)").matcher(json);
        assertThat(matcher.find()).as(field + " in " + json).isTrue();
        return matcher.group(1);
    }

    private String status() throws Exception {
        return get(APPLY + "/status", rootId);
    }

    private HttpResponse<String> apply(String version) throws Exception {
        return send("POST", APPLY, rootId, "{\"version\": \"" + version + "\"}");
    }

    private HttpResponse<String> revert(String applyId) throws Exception {
        return send("POST", APPLY + "/" + applyId + "/revert", rootId, null);
    }

    /** 채보의 지금 값: 난이도|속성|추천|반영 스위치 */
    private String nowOf(Long chartId) {
        DifficultyTableEntry e = em.createQuery("select e from DifficultyTableEntry e where e.songDifficulty.id = :id", DifficultyTableEntry.class)
                .setParameter("id", chartId).getSingleResult();
        return e.getTierLabel() + "|" + e.getPatternType().getLabel() + "|" + e.getRecommend().getLabel() + "|" + e.isRatingEnabled();
    }

    private long count(String entity) {
        return em.createQuery("select count(x) from " + entity + " x", Long.class).getSingleResult();
    }

    private void three() throws Exception {
        save(horizon, "5.7", "복합(단일)");
        save(undecided, "5.2", "단일");
        save(melody, "6.2", "삼중");
    }

    @Test
    void 적용과_되돌리기는_ROOT만_된다() throws Exception {
        save(horizon, "5.7", "단일");
        String version = "{\"version\": \"" + text(status(), "version") + "\"}";
        for (Long actor : new Long[] {null, userId, testerId, adminId}) {
            int expected = actor == null ? 401 : 403;
            assertThat(send("GET", APPLY + "/status", actor, null).statusCode()).isEqualTo(expected);
            assertThat(send("POST", APPLY, actor, version).statusCode()).isEqualTo(expected);
            assertThat(send("POST", APPLY + "/1/revert", actor, null).statusCode()).isEqualTo(expected);
        }
        assertThat(nowOf(horizon)).isEqualTo("5.8|단일|상|true");
        assertThat(count("NextSeasonApply")).isZero();
    }

    @Test
    void 적용하면_지금_서열표가_바뀌고_이력과_알림이_평소_수정처럼_나오며_대기_목록이_빈다() throws Exception {
        get("/api/v1/notifications", userId);   // 알림을 여기까지 읽었다
        three();
        String before = status();
        assertThat(before).contains("\"all\":3,\"tier\":2,\"pattern\":2").contains("\"lastApply\":null");

        HttpResponse<String> applied = apply(text(before, "version"));

        assertThat(applied.statusCode()).as(applied.body()).isEqualTo(200);
        assertThat(applied.body()).isEqualTo("{\"chartCount\":3}");
        // 난이도와 속성만 바뀌고 추천도와 반영 스위치는 그대로다
        assertThat(nowOf(horizon)).isEqualTo("5.7|복합(단일)|상|true");
        assertThat(nowOf(undecided)).isEqualTo("5.2|단일|상|true");
        assertThat(nowOf(melody)).isEqualTo("6.2|삼중|상|true");
        assertThat(get(READ + "/counts", testerId)).contains("\"all\":0");
        assertThat(status()).contains("\"all\":0").contains("\"chartCount\":3");
        // 공개 이력: 바뀐 채보마다 한 줄, 바꾼 사람은 없다
        assertThat(get("/api/v1/songs/tier-changes", null)).contains("\"totalElements\":3")
                .contains("\"beforeTier\":5.8,\"afterTier\":5.7,\"beforePattern\":\"단일\",\"afterPattern\":\"복합(단일)\"").doesNotContain("Croot");
        assertThat(get("/api/v1/songs/" + songId + "/tier-history", null)).contains("\"totalElements\":1");
        assertThat(get("/api/v1/notifications", userId)).contains("\"beforeTier\":5.8").contains("\"afterTier\":5.7");
        assertThat(actions()).filteredOn("TABLE_ENTRY_UPDATE"::equals).hasSize(3);
        assertThat(actions()).filteredOn("NEXT_SEASON_APPLY"::equals).hasSize(1);
        // 지금 레이팅도 새 난이도로 계산된다: R 12 → (12 × 0.8 + 3.2 × 10.21 / 15) × 20 = 235.56
        assertThat(get("/api/v1/skills/me", userId)).contains("\"totalScore\":235.56");
    }

    @Test
    void 화면이_본_뒤에_변경이_달라졌으면_409이고_아무것도_바뀌지_않는다() throws Exception {
        save(horizon, "5.7", "단일");
        String seen = text(status(), "version");

        save(horizon, "5.6", "단일");   // 개수는 같고 값만 다르다
        assertThat(apply(seen).statusCode()).isEqualTo(409);

        save(horizon, "5.7", "단일");
        now(horizon, "5.9", PatternType.SINGLE);   // 지금 시즌의 값이 달라졌다
        assertThat(apply(seen).statusCode()).isEqualTo(409);

        assertThat(nowOf(horizon)).startsWith("5.9|단일");
        assertThat(count("NextSeasonApply")).isZero();
        assertThat(get(READ + "/counts", testerId)).contains("\"all\":1");
        assertThat(send("POST", APPLY, rootId, "{}").statusCode()).isEqualTo(400);
    }

    @Test
    void 동시에_두_번_눌러도_한_번만_적용된다() throws Exception {
        three();
        String version = text(status(), "version");
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + APPLY))
                .header("Authorization", "Bearer " + jwtTokenProvider.generateAccessToken(rootId)).header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString("{\"version\": \"" + version + "\"}")).build();

        List<java.util.concurrent.CompletableFuture<Integer>> calls = java.util.stream.IntStream.range(0, 4)
                .mapToObj(i -> client.sendAsync(request, HttpResponse.BodyHandlers.ofString()).thenApply(HttpResponse::statusCode)).toList();
        List<Integer> codes = calls.stream().map(java.util.concurrent.CompletableFuture::join).sorted().toList();

        assertThat(codes).containsExactly(200, 409, 409, 409);
        assertThat(count("NextSeasonApply")).isEqualTo(1);
        assertThat(actions()).filteredOn("TABLE_ENTRY_UPDATE"::equals).hasSize(3);
    }

    @Test
    void 중간에_실패하면_서열표와_대기_목록과_이력이_모두_그대로다() throws Exception {
        three();
        String version = text(status(), "version");
        // 마지막 채보의 적용 기록만 저장에 실패하게 만든다
        tx(() -> em.createNativeQuery("ALTER TABLE next_season_apply_entries ADD CONSTRAINT ck_test_fail CHECK (song_difficulty_id <> " + melody + ")").executeUpdate());
        try {
            assertThat(apply(version).statusCode()).isGreaterThanOrEqualTo(400);
        } finally {
            tx(() -> em.createNativeQuery("ALTER TABLE next_season_apply_entries DROP CHECK ck_test_fail").executeUpdate());
        }

        assertThat(nowOf(horizon)).isEqualTo("5.8|단일|상|true");
        assertThat(nowOf(undecided)).isEqualTo("null|단일|상|true");
        assertThat(actions()).doesNotContain("TABLE_ENTRY_UPDATE", "NEXT_SEASON_APPLY");
        assertThat(count("NextSeasonApply")).isZero();
        assertThat(text(status(), "version")).isEqualTo(version);
        assertThat(apply(version).statusCode()).isEqualTo(200);   // 다시 누르면 그대로 적용된다
    }

    @Test
    void 되돌리면_전_값과_대기_목록으로_돌아가고_그_뒤에_고친_채보는_건너뛴다() throws Exception {
        three();
        assertThat(apply(text(status(), "version")).statusCode()).isEqualTo(200);
        String applyId = text(status().substring(status().indexOf("lastApply")), "id");
        now(horizon, "5.5", PatternType.COMPOSITE_SINGLE);   // 적용한 뒤에 또 고쳤다
        save(undecided, "5.3", "단일");                       // 적용한 뒤에 새로 넣은 다음 시즌 변경

        HttpResponse<String> reverted = revert(applyId);

        assertThat(reverted.statusCode()).as(reverted.body()).isEqualTo(200);
        assertThat(reverted.body()).isEqualTo("{\"restored\":2,\"skipped\":1}");
        assertThat(nowOf(horizon)).startsWith("5.5|복합(단일)");
        assertThat(nowOf(undecided)).startsWith("null|단일");
        assertThat(nowOf(melody)).startsWith("6.2|이중");
        String waiting = get(READ, testerId);
        assertThat(waiting).contains("\"totalElements\":2")
                .contains("\"beforeTier\":null,\"afterTier\":5.3")                        // 새로 넣은 것을 둔다
                .contains("\"beforePattern\":\"이중\",\"afterPattern\":\"삼중\"")          // 되돌린 변경이 돌아온다
                .doesNotContain("Sample Horizon");
        assertThat(actions()).filteredOn("TABLE_ENTRY_UPDATE"::equals).hasSize(5);
        assertThat(actions()).filteredOn("NEXT_SEASON_REVERT"::equals).hasSize(1);

        assertThat(revert(applyId).statusCode()).isEqualTo(409);   // 한 번만 된다
        assertThat(status()).contains("\"lastApply\":null");
    }

    @Test
    void 추천도와_반영도_함께_적용되고_되돌리면_네_필드가_모두_돌아온다() throws Exception {
        saveAll(horizon, "5.7", "단일", "중", false);
        saveAll(melody, "6.2", "이중", "하", true);          // 추천도만
        saveAll(undecided, "null", "단일", "상", false);     // 반영만
        String before = status();
        assertThat(before).contains("\"all\":3,\"tier\":1,\"pattern\":0,\"recommend\":2,\"ratingEnabled\":2");

        assertThat(apply(text(before, "version")).body()).isEqualTo("{\"chartCount\":3}");

        assertThat(nowOf(horizon)).isEqualTo("5.7|단일|중|false");
        assertThat(nowOf(melody)).isEqualTo("6.2|이중|하|true");
        assertThat(nowOf(undecided)).isEqualTo("null|단일|상|false");
        // 평소 수정과 같다: 추천도만 바뀐 것은 이력에 나오고, 반영만 바뀐 것은 나오지 않는다
        assertThat(get("/api/v1/songs/tier-changes", null)).contains("\"totalElements\":2")
                .contains("\"beforeRecommend\":\"상\",\"afterRecommend\":\"하\"");
        assertThat(actions()).filteredOn("TABLE_ENTRY_UPDATE"::equals).hasSize(3);
        assertThat(count("NextSeasonChange")).isZero();

        recommended(melody, "중");   // 적용한 뒤에 추천도만 또 고쳤다
        String applyId = text(status().substring(status().indexOf("lastApply")), "id");
        assertThat(revert(applyId).body()).isEqualTo("{\"restored\":2,\"skipped\":1}");

        assertThat(nowOf(horizon)).isEqualTo("5.8|단일|상|true");
        assertThat(nowOf(undecided)).isEqualTo("null|단일|상|true");
        assertThat(nowOf(melody)).isEqualTo("6.2|이중|중|true");
        assertThat(status()).contains("\"all\":2,\"tier\":1,\"pattern\":0,\"recommend\":1,\"ratingEnabled\":2");
    }

    @Test
    void 추천도나_반영만_달라져도_화면이_본_내용과_다르면_409다() throws Exception {
        saveAll(horizon, "5.7", "단일", "중", true);
        String seen = text(status(), "version");

        saveAll(horizon, "5.7", "단일", "하", true);
        assertThat(apply(seen).statusCode()).isEqualTo(409);
        saveAll(horizon, "5.7", "단일", "중", false);
        assertThat(apply(seen).statusCode()).isEqualTo(409);
        assertThat(nowOf(horizon)).isEqualTo("5.8|단일|상|true");

        saveAll(horizon, "5.7", "단일", "중", true);
        assertThat(apply(seen).statusCode()).isEqualTo(200);   // 본 내용으로 돌아오면 그대로 적용된다
    }

    @Test
    void V26_전에_적용한_기록은_모르는_두_필드를_견주지도_바꾸지도_않는다() throws Exception {
        save(horizon, "5.7", "단일");
        apply(text(status(), "version"));
        // V26 전의 앱이 남긴 줄처럼 새 열을 비운다
        tx(() -> em.createNativeQuery("UPDATE next_season_apply_entries SET recommend_changed = DEFAULT, before_recommend = NULL, after_recommend = NULL,"
                + " rating_enabled_changed = DEFAULT, before_rating_enabled = NULL, after_rating_enabled = NULL").executeUpdate());
        recommended(horizon, "하");
        rated(horizon, false);

        String applyId = text(status().substring(status().indexOf("lastApply")), "id");
        assertThat(revert(applyId).body()).isEqualTo("{\"restored\":1,\"skipped\":0}");

        assertThat(nowOf(horizon)).isEqualTo("5.8|단일|하|false");
        assertThat(status()).contains("\"all\":1,\"tier\":1,\"pattern\":0,\"recommend\":0,\"ratingEnabled\":0");
    }

    @Test
    void 마지막_적용만_되돌릴_수_있다() throws Exception {
        save(horizon, "5.7", "단일");
        apply(text(status(), "version"));
        String first = text(status().substring(status().indexOf("lastApply")), "id");
        save(horizon, "5.6", "단일");
        apply(text(status(), "version"));

        assertThat(revert(first).statusCode()).isEqualTo(409);
        assertThat(nowOf(horizon)).startsWith("5.6|");
        String second = text(status().substring(status().indexOf("lastApply")), "id");
        assertThat(revert(second).statusCode()).isEqualTo(200);
        assertThat(nowOf(horizon)).startsWith("5.7|");
        assertThat(revert(first).statusCode()).isEqualTo(409);
    }
}
