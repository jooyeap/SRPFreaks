package com.srpfreaks.backend.mapper;

import com.srpfreaks.backend.entity.DifficultyTable;
import com.srpfreaks.backend.entity.DifficultyTableEntry;
import com.srpfreaks.backend.entity.DifficultyType;
import com.srpfreaks.backend.entity.InstrumentPart;
import com.srpfreaks.backend.entity.NoteOption;
import com.srpfreaks.backend.entity.OptionRecord;
import com.srpfreaks.backend.entity.PatternType;
import com.srpfreaks.backend.entity.Song;
import com.srpfreaks.backend.entity.SongDifficulty;
import com.srpfreaks.backend.entity.User;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mybatis.spring.SqlSessionTemplate;
import org.mybatis.spring.boot.autoconfigure.MybatisAutoConfiguration;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.test.context.TestPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 서열표 분석(D77) 쿼리를 실제 MySQL(Flyway 스키마)에서 확인한다. Docker가 필요하다(CI에서만 돈다).
 * 핵심은 개인정보다: 비공개·차단·닉네임 없는 유저의 기록은 채보 집계, 인원, 유저 목록, 레이팅 후보 어디에도 들어가지 않는다.
 * 최근 7일 경계는 created_at(서버 저장 시각)에 달려 있어서 저장 뒤에 created_at을 직접 정해 둔다(엔티티는 저장 시각을 스스로 채운다).
 */
@DataJpaTest
@ImportAutoConfiguration(MybatisAutoConfiguration.class)
@Testcontainers
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@TestPropertySource(properties = "spring.datasource.password=unused")
class ChartStatsMapperTest {

    static final String SRN_PLUS = NoteOption.SUPER_RANDOM_PLUS.name();
    static final LocalDateTime SINCE = LocalDateTime.of(2026, 11, 7, 15, 0);   // 2026-11-08 00:00 KST

    @Container
    @ServiceConnection
    static MySQLContainer mysql = new MySQLContainer("mysql:8.4");

    @Autowired EntityManager em;
    @Autowired ChartStatsMapper mapper;
    @Autowired SkillMapper skillMapper;
    @Autowired SqlSessionTemplate sqlSession;

    DifficultyTable table;
    int seq = 0;

    @BeforeEach
    void setUp() {
        table = persist(DifficultyTable.create("SRN+ 서열표", null, NoteOption.SUPER_RANDOM_PLUS));
    }

    private <T> T persist(T entity) {
        em.persist(entity);
        return entity;
    }

    private User user(boolean publicProfile) {
        int n = ++seq;
        User u = User.create("sub-u" + n, "u" + n + "@example.com", "nick" + n);
        if (publicProfile) {
            u.changeProfilePublic(true);
        }
        return persist(u);
    }

    private User blockedPublicUser() {
        User u = user(true);
        u.block();
        return u;
    }

    /** 서열표에 기준 난이도 tier로 올라간 채보. tier가 null이면 서열표에는 있지만 기준 난이도가 없는(미정) 채보. */
    private SongDifficulty chart(String tier, PatternType pattern) {
        return chart(tier, pattern, InstrumentPart.GUITAR, true);
    }

    /** 파트와 레이팅 반영(rating_enabled)까지 고르는 채보(편차 D121 테스트용). */
    private SongDifficulty chart(String tier, PatternType pattern, InstrumentPart part, boolean ratingEnabled) {
        Song song = persist(Song.create("곡" + (++seq), null, "test", null));
        SongDifficulty d = persist(SongDifficulty.create(song, part, DifficultyType.MASTER, new BigDecimal("9.50")));
        DifficultyTableEntry e = DifficultyTableEntry.create(table, d);
        e.changeTier(tier == null ? null : new BigDecimal(tier), false, null);
        e.changePattern(pattern, false);
        e.changeRatingEnabled(ratingEnabled);   // 새 줄은 꺼짐으로 시작하므로, 레이팅 후보 쿼리(rating_enabled = TRUE)에 잡히려면 켠다(SkillMapperTest와 같은 준비)
        persist(e);
        return d;
    }

    /** 서열표에 아예 없는 채보. */
    private SongDifficulty chartNotInTable() {
        Song song = persist(Song.create("곡" + (++seq), null, "test", null));
        return persist(SongDifficulty.create(song, InstrumentPart.BASS, DifficultyType.EXTREME, new BigDecimal("8.50")));
    }

    private OptionRecord record(User user, SongDifficulty d, NoteOption option, String rate, LocalDateTime createdAt) {
        OptionRecord r = persist(OptionRecord.create(user, d, option, new BigDecimal(rate), false, (Instant) null, null, null));
        em.flush();
        em.createNativeQuery("UPDATE option_records SET created_at = ?1 WHERE option_record_id = ?2")
                .setParameter(1, createdAt).setParameter(2, r.getId()).executeUpdate();
        return r;
    }

    private OptionRecord record(User user, SongDifficulty d, String rate) {
        return record(user, d, NoteOption.SUPER_RANDOM_PLUS, rate, SINCE.minusDays(30));
    }

    private List<ChartAggregateRow> aggregates() {
        em.flush();
        em.clear();
        // MyBatis는 한 트랜잭션 안에서 같은 SQL·파라미터의 결과를 캐시하므로(1차 캐시) 데이터를 바꿔 가며 같은 쿼리를 다시 부르는 테스트는 캐시를 비운다
        sqlSession.clearCache();
        return mapper.findChartAggregates(SRN_PLUS, table.getId(), SINCE);
    }

    private ChartAggregateRow aggregateOf(SongDifficulty d) {
        return aggregates().stream().filter(r -> r.songDifficultyId().equals(d.getId())).findFirst().orElse(null);
    }

