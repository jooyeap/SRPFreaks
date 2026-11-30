package com.srpfreaks.backend.service;

import com.srpfreaks.backend.dto.RatingCandidatesResponse;
import com.srpfreaks.backend.dto.SkillEntryResponse;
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
import com.srpfreaks.backend.mapper.SkillMapper;
import com.srpfreaks.backend.repository.AppSettingRepository;
import com.srpfreaks.backend.repository.DifficultyTableRepository;
import com.srpfreaks.backend.repository.PlayerTierRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 후보곡을 실제 MySQL(Flyway 스키마·기본 rating.* 설정 15 / 25)과 실제 레이팅 후보 쿼리(SkillMapper)로 확인한다. Docker가 필요하다.
 * 후보곡은 새 쿼리 없이 레이팅 목록과 같은 후보 쿼리를 쓰므로, 여기서는 "쿼리가 거르는 것(다른 사용자, SRN+ 외 옵션, 기준 난이도·속성 없음)이
 * 후보곡에도 그대로 적용되는지"와 목록과 겹치지 않는지를 본다.
 *
 * 점수는 직접 계산한 값이다. 기준 난이도 6.0(R=15)에서 달성률 80 이하는 V = 15 x A/100, 점수 = 3 x A.
 */
@DataJpaTest
@ImportAutoConfiguration(MybatisAutoConfiguration.class)
@Testcontainers
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@TestPropertySource(properties = "spring.datasource.password=unused")
class SkillCandidatesDbTest {

    @Container
    @ServiceConnection
    static MySQLContainer mysql = new MySQLContainer("mysql:8.4");

    @Autowired EntityManager em;
    @Autowired AppSettingRepository appSettingRepository;
    @Autowired DifficultyTableRepository difficultyTableRepository;
    @Autowired PlayerTierRepository playerTierRepository;
    @Autowired SkillMapper skillMapper;

    SkillService service;
    User me;
    User other;
    DifficultyTable table;
    int seq = 0;

    @BeforeEach
    void setUp() {
        service = new SkillService(appSettingRepository, difficultyTableRepository, playerTierRepository, skillMapper);
        me = persist(User.create("sub-me", "me@example.com", "Me"));
        other = persist(User.create("sub-other", "other@example.com", "Other"));
        table = persist(DifficultyTable.create("SRN+ 서열표", null, NoteOption.SUPER_RANDOM_PLUS));
    }

    private <T> T persist(T entity) {
        em.persist(entity);
        return entity;
    }

    private SongDifficulty chart(String tier, PatternType pattern) {
        Song song = persist(Song.create("곡" + (++seq), null, "test", null));
        SongDifficulty d = persist(SongDifficulty.create(song, InstrumentPart.GUITAR, DifficultyType.MASTER, new BigDecimal("9.50")));
        DifficultyTableEntry e = DifficultyTableEntry.create(table, d);
        e.changeTier(tier == null ? null : new BigDecimal(tier), false, null);
        e.changePattern(pattern, false);
        e.changeRatingEnabled(true);
        persist(e);
        return d;
    }

    private void record(User user, SongDifficulty d, NoteOption option, String rate) {
        persist(OptionRecord.create(user, d, option, new BigDecimal(rate), false, null, null, null));
    }

    @Test
    void 단일_30곡이면_16위부터_25위까지이고_다른_사용자_다른_옵션_기준_없는_채보는_섞이지_않는다() {
        // 내 단일 30곡: 달성률 80, 79, ... 51 -> 점수 240, 237, ... 153 (15위 = 66 -> 198.00)
        List<SongDifficulty> charts = new ArrayList<>();
        for (int i = 0; i < 30; i++) {
            SongDifficulty d = chart("6.0", PatternType.SINGLE);
            charts.add(d);
            record(me, d, NoteOption.SUPER_RANDOM_PLUS, (80 - i) + ".00");
        }
        // 더 높은 점수여도 순위에 끼면 안 되는 것들
        SongDifficulty othersChart = chart("7.0", PatternType.SINGLE);
        record(other, othersChart, NoteOption.SUPER_RANDOM_PLUS, "100.00");               // 다른 사용자 기록
        SongDifficulty otherOption = chart("7.0", PatternType.SINGLE);
        record(me, otherOption, NoteOption.NORMAL, "100.00");                              // SRN+ 외 옵션
        SongDifficulty noTier = chart(null, PatternType.SINGLE);
        record(me, noTier, NoteOption.SUPER_RANDOM_PLUS, "100.00");                        // 기준 난이도 없음(미정)
        SongDifficulty noPattern = chart("7.0", PatternType.EXCLUDED);
        record(me, noPattern, NoteOption.SUPER_RANDOM_PLUS, "100.00");                     // 속성 레이팅 제외
        em.flush();
        em.clear();

        RatingCandidatesResponse response = service.ratingCandidates(me.getId());
        List<SkillEntryResponse> list = service.mySkill(me.getId()).single();

        assertThat(response.single().entryLine()).isEqualByComparingTo("198.00");
        assertThat(response.single().items()).extracting(c -> c.entry().rank())
                .containsExactly(16, 17, 18, 19, 20, 21, 22, 23, 24, 25);
        assertThat(response.single().items()).extracting(c -> c.entry().songDifficultyId())
                .containsExactlyElementsOf(charts.subList(15, 25).stream().map(SongDifficulty::getId).toList());
        assertThat(response.single().items().get(0).entry().score()).isEqualByComparingTo("195.00");
        assertThat(response.single().items().get(0).gapToEntry()).isEqualByComparingTo("3.00");
        assertThat(response.single().items().get(9).gapToEntry()).isEqualByComparingTo("30.00");
        // 레이팅 목록(15곡)의 마지막 점수가 진입선이고, 후보곡은 목록과 겹치지 않는다
        assertThat(list).hasSize(15);
        assertThat(list.get(14).score()).isEqualByComparingTo("198.00");
        assertThat(response.single().items()).extracting(c -> c.entry().songDifficultyId())
                .doesNotContainAnyElementsOf(list.stream().map(SkillEntryResponse::songDifficultyId).toList());
        // 그 외 그룹은 대상이 없다
        assertThat(response.other().entryLine()).isNull();
        assertThat(response.other().items()).isEmpty();
    }

    @Test
    void 그_외_그룹은_25곡_다음_26위부터이고_15곡_미만인_단일은_비어_있다() {
        List<SongDifficulty> charts = new ArrayList<>();
        for (int i = 0; i < 27; i++) {
            SongDifficulty d = chart("6.0", i % 2 == 0 ? PatternType.DOUBLE : PatternType.COMPOSITE_SINGLE);
            charts.add(d);
            record(me, d, NoteOption.SUPER_RANDOM_PLUS, (80 - i) + ".00");
        }
        SongDifficulty single = chart("6.0", PatternType.SINGLE);
        record(me, single, NoteOption.SUPER_RANDOM_PLUS, "80.00");
        em.flush();
        em.clear();

        RatingCandidatesResponse response = service.ratingCandidates(me.getId());

        // 25위 = 달성률 56 -> 168.00, 26위 = 55 -> 165.00, 27위 = 54 -> 162.00
        assertThat(response.other().entryLine()).isEqualByComparingTo("168.00");
        assertThat(response.other().items()).extracting(c -> c.entry().rank()).containsExactly(26, 27);
        assertThat(response.other().items()).extracting(c -> c.gapToEntry().toPlainString())
                .containsExactly("3.00", "6.00");
        assertThat(response.single().entryLine()).isNull();
        assertThat(response.single().items()).isEmpty();
    }
}