    // ---- 개인정보: 비공개 유저는 어디에도 들어가지 않는다

    @Test
    void 비공개_차단_유저의_기록은_채보_집계에_전혀_들어가지_않는다() {
        SongDifficulty chart = chart("6.0", PatternType.SINGLE);
        record(user(true), chart, "90.00");
        record(user(true), chart, "80.00");
        record(user(false), chart, "100.00");          // 비공개
        record(blockedPublicUser(), chart, "99.00");   // 공개였지만 차단

        ChartAggregateRow row = aggregateOf(chart);

        assertThat(row.players()).isEqualTo(2);                         // 공개 + ACTIVE 둘뿐
        assertThat(row.records()).isEqualTo(2);
        assertThat(row.sumRate()).isEqualByComparingTo("170.00");       // 90 + 80, 비공개 100·차단 99가 섞이면 369가 된다
    }

    @Test
    void 비공개_유저만_기록한_채보는_집계에_아예_나오지_않는다() {
        SongDifficulty onlyPrivate = chart("6.0", PatternType.SINGLE);
        record(user(false), onlyPrivate, "95.00");

        assertThat(aggregates()).extracting(ChartAggregateRow::songDifficultyId).doesNotContain(onlyPrivate.getId());
    }

    @Test
    void 비공개_유저는_채보별_유저_목록에도_나오지_않는다() {
        SongDifficulty chart = chart("6.0", PatternType.SINGLE);
        User open = user(true);
        record(open, chart, "90.00");
        record(user(false), chart, "100.00");
        record(blockedPublicUser(), chart, "99.00");
        em.flush();
        em.clear();
        sqlSession.clearCache();

        List<ChartPlayerRow> rows = mapper.findPlayerRows(SRN_PLUS, chart.getId(), SINCE);

        assertThat(rows).extracting(ChartPlayerRow::userId).containsExactly(open.getId());
    }

    @Test
    void 공개_유저_수는_비공개_차단_유저를_세지_않는다() {
        user(true);
        user(true);
        user(false);
        blockedPublicUser();
        em.flush();
        em.clear();
        sqlSession.clearCache();

        assertThat(mapper.countPublicUsers()).isEqualTo(2);
    }

    @Test
    void 비공개_유저의_레이팅_후보는_유저_id를_직접_넘겨도_읽히지_않는다() {
        SongDifficulty chart = chart("6.0", PatternType.SINGLE);
        User open = user(true);
        User closed = user(false);
        record(open, chart, "90.00");
        record(closed, chart, "100.00");
        em.flush();
        em.clear();
        sqlSession.clearCache();

        List<PublicRatingCandidate> rows = skillMapper.findRatingCandidatesForPublicUsers(
                List.of(open.getId(), closed.getId()), SRN_PLUS, table.getId(), PatternType.EXCLUDED.getLabel());

        assertThat(rows).extracting(PublicRatingCandidate::userId).containsExactly(open.getId());
        assertThat(rows.get(0).bestRate()).isEqualByComparingTo("90.00");
    }

    @Test
    void 공개_유저_여러_명의_레이팅_후보가_한_번의_쿼리에_유저_id와_함께_나온다() {
        SongDifficulty a = chart("6.0", PatternType.SINGLE);
        SongDifficulty b = chart("6.5", PatternType.TRIPLE);
        SongDifficulty excluded = chart("6.0", PatternType.EXCLUDED);
        SongDifficulty undecided = chart(null, PatternType.SINGLE);
        User u1 = user(true);
        User u2 = user(true);
        record(u1, a, "90.00");
        record(u1, a, "95.00");     // 같은 채보 두 번 -> 최고 1개
        record(u1, excluded, "99.00");
        record(u1, undecided, "99.00");
        record(u2, b, "88.00");
        em.flush();
        em.clear();
        sqlSession.clearCache();

        List<PublicRatingCandidate> rows = skillMapper.findRatingCandidatesForPublicUsers(
                List.of(u1.getId(), u2.getId()), SRN_PLUS, table.getId(), PatternType.EXCLUDED.getLabel());

        assertThat(rows).hasSize(2);
        assertThat(rows).filteredOn(r -> r.userId().equals(u1.getId())).singleElement()
                .satisfies(r -> assertThat(r.bestRate()).isEqualByComparingTo("95.00"));
        assertThat(rows).filteredOn(r -> r.userId().equals(u2.getId())).singleElement()
                .satisfies(r -> assertThat(r.songDifficultyId()).isEqualTo(b.getId()));
    }

    @Test
    void 공개_유저_일괄_후보는_유저마다_부른_후보_쿼리와_같은_줄을_낸다() {
        // 유저 목록(GET /players)이 유저마다 부르던 findRatingCandidates를 한 번짜리 쿼리로 바꿨으므로, 같은 데이터에서 두 쿼리의 결과가 같아야 한다
        SongDifficulty a = chart("6.0", PatternType.SINGLE);
        SongDifficulty b = chart("6.5", PatternType.TRIPLE);
        SongDifficulty c = chart("7.0", PatternType.COMPOUND);
        User u1 = user(true);
        User u2 = user(true);
        User u3 = user(true);
        record(u1, a, "90.00");
        record(u1, a, "95.00");
        record(u1, b, "88.00");
        record(u2, a, "80.00");
        record(u2, c, "100.00");
        // u3: 기록 없음 -> 두 쿼리 모두 빈 결과
        em.flush();
        em.clear();
        sqlSession.clearCache();

        List<PublicRatingCandidate> batch = skillMapper.findRatingCandidatesForPublicUsers(
                List.of(u1.getId(), u2.getId(), u3.getId()), SRN_PLUS, table.getId(), PatternType.EXCLUDED.getLabel());

        for (User u : List.of(u1, u2, u3)) {
            var single = skillMapper.findRatingCandidates(u.getId(), SRN_PLUS, table.getId(), PatternType.EXCLUDED.getLabel());
            var fromBatch = batch.stream().filter(r -> r.userId().equals(u.getId())).map(PublicRatingCandidate::toCandidate).toList();
            assertThat(fromBatch).usingRecursiveFieldByFieldElementComparator()
                    .containsExactlyInAnyOrderElementsOf(single);
        }
    }

    // ---- 집계 규칙

    @Test
    void 한_유저가_여러_번_저장해도_평균에는_그_유저의_최고_달성률_1개만_들어간다() {
        SongDifficulty chart = chart("6.0", PatternType.SINGLE);
        User a = user(true);
        User b = user(true);
        record(a, chart, "70.00");
        record(a, chart, "92.00");
        record(a, chart, "85.00");   // a의 최고는 92
        record(b, chart, "80.00");

        ChartAggregateRow row = aggregateOf(chart);

        assertThat(row.players()).isEqualTo(2);                       // 사람 수
        assertThat(row.records()).isEqualTo(4);                       // 저장 횟수
        assertThat(row.sumRate()).isEqualByComparingTo("172.00");     // 92 + 80 (70, 85는 들어가지 않는다)
    }

    @Test
    void SRN_플러스_이외의_옵션_기록은_집계되지_않는다() {
        SongDifficulty chart = chart("6.0", PatternType.SINGLE);
        User a = user(true);
        record(a, chart, "90.00");
        record(a, chart, NoteOption.NORMAL, "99.00", SINCE.minusDays(30));

        ChartAggregateRow row = aggregateOf(chart);

        assertThat(row.records()).isEqualTo(1);
        assertThat(row.sumRate()).isEqualByComparingTo("90.00");
    }

    @Test
    void 최근_7일_증가분은_시작_시각과_같거나_이후에_저장된_기록만_센다() {
        SongDifficulty chart = chart("6.0", PatternType.SINGLE);
        User a = user(true);
        record(a, chart, NoteOption.SUPER_RANDOM_PLUS, "80.00", SINCE.minusSeconds(1));   // 1초 전: 제외
        record(a, chart, NoteOption.SUPER_RANDOM_PLUS, "81.00", SINCE);                    // 정확히 시작: 포함
        record(a, chart, NoteOption.SUPER_RANDOM_PLUS, "82.00", SINCE.plusDays(3));        // 포함

        ChartAggregateRow row = aggregateOf(chart);

        assertThat(row.records()).isEqualTo(3);
        assertThat(row.recentRecords()).isEqualTo(2);
    }

    @Test
    void 기준_난이도가_없는_채보와_서열표에_없는_채보는_tier가_null이다() {
        SongDifficulty undecided = chart(null, PatternType.SINGLE);
        SongDifficulty notInTable = chartNotInTable();
        record(user(true), undecided, "90.00");
        record(user(true), notInTable, "90.00");

        List<ChartAggregateRow> rows = aggregates();

        assertThat(rows).filteredOn(r -> r.songDifficultyId().equals(undecided.getId())).singleElement()
                .satisfies(r -> assertThat(r.tier()).isNull());
        assertThat(rows).filteredOn(r -> r.songDifficultyId().equals(notInTable.getId())).singleElement()
                .satisfies(r -> assertThat(r.tier()).isNull());
    }

    @Test
    void 서열표_기준_난이도와_곡_정보가_함께_나온다() {
        SongDifficulty chart = chart("6.4", PatternType.SINGLE);
        record(user(true), chart, "90.00");

        ChartAggregateRow row = aggregateOf(chart);

        assertThat(row.tier()).isEqualByComparingTo("6.4");
        assertThat(row.part()).isEqualTo("GUITAR");
        assertThat(row.difficulty()).isEqualTo("MASTER");
        assertThat(row.title()).startsWith("곡");
    }

    @Test
    void 삭제된_채보는_집계에서_빠진다() {
        SongDifficulty chart = chart("6.0", PatternType.SINGLE);
        record(user(true), chart, "90.00");
        em.flush();
        em.createNativeQuery("UPDATE song_difficulties SET is_deleted = TRUE WHERE song_difficulty_id = ?1")
                .setParameter(1, chart.getId()).executeUpdate();

        assertThat(aggregates()).extracting(ChartAggregateRow::songDifficultyId).doesNotContain(chart.getId());
        assertThat(mapper.findChartInfo(chart.getId(), table.getId())).isNull();
    }

    @Test
    void 레이팅_서열표가_없으면_모든_채보가_미정이다() {
        SongDifficulty chart = chart("6.0", PatternType.SINGLE);
        record(user(true), chart, "90.00");
        em.flush();
        em.clear();
        sqlSession.clearCache();

        List<ChartAggregateRow> rows = mapper.findChartAggregates(SRN_PLUS, null, SINCE);

        assertThat(rows).filteredOn(r -> r.songDifficultyId().equals(chart.getId())).singleElement()
                .satisfies(r -> assertThat(r.tier()).isNull());
    }

    // ---- 채보별 유저 줄 · 폴더 채보 수

    @Test
    void 유저_줄은_최고_달성률과_저장_횟수와_마지막_플레이를_담는다() {
        SongDifficulty chart = chart("6.0", PatternType.SINGLE);
        User a = user(true);
        record(a, chart, "70.00");
        record(a, chart, "92.00");
        em.flush();
        em.clear();
        sqlSession.clearCache();

        List<ChartPlayerRow> rows = mapper.findPlayerRows(SRN_PLUS, chart.getId(), SINCE);

        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).bestRate()).isEqualByComparingTo("92.00");
        assertThat(rows.get(0).playCount()).isEqualTo(2);
        assertThat(rows.get(0).lastPlayedAt()).isNotNull();
        assertThat(rows.get(0).nickname()).startsWith("nick");
    }

    @Test
    void 공개_유저가_한_명도_기록하지_않은_채보는_유저_줄이_비어_있고_집계에도_나오지_않는다() {
        SongDifficulty chart = chart("6.0", PatternType.SINGLE);
        record(user(false), chart, "95.00");           // 비공개 유저의 기록만 있다
        em.flush();
        em.clear();
        sqlSession.clearCache();

        assertThat(mapper.findPlayerRows(SRN_PLUS, chart.getId(), SINCE)).isEmpty();
        assertThat(aggregates()).extracting(ChartAggregateRow::songDifficultyId).doesNotContain(chart.getId());
        // 채보 정보는 기록과 따로 읽혀서(요약이 0명으로 나오도록) 그대로 있다
        assertThat(mapper.findChartInfo(chart.getId(), table.getId())).isNotNull();
    }

    @Test
    void 폴더별_채보_수는_기록이_없는_채보도_세고_미정과_삭제된_채보는_세지_않는다() {
        chart("6.0", PatternType.SINGLE);
        chart("6.0", PatternType.TRIPLE);
        chart("6.1", PatternType.SINGLE);
        chart(null, PatternType.SINGLE);   // 미정: 폴더가 아니다
        SongDifficulty deleted = chart("6.0", PatternType.SINGLE);
        em.flush();
        em.createNativeQuery("UPDATE song_difficulties SET is_deleted = TRUE WHERE song_difficulty_id = ?1")
                .setParameter(1, deleted.getId()).executeUpdate();
        em.clear();
        sqlSession.clearCache();

        List<FolderChartCountRow> rows = mapper.findFolderChartCounts(table.getId());

        assertThat(rows).hasSize(2);
        assertThat(rows).filteredOn(r -> r.tier().compareTo(new BigDecimal("6.0")) == 0).singleElement()
                .satisfies(r -> assertThat(r.chartCount()).isEqualTo(2));
        assertThat(rows).filteredOn(r -> r.tier().compareTo(new BigDecimal("6.1")) == 0).singleElement()
                .satisfies(r -> assertThat(r.chartCount()).isEqualTo(1));
    }

    // ---- 폴더 분포 (D88)

    private List<FolderUserRow> folderRows() {
        em.flush();
        em.clear();
        sqlSession.clearCache();
        return mapper.findFolderUserAverages(SRN_PLUS, table.getId(), PatternType.EXCLUDED.getLabel(), SINCE);
    }

    @Test
    void 폴더_분포는_유저와_폴더당_한_줄이고_채보별_최고_달성률의_합과_개수를_낸다() {
        SongDifficulty a = chart("6.0", PatternType.SINGLE);
        SongDifficulty b = chart("6.0", PatternType.COMPOUND);
        SongDifficulty c = chart("7.0", PatternType.SINGLE);
        User u = user(true);
        record(u, a, "80.00");
        record(u, a, "90.00");   // 같은 채보를 여러 번 저장해도 최고 1개만(90)
        record(u, b, "70.00");
        record(u, c, "100.00");

        List<FolderUserRow> rows = folderRows();

        assertThat(rows).hasSize(2);
        FolderUserRow six = rows.stream().filter(r -> r.tier().compareTo(new BigDecimal("6.0")) == 0).findFirst().orElseThrow();
        assertThat(six.userId()).isEqualTo(u.getId());
        assertThat(six.chartCount()).isEqualTo(2);
        assertThat(six.sumRate()).isEqualByComparingTo("160.00");   // 90 + 70 (평균 80)
        FolderUserRow seven = rows.stream().filter(r -> r.tier().compareTo(new BigDecimal("7.0")) == 0).findFirst().orElseThrow();
        assertThat(seven.chartCount()).isEqualTo(1);
    }

    @Test
    void 폴더_분포에는_비공개_차단_유저와_계산되지_않는_채보가_들어가지_않는다() {
        SongDifficulty ok = chart("6.0", PatternType.SINGLE);
        SongDifficulty undecided = chart(null, PatternType.SINGLE);          // 기준 난이도 없음
        SongDifficulty excluded = chart("6.0", PatternType.EXCLUDED);        // 속성 레이팅 제외
        SongDifficulty notInTable = chartNotInTable();                       // 서열표에 없음
        User open = user(true);
        record(open, ok, "90.00");
        record(open, undecided, "95.00");
        record(open, excluded, "95.00");
        record(open, notInTable, "95.00");
        record(user(false), ok, "100.00");              // 비공개
        record(blockedPublicUser(), ok, "99.00");       // 차단
        // 레이팅 반영을 끈 채보(rating_enabled = FALSE)도 레이팅 후보가 아니다
        SongDifficulty off = chart("6.0", PatternType.SINGLE);
        em.createNativeQuery("UPDATE difficulty_table_entries SET rating_enabled = FALSE WHERE song_difficulty_id = ?1")
                .setParameter(1, off.getId()).executeUpdate();
        record(open, off, "95.00");

        List<FolderUserRow> rows = folderRows();

        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).userId()).isEqualTo(open.getId());
        assertThat(rows.get(0).chartCount()).isEqualTo(1);
        assertThat(rows.get(0).sumRate()).isEqualByComparingTo("90.00");
    }

    @Test
    void 폴더_분포는_SRN_플러스_기록만_센다() {
        SongDifficulty chart = chart("6.0", PatternType.SINGLE);
        User u = user(true);
        record(u, chart, NoteOption.SUPER_RANDOM_PLUS, "90.00", SINCE.minusDays(30));
        record(u, chart, NoteOption.RANDOM, "50.00", SINCE.minusDays(30));

        List<FolderUserRow> rows = folderRows();

        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).sumRate()).isEqualByComparingTo("90.00");
    }

    @Test
    void 폴더_분포의_마지막_기록_저장일은_그_폴더_채보_기록의_updated_at_최댓값이고_다른_폴더_기록은_섞이지_않는다() {
        SongDifficulty a = chart("6.0", PatternType.SINGLE);
        SongDifficulty b = chart("6.0", PatternType.COMPOUND);
        SongDifficulty c = chart("7.0", PatternType.SINGLE);
        User u = user(true);
        OptionRecord ra = record(u, a, "80.00");
        OptionRecord rb = record(u, b, "70.00");
        OptionRecord rc = record(u, c, "90.00");
        setUpdatedAt(ra, LocalDateTime.of(2026, 11, 1, 10, 0, 0));
        setUpdatedAt(rb, LocalDateTime.of(2026, 11, 5, 3, 0, 0));    // 6.0 폴더에서 가장 늦은 저장
        setUpdatedAt(rc, LocalDateTime.of(2026, 11, 20, 9, 0, 0));   // 7.0 폴더(6.0 폴더 값에 섞이면 안 된다)

        List<FolderUserRow> rows = folderRows();

        FolderUserRow six = rows.stream().filter(r -> r.tier().compareTo(new BigDecimal("6.0")) == 0).findFirst().orElseThrow();
        assertThat(six.lastRecordedAt()).isEqualTo(LocalDateTime.of(2026, 11, 5, 3, 0, 0));
        FolderUserRow seven = rows.stream().filter(r -> r.tier().compareTo(new BigDecimal("7.0")) == 0).findFirst().orElseThrow();
        assertThat(seven.lastRecordedAt()).isEqualTo(LocalDateTime.of(2026, 11, 20, 9, 0, 0));
    }

    private void setUpdatedAt(OptionRecord r, LocalDateTime at) {
        em.flush();
        em.createNativeQuery("UPDATE option_records SET updated_at = ?1 WHERE option_record_id = ?2")
                .setParameter(1, at).setParameter(2, r.getId()).executeUpdate();
    }

    // ---- 폴더 분포 상세 (D97): 평균에 어떤 곡이 들어갔나

    private List<FolderRecordRow> detail(User u, String from, String to) {
        em.flush();
        em.clear();
        sqlSession.clearCache();
        return mapper.findFolderUserRecords(SRN_PLUS, table.getId(), PatternType.EXCLUDED.getLabel(), u.getId(), new BigDecimal(from), new BigDecimal(to));
    }

    @Test
    void 상세의_평균에_든_채보는_폴더_분포의_합과_개수와_정확히_같다() {
        // 폴더 분포 쿼리(findFolderUserAverages)와 같은 데이터를 두 쿼리로 읽어, 상세에서 counted인 채보만 모으면 분포의 합·개수와 같은지 대조한다.
        SongDifficulty a = chart("6.0", PatternType.SINGLE);
        SongDifficulty b = chart("6.0", PatternType.COMPOUND);
        SongDifficulty excluded = chart("6.0", PatternType.EXCLUDED);       // 평균에서 빠지는 채보
        SongDifficulty off = chart("6.0", PatternType.SINGLE);              // 레이팅 반영 꺼짐
        em.createNativeQuery("UPDATE difficulty_table_entries SET rating_enabled = FALSE WHERE song_difficulty_id = ?1")
                .setParameter(1, off.getId()).executeUpdate();
        SongDifficulty other = chart("7.0", PatternType.SINGLE);            // 다른 폴더
        User u = user(true);
        record(u, a, "80.00");
        record(u, a, "90.00");   // 같은 채보 여러 번 -> 최고 1개
        record(u, b, "70.00");
        record(u, excluded, "99.00");
        record(u, off, "98.00");
        record(u, other, "100.00");

        List<FolderRecordRow> rows = detail(u, "6.0", "6.0");
        List<FolderUserRow> dist = folderRows();
        FolderUserRow six = dist.stream().filter(r -> r.tier().compareTo(new BigDecimal("6.0")) == 0).findFirst().orElseThrow();

        assertThat(rows).hasSize(4);   // 7.0 폴더 채보는 없다
        List<FolderRecordRow> counted = rows.stream().filter(FolderRecordRow::counted).toList();
        assertThat(counted).hasSize(six.chartCount());
        assertThat(counted.stream().map(FolderRecordRow::bestRate).reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo(six.sumRate());
        assertThat(rows.stream().filter(r -> !r.counted()).map(FolderRecordRow::songDifficultyId))
                .containsExactlyInAnyOrder(excluded.getId(), off.getId());
        assertThat(counted).extracting(FolderRecordRow::bestRate).usingElementComparator(BigDecimal::compareTo)
                .containsExactlyInAnyOrder(new BigDecimal("90.00"), new BigDecimal("70.00"));
    }

    @Test
    void 상세는_비공개_차단_유저의_기록을_돌려주지_않고_공개_여부는_닉네임_조회로_가린다() {
        SongDifficulty chart = chart("6.0", PatternType.SINGLE);
        User hidden = user(false);
        User blocked = blockedPublicUser();
        User open = user(true);
        record(hidden, chart, "90.00");
        record(blocked, chart, "90.00");
        record(open, chart, "90.00");

        assertThat(detail(hidden, "6.0", "6.0")).isEmpty();
        assertThat(detail(blocked, "6.0", "6.0")).isEmpty();
        assertThat(detail(open, "6.0", "6.0")).hasSize(1);
        assertThat(mapper.findPublicNickname(hidden.getId())).isNull();
        assertThat(mapper.findPublicNickname(blocked.getId())).isNull();
        assertThat(mapper.findPublicNickname(open.getId())).isEqualTo(open.getNickname());
        assertThat(mapper.findPublicNickname(999_999L)).isNull();
    }

    @Test
    void 상세는_SRN_플러스_기록만_읽고_FC와_저장일과_범위_경계를_맞게_낸다() {
        SongDifficulty low = chart("6.0", PatternType.SINGLE);
        SongDifficulty mid = chart("6.4", PatternType.SINGLE);
        SongDifficulty high = chart("6.5", PatternType.SINGLE);    // 0.5 묶음(6.0~6.4) 밖
        SongDifficulty undecided = chart(null, PatternType.SINGLE);
        SongDifficulty notInTable = chartNotInTable();
        User u = user(true);
        OptionRecord fc = persist(OptionRecord.create(u, mid, NoteOption.SUPER_RANDOM_PLUS, new BigDecimal("97.00"), true, (Instant) null, null, null));
        record(u, low, "80.00");
        record(u, mid, NoteOption.RANDOM, "99.00", SINCE.minusDays(30));    // 다른 옵션은 읽지 않는다
        record(u, high, "90.00");
        record(u, undecided, "95.00");
        record(u, notInTable, "95.00");
        setUpdatedAt(fc, LocalDateTime.of(2026, 11, 5, 3, 0, 0));

        List<FolderRecordRow> bucket = detail(u, "6.0", "6.4");

        assertThat(bucket).extracting(FolderRecordRow::songDifficultyId).containsExactlyInAnyOrder(low.getId(), mid.getId());
        FolderRecordRow midRow = bucket.stream().filter(r -> r.songDifficultyId().equals(mid.getId())).findFirst().orElseThrow();
        assertThat(midRow.bestRate()).isEqualByComparingTo("97.00");   // RANDOM 99.00은 섞이지 않는다
        assertThat(midRow.fullCombo()).isTrue();
        assertThat(midRow.lastSavedAt()).isEqualTo(LocalDateTime.of(2026, 11, 5, 3, 0, 0));
        assertThat(midRow.tier()).isEqualByComparingTo("6.4");
        assertThat(detail(u, "6.4", "6.4")).hasSize(1);   // 0.1 폴더 하나는 그 폴더의 채보만
    }

    // ---- 편차 집계 (D121): 레이팅 후보 조건 + 제곱합, 미정·인기용 집계는 그대로

    private List<DeviationAggregateRow> deviationRows() {
        em.flush();
        em.clear();
        sqlSession.clearCache();
        return mapper.findDeviationAggregates(SRN_PLUS, table.getId(), PatternType.EXCLUDED.getLabel(), SINCE);
    }

    private DeviationAggregateRow deviationOf(SongDifficulty d) {
        return deviationRows().stream().filter(r -> r.songDifficultyId().equals(d.getId())).findFirst().orElse(null);
    }

    @Test
    void 편차_집계는_레이팅_후보_채보만_담고_미정_인기용_집계는_이전과_같다() {
        SongDifficulty ok = chart("6.0", PatternType.SINGLE);
        SongDifficulty excluded = chart("6.0", PatternType.EXCLUDED);                                     // 속성이 레이팅 제외
        SongDifficulty noPattern = chart("6.0", null);                                                    // 속성 없음
        SongDifficulty ratingOff = chart("6.0", PatternType.SINGLE, InstrumentPart.GUITAR, false);        // 레이팅 반영 꺼짐
        SongDifficulty undecided = chart(null, PatternType.SINGLE);                                       // 기준 난이도 없음(미정)
        SongDifficulty notInTable = chartNotInTable();                                                    // 서열표에 없음
        SongDifficulty deleted = chart("6.0", PatternType.SINGLE);
        List<SongDifficulty> all = List.of(ok, excluded, noPattern, ratingOff, undecided, notInTable, deleted);
        User u = user(true);
        all.forEach(c -> record(u, c, "90.00"));
        em.flush();
        em.createNativeQuery("UPDATE song_difficulties SET is_deleted = TRUE WHERE song_difficulty_id = ?1")
                .setParameter(1, deleted.getId()).executeUpdate();

        // 편차용: 레이팅 후보 하나뿐
        assertThat(deviationRows()).extracting(DeviationAggregateRow::songDifficultyId).containsExactly(ok.getId());

        // 기존 집계(미정·인기가 쓴다)는 삭제된 채보만 빠지고 나머지가 전부 그대로 나온다. 미정 채보는 tier가 null로 나온다
        List<ChartAggregateRow> legacy = aggregates();
        assertThat(legacy).extracting(ChartAggregateRow::songDifficultyId)
                .containsExactlyInAnyOrder(ok.getId(), excluded.getId(), noPattern.getId(), ratingOff.getId(), undecided.getId(), notInTable.getId());
        assertThat(legacy).filteredOn(r -> r.songDifficultyId().equals(undecided.getId())).singleElement()
                .satisfies(r -> assertThat(r.tier()).isNull());
        assertThat(legacy).filteredOn(r -> r.songDifficultyId().equals(notInTable.getId())).singleElement()
                .satisfies(r -> assertThat(r.tier()).isNull());
        assertThat(legacy).allSatisfy(r -> {
            assertThat(r.players()).isEqualTo(1);
            assertThat(r.sumRate()).isEqualByComparingTo("90.00");
        });
    }

    @Test
    void 편차_집계는_합과_제곱합과_파트_속성을_담는다() {
        SongDifficulty bass = chart("6.0", PatternType.DOUBLE, InstrumentPart.BASS, true);
        record(user(true), bass, "90.00");
        record(user(true), bass, "94.00");
        record(user(true), bass, "98.00");

        DeviationAggregateRow row = deviationOf(bass);

        // 직접 계산: 합 90 + 94 + 98 = 282, 제곱합 8100 + 8836 + 9604 = 26540
        assertThat(row.players()).isEqualTo(3);
        assertThat(row.sumRate()).isEqualByComparingTo("282.00");
        assertThat(row.sumSqRate()).isEqualByComparingTo("26540");
        assertThat(row.part()).isEqualTo("BASS");
        assertThat(row.pattern()).isEqualTo(PatternType.DOUBLE.getLabel());
        assertThat(row.tier()).isEqualByComparingTo("6.0");
    }

    @Test
    void 편차_집계도_유저당_최고_달성률_1개만_세고_비공개_차단_유저는_뺀다() {
        SongDifficulty chart = chart("6.0", PatternType.SINGLE);
        User a = user(true);
        record(a, chart, "70.00");
        record(a, chart, "92.00");                      // a의 최고는 92 하나
        record(user(true), chart, "80.00");
        record(user(false), chart, "100.00");           // 비공개
        record(blockedPublicUser(), chart, "99.00");    // 차단

        DeviationAggregateRow row = deviationOf(chart);

        // 직접 계산: 공개 + ACTIVE는 a(최고 92)와 80 유저 둘. 합 172, 제곱합 8464 + 6400 = 14864. 비공개 100·차단 99가 섞이면 값이 달라진다
        assertThat(row.players()).isEqualTo(2);
        assertThat(row.records()).isEqualTo(3);         // a는 2번 저장
        assertThat(row.sumRate()).isEqualByComparingTo("172.00");
        assertThat(row.sumSqRate()).isEqualByComparingTo("14864");
    }

    // ---- 곡 목록(D122): 레이팅 후보 + 미정을 한 번에 읽는 쿼리

    private List<ChartListAggregateRow> listRows() {
        em.flush();
        em.clear();
        sqlSession.clearCache();
        return mapper.findChartListAggregates(SRN_PLUS, table.getId(), PatternType.EXCLUDED.getLabel(), SINCE);
    }

    @Test
    void 곡_목록_집계는_레이팅_후보와_미정만_담고_나머지는_뺀다() {
        SongDifficulty ok = chart("6.0", PatternType.SINGLE);
        SongDifficulty excluded = chart("6.0", PatternType.EXCLUDED);                                  // 기준 난이도는 있지만 속성이 레이팅 제외
        SongDifficulty noPattern = chart("6.0", null);                                                 // 기준 난이도는 있지만 속성 없음
        SongDifficulty ratingOff = chart("6.0", PatternType.SINGLE, InstrumentPart.GUITAR, false);     // 레이팅 반영 꺼짐
        SongDifficulty undecided = chart(null, PatternType.SINGLE);                                    // 기준 난이도 없음(미정)
        SongDifficulty notInTable = chartNotInTable();                                                 // 서열표에 없음(미정)
        SongDifficulty deleted = chart("6.0", PatternType.SINGLE);
        User u = user(true);
        List.of(ok, excluded, noPattern, ratingOff, undecided, notInTable, deleted).forEach(c -> record(u, c, "90.00"));
        em.flush();
        em.createNativeQuery("UPDATE song_difficulties SET is_deleted = TRUE WHERE song_difficulty_id = ?1")
                .setParameter(1, deleted.getId()).executeUpdate();

        List<ChartListAggregateRow> rows = listRows();

        assertThat(rows).extracting(ChartListAggregateRow::songDifficultyId)
                .containsExactlyInAnyOrder(ok.getId(), undecided.getId(), notInTable.getId());
        assertThat(rows).filteredOn(r -> r.songDifficultyId().equals(ok.getId())).singleElement().satisfies(r -> {
            assertThat(r.tier()).isEqualByComparingTo("6.0");
            assertThat(r.pattern()).isEqualTo(PatternType.SINGLE.getLabel());
        });
        assertThat(rows).filteredOn(r -> r.tier() == null).extracting(ChartListAggregateRow::songDifficultyId)
                .containsExactlyInAnyOrder(undecided.getId(), notInTable.getId());
    }

    @Test
    void 곡_목록_집계의_후보_줄은_편차_집계와_미정_줄은_기존_집계와_숫자가_같다() {
        SongDifficulty candidate = chart("6.0", PatternType.COMPOUND, InstrumentPart.BASS, true);
        SongDifficulty undecided = chart(null, null);
        User a = user(true);
        User b = user(true);
        User c = user(true);
        record(a, candidate, NoteOption.SUPER_RANDOM_PLUS, "90.00", SINCE.plusDays(1));
        record(a, candidate, NoteOption.SUPER_RANDOM_PLUS, "70.00", SINCE.minusDays(5));   // a의 최고는 90 하나
        record(b, candidate, "94.00");
        record(c, candidate, "98.00");
        record(user(false), candidate, "100.00");                                           // 비공개
        record(a, undecided, NoteOption.SUPER_RANDOM_PLUS, "80.00", SINCE.plusDays(2));
        record(b, undecided, "60.00");
        em.flush();
        em.clear();
        sqlSession.clearCache();

        ChartListAggregateRow list = listRows().stream().filter(r -> r.songDifficultyId().equals(candidate.getId())).findFirst().orElseThrow();
        DeviationAggregateRow deviation = deviationOf(candidate);
        ChartListAggregateRow listUndecided = listRows().stream().filter(r -> r.songDifficultyId().equals(undecided.getId())).findFirst().orElseThrow();
        ChartAggregateRow legacy = aggregateOf(undecided);

        // 직접 계산: 후보 = 최고 90·94·98 → 3명, 합 282, 제곱합 26540, 저장 횟수 4, 최근 7일(since 이후) 저장은 a의 90 하나
        assertThat(list.players()).isEqualTo(3);
        assertThat(list.sumRate()).isEqualByComparingTo("282.00");
        assertThat(list.sumSqRate()).isEqualByComparingTo("26540");
        assertThat(list.records()).isEqualTo(4);
        assertThat(list.recentRecords()).isEqualTo(1);
        assertThat(list.part()).isEqualTo("BASS");
        assertThat(list.pattern()).isEqualTo(PatternType.COMPOUND.getLabel());
        // 편차 집계와 같은 값
        assertThat(list.players()).isEqualTo(deviation.players());
        assertThat(list.records()).isEqualTo(deviation.records());
        assertThat(list.sumRate()).isEqualByComparingTo(deviation.sumRate());
        assertThat(list.sumSqRate()).isEqualByComparingTo(deviation.sumSqRate());
        // 미정 = 기존 집계와 같은 값(인원 2, 합 140, 저장 횟수 2, 최근 7일 1)
        assertThat(listUndecided.players()).isEqualTo(legacy.players()).isEqualTo(2);
        assertThat(listUndecided.records()).isEqualTo(legacy.records());
        assertThat(listUndecided.sumRate()).isEqualByComparingTo(legacy.sumRate()).isEqualByComparingTo("140.00");
        assertThat(listUndecided.recentRecords()).isEqualTo(legacy.recentRecords()).isEqualTo(1);
    }

    @Test
    void 곡_목록_집계는_비공개_차단_유저와_SRN_플러스_이외_기록을_세지_않는다() {
        SongDifficulty chart = chart("6.0", PatternType.SINGLE);
        SongDifficulty onlyPrivate = chart(null, null);
        record(user(true), chart, "90.00");
        record(user(false), chart, "100.00");
        record(blockedPublicUser(), chart, "99.00");
        record(user(true), chart, NoteOption.SUPER_RANDOM, "50.00", SINCE.plusDays(1));
        record(user(false), onlyPrivate, "80.00");

        List<ChartListAggregateRow> rows = listRows();

        assertThat(rows).extracting(ChartListAggregateRow::songDifficultyId).containsExactly(chart.getId());
        assertThat(rows.get(0).players()).isEqualTo(1);
        assertThat(rows.get(0).sumRate()).isEqualByComparingTo("90.00");
    }

    @Test
    void 곡_목록_집계는_레이팅_서열표가_없으면_모두_미정이다() {
        SongDifficulty c = chart("6.0", PatternType.SINGLE);
        record(user(true), c, "90.00");
        em.flush();
        em.clear();
        sqlSession.clearCache();

        List<ChartListAggregateRow> rows = mapper.findChartListAggregates(SRN_PLUS, null, PatternType.EXCLUDED.getLabel(), SINCE);

        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).tier()).isNull();
        assertThat(rows.get(0).pattern()).isNull();
    }

    // ---- 미정 곡 상세: 같은 레벨 서열표 확정 채보 (D123)

    /** 레벨을 직접 정하는 채보. tier가 null이면 서열표에는 있지만 기준 난이도가 없다. tableOrNull이 null이면 서열표에 넣지 않는다. */
    private SongDifficulty chartAtLevel(String level, String tier, boolean inTable) {
        Song song = persist(Song.create("곡" + (++seq), null, "test", null));
        SongDifficulty d = persist(SongDifficulty.create(song, InstrumentPart.GUITAR, DifficultyType.MASTER, new BigDecimal(level)));
        if (inTable) {
            DifficultyTableEntry e = DifficultyTableEntry.create(table, d);
            e.changeTier(tier == null ? null : new BigDecimal(tier), false, null);
            persist(e);
        }
        return d;
    }

    @Test
    void 같은_레벨의_확정_채보_기준_난이도만_읽고_자기_자신과_다른_레벨_미정_삭제된_채보는_뺀다() {
        SongDifficulty self = chartAtLevel("9.10", null, true);          // 보고 있는 미정 곡
        chartAtLevel("9.10", "6.2", true);
        chartAtLevel("9.10", "6.9", true);
        chartAtLevel("9.10", "6.5", true);
        chartAtLevel("9.10", null, true);                                 // 같은 레벨이지만 미정이라 빠진다
        chartAtLevel("9.10", "6.0", false);                               // 서열표에 없는 채보(기준 난이도 없음)
        chartAtLevel("9.15", "7.0", true);                                // 다른 레벨
        SongDifficulty deleted = chartAtLevel("9.10", "5.0", true);
        em.flush();
        em.createNativeQuery("UPDATE song_difficulties SET is_deleted = TRUE WHERE song_difficulty_id = ?1")
                .setParameter(1, deleted.getId()).executeUpdate();
        em.clear();
        sqlSession.clearCache();

        List<BigDecimal> tiers = mapper.findLevelPeerTiers(table.getId(), new BigDecimal("9.10"), self.getId());

        assertThat(tiers).hasSize(3);
        assertThat(tiers).extracting(t -> t.setScale(1)).containsExactlyInAnyOrder(new BigDecimal("6.2"), new BigDecimal("6.9"), new BigDecimal("6.5"));
    }

    @Test
    void 서열표가_없으면_같은_레벨_확정_채보가_없다() {
        SongDifficulty self = chartAtLevel("9.10", null, true);
        chartAtLevel("9.10", "6.2", true);
        em.flush();
        em.clear();
        sqlSession.clearCache();

        assertThat(mapper.findLevelPeerTiers(null, new BigDecimal("9.10"), self.getId())).isEmpty();
    }
}
