package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.dto.ChartStatsResponse;
import com.srpfreaks.backend.dto.ChartStatsResponse.BandSummary;
import com.srpfreaks.backend.dto.ChartStatsResponse.ChartBands;
import com.srpfreaks.backend.dto.ChartStatsResponse.ChartDetail;
import com.srpfreaks.backend.dto.ChartStatsResponse.ScatterPoint;
import com.srpfreaks.backend.dto.ChartStatsResponse.DeviationRow;
import com.srpfreaks.backend.dto.ChartStatsResponse.FolderDistributionPage;
import com.srpfreaks.backend.dto.ChartStatsResponse.FolderRow;
import com.srpfreaks.backend.dto.ChartStatsResponse.FolderUserRecords;
import com.srpfreaks.backend.dto.ChartStatsResponse.Page;
import com.srpfreaks.backend.dto.ChartStatsResponse.PlayerRow;
import com.srpfreaks.backend.dto.ChartStatsResponse.PopularityRow;
import com.srpfreaks.backend.dto.ChartStatsResponse.Summary;
import com.srpfreaks.backend.dto.ChartStatsResponse.UndecidedRow;
import com.srpfreaks.backend.dto.SkillResponse;
import com.srpfreaks.backend.dto.SkillResponse.PlayerTierResponse;
import com.srpfreaks.backend.entity.DifficultyTable;
import com.srpfreaks.backend.entity.NoteOption;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.entity.TableStatus;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.mapper.ChartAggregateRow;
import com.srpfreaks.backend.mapper.ChartInfoRow;
import com.srpfreaks.backend.mapper.ChartPlayerRow;
import com.srpfreaks.backend.mapper.ChartStatsMapper;
import com.srpfreaks.backend.mapper.DeviationAggregateRow;
import com.srpfreaks.backend.mapper.FolderChartCountRow;
import com.srpfreaks.backend.mapper.FolderRecordRow;
import com.srpfreaks.backend.mapper.FolderUserRow;
import com.srpfreaks.backend.repository.DifficultyTableRepository;
import com.srpfreaks.backend.repository.PlayerTierRepository;
import com.srpfreaks.backend.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * 서열표 분석(D77) 서비스. DB 없이 mapper를 가짜로 두고 권한·정렬 화이트리스트·페이지·계산 연결·쿼리 횟수를 확인한다.
 * 집계 쿼리 자체(비공개 유저 제외, 유저별 최고 1개, 최근 7일 경계)는 ChartStatsMapperTest(Testcontainers)가 실제 MySQL에서 확인한다.
 */
@ExtendWith(MockitoExtension.class)
class ChartStatsServiceTest {

    static final long ADMIN = 1L;
    static final long TABLE_ID = 5L;
    static final String SRN_PLUS = NoteOption.SUPER_RANDOM_PLUS.name();

    @Mock UserRepository userRepository;
    @Mock ChartStatsMapper statsMapper;
    @Mock SkillService skillService;
    @Mock DifficultyTableRepository tableRepository;
    @Mock PlayerTierRepository playerTierRepository;

    ChartStatsService service;

    @BeforeEach
    void setUp() {
        // 2026-11-14 12:00 KST
        Clock clock = Clock.fixed(Instant.parse("2026-11-14T03:00:00Z"), ZoneOffset.UTC);
        service = new ChartStatsService(userRepository, statsMapper, skillService, tableRepository, playerTierRepository, clock);
        user(ADMIN, Role.ADMIN, true);
        lenient().when(skillService.ratingConfig()).thenReturn(config());
        DifficultyTable table = DifficultyTable.create("SRN+ 서열표", null, NoteOption.SUPER_RANDOM_PLUS);
        ReflectionTestUtils.setField(table, "id", TABLE_ID);
        lenient().when(tableRepository.findFirstByNoteOptionAndStatusOrderByIdAsc(NoteOption.SUPER_RANDOM_PLUS, TableStatus.ACTIVE))
                .thenReturn(Optional.of(table));
        lenient().when(statsMapper.countPublicUsers()).thenReturn(12);
    }

    // ---- 준비용 도우미

    private static RatingConfig config() {
        Map<String, String> m = new LinkedHashMap<>();
        String[][] values = {{"pivot", "6.0"}, {"high_slope", "5"}, {"high_offset", "15"}, {"low_slope", "10"}, {"low_offset", "45"},
                {"cap_rate", "80"}, {"max_rate", "95"}, {"bonus", "3.2"}, {"score_multiplier", "20"}, {"list_single", "15"},
                {"list_other", "25"}, {"note_option", "SUPER_RANDOM_PLUS"}};
        for (String[] v : values) {
            m.put("rating." + v[0], v[1]);
        }
        return RatingConfig.from(m);
    }

    private User user(long id, Role role, boolean active) {
        User u = User.create("sub" + id, "u" + id + "@example.com", "nick" + id, role);
        ReflectionTestUtils.setField(u, "id", id);
        if (!active) {
            u.block();
        }
        lenient().when(userRepository.findById(id)).thenReturn(Optional.of(u));
        return u;
    }

    private static BigDecimal d(String v) {
        return new BigDecimal(v);
    }

    /** 채보 집계 한 줄. avgSum = 유저별 최고 달성률의 합. */
    private static ChartAggregateRow agg(long id, String tier, int players, long records, String sum, long recent) {
        return new ChartAggregateRow(id, 100 + id, "곡" + id, "GUITAR", "MASTER", d("9.50"), tier == null ? null : d(tier),
                players, records, d(sum), recent);
    }

    /**
     * 기존 집계(인기·미정·폴더 곡선용)와 편차 전용 집계(D121)를 같은 데이터로 둘 다 준비한다. 편차 쪽은 기준 난이도가 있는 채보만(레이팅 후보),
     * 모두 Guitar·단일이고 유저 값이 전부 같다고 본다(제곱합 = 합² / 인원, 곡 SE 0). 파트·속성·SE를 따로 정해야 하는 테스트는 deviationRows()로 덮어쓴다.
     * 어느 쪽은 안 쓰는 테스트가 있어서 lenient다(어느 쿼리를 부르는지는 아래 verify 테스트가 따로 확인한다).
     */
    private void aggregates(ChartAggregateRow... rows) {
        lenient().when(statsMapper.findChartAggregates(eq(SRN_PLUS), eq(TABLE_ID), any(LocalDateTime.class))).thenReturn(List.of(rows));
        deviationRows(java.util.Arrays.stream(rows).filter(r -> r.tier() != null)
                .map(r -> new DeviationAggregateRow(r.songDifficultyId(), r.songId(), r.title(), r.part(), r.difficulty(), r.level(), r.tier(),
                        "단일", r.players(), r.records(), r.sumRate(),
                        r.sumRate().multiply(r.sumRate()).divide(BigDecimal.valueOf(r.players()), 6, java.math.RoundingMode.HALF_UP)))
                .toArray(DeviationAggregateRow[]::new));
    }

    private void deviationRows(DeviationAggregateRow... rows) {
        lenient().when(statsMapper.findDeviationAggregates(eq(SRN_PLUS), eq(TABLE_ID), eq("레이팅 제외"), any(LocalDateTime.class))).thenReturn(List.of(rows));
    }

    /** 편차 전용 집계 한 줄(파트·속성·합·제곱합을 직접 정한다). */
    private static DeviationAggregateRow dagg(long id, String tier, String part, String pattern, int players, String sum, String sumSq) {
        return new DeviationAggregateRow(id, 100 + id, "곡" + id, part, "MASTER", d("9.50"), d(tier), pattern, players, players, d(sum), d(sumSq));
    }

    /** 폴더 6.0: 채보 1~4는 플레이어 3명씩(평균 95·80·90·70), 5는 2명(표본 부족), 6은 미정. */
    private void sampleFolder() {
        aggregates(
                agg(1, "6.0", 3, 5, "285", 2),    // 평균 95
                agg(2, "6.0", 3, 9, "240", 0),    // 평균 80
                agg(3, "6.0", 3, 7, "270", 4),    // 평균 90
                agg(4, "6.0", 3, 6, "210", 1),    // 평균 70
                agg(5, "6.0", 2, 20, "170", 0),   // 플레이어 2명 -> 평균 null
                agg(6, null, 4, 11, "300", 3));   // 미정
    }

    // ---- 권한 (서비스에서 한 번 더 확인)

    @Test
    void USER는_모든_조회에서_403이고_데이터를_읽지_않는다() {
        user(2L, Role.USER, true);

        assertThatThrownBy(() -> service.deviation(2L, null, null, 0, 20)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        assertThatThrownBy(() -> service.popularity(2L, null, 0, 20)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        assertThatThrownBy(() -> service.folders(2L, 0, 20)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        assertThatThrownBy(() -> service.undecided(2L, 0, 20)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        assertThatThrownBy(() -> service.summary(2L, 1L)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        assertThatThrownBy(() -> service.players(2L, 1L, null, 0, 20)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        verifyNoInteractions(statsMapper, skillService);
    }

    @Test
    void 차단된_관리자와_없는_유저도_거절한다() {
        user(3L, Role.ADMIN, false);   // 역할이 ADMIN이어도 차단됐으면 토큰이 남아 있어도 읽을 수 없다

        assertThatThrownBy(() -> service.deviation(3L, null, null, 0, 20)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        assertThatThrownBy(() -> service.deviation(99L, null, null, 0, 20)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        assertThatThrownBy(() -> service.deviation(null, null, null, 0, 20)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        verifyNoInteractions(statsMapper);
    }

    @Test
    void ROOT도_읽을_수_있다() {
        user(4L, Role.ROOT, true);
        aggregates();

        assertThat(service.deviation(4L, null, null, 0, 20).content()).isEmpty();
    }

    // ---- 정렬 화이트리스트

    @Test
    void 허용_밖의_정렬_값은_400이다() {
        assertThatThrownBy(() -> service.deviation(ADMIN, "deviation; DROP TABLE users", null, 0, 20))
                .isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.VALIDATION_ERROR);
        assertThatThrownBy(() -> service.deviation(ADMIN, "records", null, 0, 20))
                .isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.VALIDATION_ERROR);
        assertThatThrownBy(() -> service.popularity(ADMIN, "30d", 0, 20))
                .isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.VALIDATION_ERROR);
        assertThatThrownBy(() -> service.players(ADMIN, 1L, "nickname", 0, 20))
                .isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.VALIDATION_ERROR);
        assertThatThrownBy(() -> service.deviation(ADMIN, null, "PART", 0, 20))
                .isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.VALIDATION_ERROR);
        assertThatThrownBy(() -> service.deviation(ADMIN, "avg", "all; DROP TABLE users", 0, 20))
                .isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.VALIDATION_ERROR);
        verifyNoInteractions(statsMapper);   // 잘못된 값이면 DB를 읽기 전에 거절한다
    }

    // ---- 편차 목록

    @Test
    void 편차는_자기_곡을_뺀_폴더_평균과의_차이이고_편차_큰_순으로_나온다() {
        sampleFolder();

        Page<DeviationRow> page = service.deviation(ADMIN, "deviation", null, 0, 20);

        // 직접 계산(폴더 6.0, 표본 충분 곡: 1=95, 2=80, 3=90, 4=70)
        //  채보 4: 다른 곡 평균 (95+80+90)/3 = 88.333333 -> 편차 70 - 88.333333 = -18.33
        //  채보 1: (80+90+70)/3 = 80 -> +15.00
        //  채보 3: (95+80+70)/3 = 81.666667 -> 90 - 81.666667 = +8.33
        //  채보 2: (95+90+70)/3 = 85 -> 80 - 85 = -5.00
        //  채보 5: 플레이어 2명이라 평균·편차 null -> 맨 아래. 채보 6(미정)은 편차 목록에 없다.
        assertThat(page.content()).extracting(r -> r.chart().songDifficultyId()).containsExactly(4L, 1L, 3L, 2L, 5L);
        assertThat(page.content().get(0).deviation()).isEqualByComparingTo("-18.33");
        assertThat(page.content().get(0).folderAvgRate()).isEqualByComparingTo("88.33");
        assertThat(page.content().get(1).avgRate()).isEqualByComparingTo("95.00");
        assertThat(page.content().get(1).deviation()).isEqualByComparingTo("15.00");
        assertThat(page.content().get(1).folderSampleCharts()).isEqualTo(3);
        assertThat(page.content().get(2).deviation()).isEqualByComparingTo("8.33");
        assertThat(page.content().get(3).deviation()).isEqualByComparingTo("-5.00");
        DeviationRow insufficient = page.content().get(4);
        assertThat(insufficient.avgRate()).isNull();
        assertThat(insufficient.deviation()).isNull();
        // 5번 자신은 표본 부족이라 폴더 평균에는 원래 들어가지 않고, 비교 곡은 1~4 전부다: (95 + 80 + 90 + 70) / 4 = 83.75
        assertThat(insufficient.folderAvgRate()).isEqualByComparingTo("83.75");
    }

    @Test
    void 평균_정렬은_평균_높은_순이고_표본_부족은_맨_아래다() {
        sampleFolder();

        Page<DeviationRow> page = service.deviation(ADMIN, "avg", null, 0, 20);

        assertThat(page.content()).extracting(r -> r.chart().songDifficultyId()).containsExactly(1L, 3L, 2L, 4L, 5L);
    }

    @Test
    void 플레이어_정렬은_플레이어_많은_순_같으면_기록_많은_순이다() {
        sampleFolder();

        Page<DeviationRow> page = service.deviation(ADMIN, "players", null, 0, 20);

        // 3명인 1~4는 기록 건수(9 > 7 > 6 > 5) 순, 2명인 5가 마지막
        assertThat(page.content()).extracting(r -> r.chart().songDifficultyId()).containsExactly(2L, 3L, 4L, 1L, 5L);
    }

    @Test
    void 정렬을_주지_않으면_편차_큰_순이다() {
        sampleFolder();

        assertThat(service.deviation(ADMIN, null, null, 0, 20).content().get(0).chart().songDifficultyId()).isEqualTo(4L);
    }

    @Test
    void 폴더에_비교할_곡이_2개뿐이면_폴더_평균과_편차가_null이다() {
        aggregates(agg(1, "7.0", 3, 5, "285", 0), agg(2, "7.0", 3, 5, "240", 0), agg(3, "7.0", 3, 5, "270", 0));

        Page<DeviationRow> page = service.deviation(ADMIN, "deviation", null, 0, 20);

        assertThat(page.content()).hasSize(3);
        assertThat(page.content()).allSatisfy(r -> {
            assertThat(r.avgRate()).isNotNull();
            assertThat(r.folderAvgRate()).isNull();
            assertThat(r.deviation()).isNull();
        });
    }

    @Test
    void 페이지네이션은_정렬된_전체에서_자르고_전체_개수를_알려_준다() {
        sampleFolder();

        Page<DeviationRow> second = service.deviation(ADMIN, "avg", null, 1, 2);

        assertThat(second.page()).isEqualTo(1);
        assertThat(second.size()).isEqualTo(2);
        assertThat(second.totalElements()).isEqualTo(5);
        assertThat(second.totalPages()).isEqualTo(3);
        assertThat(second.content()).extracting(r -> r.chart().songDifficultyId()).containsExactly(2L, 4L);
        // 범위 밖 쪽은 빈 목록, 크기는 1~100으로 맞춘다
        assertThat(service.deviation(ADMIN, "avg", null, 9, 2).content()).isEmpty();
        assertThat(service.deviation(ADMIN, "avg", null, 0, 1000).size()).isEqualTo(ChartStatsService.MAX_PAGE_SIZE);
        assertThat(service.deviation(ADMIN, "avg", null, -3, 0).page()).isZero();
    }

    @Test
    void 응답에_집계_기준이_들어_있다() {
        sampleFolder();

        var meta = service.deviation(ADMIN, null, null, 0, 20).meta();

        assertThat(meta.publicUsers()).isEqualTo(12);
        assertThat(meta.minPlayers()).isEqualTo(3);
        assertThat(meta.minFolderCharts()).isEqualTo(3);
        assertThat(meta.recentDays()).isEqualTo(7);
    }

    // ---- 편차 D121: 기준(basis)·SE·모집단

    @Test
    void basis에_따라_폴더_평균과_비교_채보_수가_달라진다() {
        // 폴더 6.0: 채보 1~6의 평균은 모두 3명 기준 값(합/3). 채보 99가 보고 있는 채보(Guitar·단일, 90)
        deviationRows(
                dagg(99, "6.0", "GUITAR", "단일", 3, "270", "24300"),   // 평균 90
                dagg(1, "6.0", "GUITAR", "단일", 3, "270", "24300"),    // 90
                dagg(2, "6.0", "GUITAR", "단일", 3, "240", "19200"),    // 80
                dagg(3, "6.0", "GUITAR", "이중", 3, "210", "14700"),    // 70
                dagg(4, "6.0", "BASS", "단일", 3, "180", "10800"),      // 60
                dagg(5, "6.0", "BASS", "이중", 3, "150", "7500"),       // 50
                dagg(6, "6.0", "BASS", "이중", 3, "120", "4800"));      // 40

        DeviationRow all = row(service.deviation(ADMIN, "players", "all", 0, 20), 99);
        DeviationRow pattern = row(service.deviation(ADMIN, "players", "pattern", 0, 20), 99);
        DeviationRow part = row(service.deviation(ADMIN, "players", "part", 0, 20), 99);
        DeviationRow dflt = row(service.deviation(ADMIN, "players", null, 0, 20), 99);

        // 직접 계산: all (90+80+70+60+50+40)/6 = 65 -> 편차 +25, pattern(단일: 1, 2, 4) (90+80+60)/3 = 76.67 -> +13.33, part(Guitar: 1, 2, 3) 80 -> +10
        assertThat(all.basis()).isEqualTo("all");
        assertThat(all.compareCharts()).isEqualTo(6);
        assertThat(all.folderAvgRate()).isEqualByComparingTo("65.00");
        assertThat(all.deviation()).isEqualByComparingTo("25.00");
        assertThat(pattern.basis()).isEqualTo("pattern");
        assertThat(pattern.compareCharts()).isEqualTo(3);
        assertThat(pattern.folderAvgRate()).isEqualByComparingTo("76.67");
        assertThat(pattern.deviation()).isEqualByComparingTo("13.33");
        assertThat(part.basis()).isEqualTo("part");
        assertThat(part.compareCharts()).isEqualTo(3);
        assertThat(part.folderAvgRate()).isEqualByComparingTo("80.00");
        assertThat(part.deviation()).isEqualByComparingTo("10.00");
        assertThat(dflt.basis()).isEqualTo("all");                       // 비우면 all
        assertThat(dflt.folderAvgRate()).isEqualByComparingTo("65.00");
    }

    @Test
    void 비교_채보가_2개뿐이면_폴더_평균_편차_폴더_SE가_null이고_비교_채보_수는_2다() {
        deviationRows(
                dagg(99, "6.0", "GUITAR", "단일", 3, "270", "24300"),
                dagg(1, "6.0", "GUITAR", "단일", 3, "270", "24300"),
                dagg(2, "6.0", "GUITAR", "단일", 3, "240", "19200"),
                dagg(3, "6.0", "BASS", "단일", 3, "210", "14700"));

        DeviationRow part = row(service.deviation(ADMIN, "players", "part", 0, 20), 99);   // Guitar 비교 채보 1, 2만 -> 2개
        DeviationRow all = row(service.deviation(ADMIN, "players", "all", 0, 20), 99);     // 1, 2, 3 -> 3개

        assertThat(part.compareCharts()).isEqualTo(2);
        assertThat(part.folderSampleCharts()).isZero();
        assertThat(part.folderAvgRate()).isNull();
        assertThat(part.deviation()).isNull();
        assertThat(part.folderSe()).isNull();
        assertThat(part.deviationSe()).isNull();
        assertThat(part.songSe()).isNotNull();                  // 곡 SE는 폴더와 상관없이 3명이면 나온다
        assertThat(all.compareCharts()).isEqualTo(3);
        assertThat(all.folderAvgRate()).isEqualByComparingTo("80.00");   // (90+80+70)/3
        assertThat(all.deviationSe()).isNotNull();
    }

    @Test
    void 플레이어_2명_3명_경계에서_곡_평균과_곡_SE가_null_값으로_갈린다() {
        deviationRows(
                dagg(1, "6.0", "GUITAR", "단일", 2, "184", "16936"),    // 2명: 90, 94
                dagg(2, "6.0", "GUITAR", "단일", 3, "282", "26540"),    // 3명: 90, 94, 98
                dagg(3, "6.0", "GUITAR", "단일", 3, "240", "19200"),
                dagg(4, "6.0", "GUITAR", "단일", 3, "210", "14700"),
                dagg(5, "6.0", "GUITAR", "단일", 3, "180", "10800"));

        Page<DeviationRow> page = service.deviation(ADMIN, "players", "all", 0, 20);

        DeviationRow two = row(page, 1);
        DeviationRow three = row(page, 2);
        assertThat(two.avgRate()).isNull();
        assertThat(two.songSe()).isNull();
        assertThat(two.deviation()).isNull();
        assertThat(two.deviationSe()).isNull();
        // 직접 계산: 값 [90, 94, 98] 평균 94, 표본 SD 4, 곡 SE = 4/√3 = 2.31
        assertThat(three.avgRate()).isEqualByComparingTo("94.00");
        assertThat(three.songSe()).isEqualByComparingTo("2.31");
    }

    @Test
    void 곡_SE_폴더_SE_편차_오차폭이_응답에_나온다() {
        // 보고 있는 채보 99: 값 [90, 94, 98] -> 평균 94, 곡 SE 2.309401
        // 비교 채보 1, 2, 3의 평균값이 [90, 94, 98]이 되게 한다 -> 폴더 평균 94, 폴더 SE 2.309401, 편차 0, 오차폭 √(2 × 5.333333) = 3.265986 -> 3.27
        deviationRows(
                dagg(99, "6.0", "GUITAR", "단일", 3, "282", "26540"),
                dagg(1, "6.0", "GUITAR", "단일", 3, "270", "24300"),    // 평균 90
                dagg(2, "6.0", "GUITAR", "단일", 3, "282", "26540"),    // 평균 94
                dagg(3, "6.0", "GUITAR", "단일", 3, "294", "28820"));   // 평균 98

        DeviationRow r = row(service.deviation(ADMIN, "players", "all", 0, 20), 99);

        assertThat(r.songSe()).isEqualByComparingTo("2.31");
        assertThat(r.folderSe()).isEqualByComparingTo("2.31");
        assertThat(r.deviation()).isEqualByComparingTo("0.00");
        assertThat(r.deviationSe()).isEqualByComparingTo("3.27");
    }

    @Test
    void 편차는_레이팅_후보_집계만_읽고_인기_미정은_기존_집계만_읽는다() {
        sampleFolder();

        service.deviation(ADMIN, null, null, 0, 20);
        verify(statsMapper).findDeviationAggregates(eq(SRN_PLUS), eq(TABLE_ID), eq("레이팅 제외"), any(LocalDateTime.class));
        verify(statsMapper, never()).findChartAggregates(anyString(), anyLong(), any());

        service.popularity(ADMIN, "all", 0, 20);
        service.undecided(ADMIN, 0, 20);
        // 인기·미정은 이전 그대로 기존 집계(조건 없음) 한 번씩만 읽고, 편차 집계는 더 읽지 않는다
        verify(statsMapper, times(2)).findChartAggregates(eq(SRN_PLUS), eq(TABLE_ID), any(LocalDateTime.class));
        verify(statsMapper, times(1)).findDeviationAggregates(anyString(), anyLong(), anyString(), any());
    }

    @Test
    void 서열표가_없으면_편차_목록이_비고_편차_집계를_읽지_않는다() {
        when(tableRepository.findFirstByNoteOptionAndStatusOrderByIdAsc(NoteOption.SUPER_RANDOM_PLUS, TableStatus.ACTIVE)).thenReturn(Optional.empty());

        assertThat(service.deviation(ADMIN, null, null, 0, 20).content()).isEmpty();
        verify(statsMapper, never()).findDeviationAggregates(any(), any(), any(), any());
    }

    private static DeviationRow row(Page<DeviationRow> page, long chartId) {
        return page.content().stream().filter(r -> r.chart().songDifficultyId() == chartId).findFirst().orElseThrow();
    }

    // ---- 인기 / 미정 / 폴더

    @Test
    void 인기_전체는_저장_횟수_많은_순이고_미정도_포함한다() {
        sampleFolder();

        Page<PopularityRow> all = service.popularity(ADMIN, "all", 0, 20);

        assertThat(all.content()).extracting(r -> r.chart().songDifficultyId()).containsExactly(5L, 6L, 2L, 3L, 4L, 1L);
        assertThat(all.content().get(0).records()).isEqualTo(20);
        assertThat(all.content().get(0).players()).isEqualTo(2);
    }

    @Test
    void 인기_최근_7일은_증가분이_있는_채보만_증가분_많은_순이다() {
        sampleFolder();

        Page<PopularityRow> recent = service.popularity(ADMIN, "7d", 0, 20);

        assertThat(recent.content()).extracting(r -> r.chart().songDifficultyId()).containsExactly(3L, 6L, 1L, 4L);
        assertThat(recent.content()).extracting(PopularityRow::recentRecords).containsExactly(4L, 3L, 2L, 1L);
    }

    @Test
    void 최근_7일의_시작은_서울_달력_기준_오늘_포함_7일의_0시다() {
        // 2026-11-14 12:00 KST -> 11-08 00:00 KST = 11-07 15:00 UTC
        assertThat(service.sinceUtc()).isEqualTo(LocalDateTime.of(2026, 11, 7, 15, 0));
        // 서울 날짜가 바뀌는 경계: 2026-11-13 23:50 KST(= 14:50 UTC)는 아직 13일이라 11-07 00:00 KST = 11-06 15:00 UTC
        ChartStatsService before = new ChartStatsService(userRepository, statsMapper, skillService, tableRepository, playerTierRepository,
                Clock.fixed(Instant.parse("2026-11-13T14:50:00Z"), ZoneOffset.UTC));
        assertThat(before.sinceUtc()).isEqualTo(LocalDateTime.of(2026, 11, 6, 15, 0));
        // 00:10 KST(= 15:10 UTC)는 벌써 14일
        ChartStatsService after = new ChartStatsService(userRepository, statsMapper, skillService, tableRepository, playerTierRepository,
                Clock.fixed(Instant.parse("2026-11-13T15:10:00Z"), ZoneOffset.UTC));
        assertThat(after.sinceUtc()).isEqualTo(LocalDateTime.of(2026, 11, 7, 15, 0));
    }

    @Test
    void 집계_쿼리에_계산한_7일_시작_시각이_전달된다() {
        aggregates();

        service.popularity(ADMIN, "7d", 0, 20);

        ArgumentCaptor<LocalDateTime> since = ArgumentCaptor.forClass(LocalDateTime.class);
        verify(statsMapper).findChartAggregates(eq(SRN_PLUS), eq(TABLE_ID), since.capture());
        assertThat(since.getValue()).isEqualTo(LocalDateTime.of(2026, 11, 7, 15, 0));
    }

    @Test
    void 미정_목록은_기준_난이도가_없는_채보만_나온다() {
        sampleFolder();

        Page<UndecidedRow> page = service.undecided(ADMIN, 0, 20);

        assertThat(page.content()).hasSize(1);
        assertThat(page.content().get(0).chart().songDifficultyId()).isEqualTo(6L);
        assertThat(page.content().get(0).chart().tier()).isNull();
        assertThat(page.content().get(0).records()).isEqualTo(11);
        assertThat(page.content().get(0).players()).isEqualTo(4);
    }

    @Test
    void 폴더_목록은_기준_난이도_오름차순이고_표본_부족_폴더는_증감에서_건너뛴다() {
        aggregates(
                agg(1, "5.8", 3, 3, "270", 0), agg(2, "5.8", 3, 3, "240", 0), agg(3, "5.8", 3, 3, "210", 0),   // 평균 90, 80, 70 -> 폴더 80
                agg(4, "5.9", 3, 3, "264", 0),                                                                  // 표본 충분 곡 1개 -> 폴더 표본 부족
                agg(5, "6.0", 3, 3, "225", 0), agg(6, "6.0", 3, 3, "210", 0), agg(7, "6.0", 3, 3, "195", 0));  // 75, 70, 65 -> 폴더 70
        when(statsMapper.findFolderChartCounts(TABLE_ID)).thenReturn(List.of(
                new FolderChartCountRow(d("6.0"), 6), new FolderChartCountRow(d("5.8"), 4), new FolderChartCountRow(d("5.9"), 5)));

        Page<FolderRow> page = service.folders(ADMIN, 0, 100);

        assertThat(page.content()).extracting(FolderRow::tier).usingElementComparator(BigDecimal::compareTo)
                .containsExactly(d("5.8"), d("5.9"), d("6.0"));
        assertThat(page.content().get(0).chartCount()).isEqualTo(4);
        assertThat(page.content().get(0).avgRate()).isEqualByComparingTo("80.00");
        assertThat(page.content().get(0).deltaFromPrevious()).isNull();
        assertThat(page.content().get(1).avgRate()).isNull();
        assertThat(page.content().get(1).sampledCharts()).isEqualTo(1);
        assertThat(page.content().get(2).avgRate()).isEqualByComparingTo("70.00");
        assertThat(page.content().get(2).deltaFromPrevious()).isEqualByComparingTo("-10.00");
    }

    // ---- 채보 요약

    private void chartInfo(long id, String tier) {
        when(statsMapper.findChartInfo(id, TABLE_ID)).thenReturn(new ChartInfoRow(id, 100 + id, "곡" + id, "GUITAR", "MASTER", d("9.50"),
                tier == null ? null : d(tier)));
    }

    private static ChartPlayerRow player(long userId, String rate, long plays) {
        return new ChartPlayerRow(userId, "nick" + userId, d(rate), plays, LocalDateTime.of(2026, 11, 10, 3, 0));
    }

    @Test
    void 요약은_인원_기록_수_평균_중앙값_폴더_평균_편차를_담는다() {
        sampleFolder();
        chartInfo(1, "6.0");
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(List.of(
                player(10, "100.00", 2), player(11, "90.00", 1), player(12, "95.00", 2)));

        Summary s = service.summary(ADMIN, 1L);

        // 평균 (100 + 90 + 95) / 3 = 95, 중앙값 95, 기록 수 2 + 1 + 2 = 5, 폴더 평균(자기 제외 2·3·4 = 80, 90, 70) = 80, 편차 +15
        assertThat(s.players()).isEqualTo(3);
        assertThat(s.records()).isEqualTo(5);
        assertThat(s.avgRate()).isEqualByComparingTo("95.00");
        assertThat(s.medianRate()).isEqualByComparingTo("95.00");
        assertThat(s.folderAvgRate()).isEqualByComparingTo("80.00");
        assertThat(s.deviation()).isEqualByComparingTo("15.00");
        assertThat(s.folderSampleCharts()).isEqualTo(3);
    }

    @Test
    void 요약은_플레이어가_2명이면_평균_중앙값_편차가_null이다() {
        sampleFolder();
        chartInfo(5, "6.0");
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(5L), any())).thenReturn(List.of(player(10, "80.00", 3), player(11, "90.00", 1)));

        Summary s = service.summary(ADMIN, 5L);

        assertThat(s.players()).isEqualTo(2);
        assertThat(s.records()).isEqualTo(4);
        assertThat(s.avgRate()).isNull();
        assertThat(s.medianRate()).isNull();
        assertThat(s.deviation()).isNull();
    }

    @Test
    void 기록이_없는_채보와_미정_채보도_요약이_나온다() {
        aggregates();
        chartInfo(7, null);
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(7L), any())).thenReturn(List.of());

        Summary s = service.summary(ADMIN, 7L);

        assertThat(s.players()).isZero();
        assertThat(s.avgRate()).isNull();
        assertThat(s.folderAvgRate()).isNull();
        assertThat(s.chart().tier()).isNull();
    }

    @Test
    void 요약은_레이팅_후보가_아닌_채보의_편차를_내지_않는다() {
        sampleFolder();
        chartInfo(8, "6.0");   // 폴더 6.0에 있지만 편차 집계(레이팅 후보)에는 없는 채보: 속성이 레이팅 제외 등
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(8L), any())).thenReturn(List.of(
                player(10, "100.00", 1), player(11, "90.00", 1), player(12, "95.00", 1)));

        Summary s = service.summary(ADMIN, 8L);

        assertThat(s.avgRate()).isEqualByComparingTo("95.00");
        assertThat(s.folderAvgRate()).isEqualByComparingTo("83.75");   // 폴더 평균은 후보 채보 1~4로 낸다: (95 + 80 + 90 + 70) / 4 (채보 5는 2명이라 빠진다)
        assertThat(s.deviation()).isNull();                           // 자기가 후보가 아니라 서로 다른 모집단을 빼지 않는다
    }

    @Test
    void 없는_채보는_404다() {
        aggregates();
        when(statsMapper.findChartInfo(77L, TABLE_ID)).thenReturn(null);

        assertThatThrownBy(() -> service.summary(ADMIN, 77L)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.NOT_FOUND);
        assertThatThrownBy(() -> service.players(ADMIN, 77L, null, 0, 20)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.NOT_FOUND);
    }

    // ---- 채보별 공개 유저 목록 (총점·티어는 한 번에)

    private static SkillService.RatedSkill rated(String total, String tierKey) {
        PlayerTierResponse tier = new PlayerTierResponse(tierKey, tierKey.toUpperCase(), 0, null, null);
        SkillResponse skill = new SkillResponse(NoteOption.SUPER_RANDOM_PLUS, d(total), d(total), BigDecimal.ZERO, tier, 15, 25, List.of(), List.of());
        return new SkillService.RatedSkill(skill, null);
    }

    /** ratedBatch가 받은 id마다 총점 = id (그래서 총점 정렬은 id 큰 순이 된다). */
    @SuppressWarnings("unchecked")
    private void ratedBatchByUserId() {
        lenient().when(skillService.ratedBatch(anyCollection())).thenAnswer(inv -> {
            Map<Long, SkillService.RatedSkill> map = new LinkedHashMap<>();
            for (Long id : (Collection<Long>) inv.getArgument(0)) {
                map.put(id, rated(id + ".00", "t" + id));
            }
            return map;
        });
    }

    private List<ChartPlayerRow> thirtyPlayers() {
        List<ChartPlayerRow> rows = new ArrayList<>();
        for (long i = 1; i <= 30; i++) {
            // 최고 달성률은 i가 클수록 낮고(100 - i), 횟수는 i가 클수록 많다
            rows.add(player(i, String.valueOf(100 - i) + ".00", i));
        }
        return rows;
    }

    @Test
    @SuppressWarnings("unchecked")
    void 유저가_30명이어도_총점_티어_계산은_후보_쿼리_한_번이다() {
        chartInfo(1, "6.0");
        aggregates();
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(thirtyPlayers());
        ratedBatchByUserId();

        Page<PlayerRow> page = service.players(ADMIN, 1L, "rate", 0, 20);

        assertThat(page.totalElements()).isEqualTo(30);
        assertThat(page.content()).hasSize(20);
        // 한 번에 가져온다: 유저마다 계산하는 ratedAll은 부르지 않고, ratedBatch는 이번 페이지의 20명을 담아 딱 한 번 부른다
        verify(skillService, times(1)).ratedBatch(anyCollection());
        verify(skillService, never()).ratedAll(anyCollection());
        verify(skillService, never()).rated(anyLong());
        verify(statsMapper, times(1)).findPlayerRows(anyString(), anyLong(), any());
        ArgumentCaptor<Collection<Long>> ids = ArgumentCaptor.forClass(Collection.class);
        verify(skillService).ratedBatch(ids.capture());
        assertThat(ids.getValue()).hasSize(20);
    }

    @Test
    void 총점_정렬은_전원의_총점을_한_번에_구해서_정렬한다() {
        chartInfo(1, "6.0");
        aggregates();
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(thirtyPlayers());
        ratedBatchByUserId();

        Page<PlayerRow> page = service.players(ADMIN, 1L, "score", 0, 5);

        verify(skillService, times(1)).ratedBatch(anyCollection());
        assertThat(page.content()).extracting(PlayerRow::userId).containsExactly(30L, 29L, 28L, 27L, 26L);
        assertThat(page.content().get(0).totalScore()).isEqualByComparingTo("30.00");
        assertThat(page.content().get(0).tier().key()).isEqualTo("t30");
    }

    @Test
    void 달성률_정렬과_횟수_정렬() {
        chartInfo(1, "6.0");
        aggregates();
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(thirtyPlayers());
        ratedBatchByUserId();

        assertThat(service.players(ADMIN, 1L, null, 0, 3).content()).extracting(PlayerRow::userId).containsExactly(1L, 2L, 3L);     // 달성률 높은 순(기본)
        assertThat(service.players(ADMIN, 1L, "plays", 0, 3).content()).extracting(PlayerRow::userId).containsExactly(30L, 29L, 28L); // 횟수 많은 순
        assertThat(service.players(ADMIN, 1L, "rate", 1, 3).content()).extracting(PlayerRow::userId).containsExactly(4L, 5L, 6L);    // 2쪽
    }

    @Test
    void 유저_줄에는_닉네임_티어_총점_최고_달성률_횟수_마지막_플레이만_있다() {
        chartInfo(1, "6.0");
        aggregates();
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(List.of(player(10, "93.456", 4)));
        ratedBatchByUserId();

        PlayerRow row = service.players(ADMIN, 1L, null, 0, 20).content().get(0);

        assertThat(row.userId()).isEqualTo(10L);
        assertThat(row.nickname()).isEqualTo("nick10");
        assertThat(row.bestRate()).isEqualByComparingTo("93.46");
        assertThat(row.playCount()).isEqualTo(4);
        assertThat(row.lastPlayedAt()).isEqualTo(Instant.parse("2026-11-10T03:00:00Z"));
    }

    @Test
    void 공개_유저가_한_명도_없는_채보는_빈_결과로_나오고_총점_계산을_부르지_않는다() {
        chartInfo(1, "6.0");
        aggregates();
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(List.of());

        for (String sort : new String[] {null, "rate", "plays", "score"}) {
            Page<PlayerRow> page = service.players(ADMIN, 1L, sort, 0, 20);

            assertThat(page.content()).as("sort=" + sort).isEmpty();
            assertThat(page.totalElements()).isZero();
            assertThat(page.totalPages()).isZero();
        }
        // 빈 유저 목록이 후보 쿼리(IN 목록)로 가지 않는다
        verify(skillService, never()).ratedBatch(anyCollection());
        verify(skillService, never()).ratedAll(anyCollection());
    }

    @Test
    void 총점을_계산할_수_없는_유저는_0점으로_나온다() {
        chartInfo(1, "6.0");
        aggregates();
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(List.of(player(10, "90.00", 1)));
        when(skillService.ratedBatch(anyCollection())).thenReturn(Map.of());

        PlayerRow row = service.players(ADMIN, 1L, null, 0, 20).content().get(0);

        assertThat(row.totalScore()).isEqualByComparingTo("0");
        assertThat(row.tier()).isNull();
    }

    // ---- 폴더 분포 (D88)

    private static FolderUserRow cell(long userId, String tier, int charts, String sum) {
        return new FolderUserRow(userId, "nick" + userId, d(tier), charts, d(sum), SAVED_AT);
    }

    /** DB는 UTC 그대로(LocalDateTime) 준다. 서비스는 Instant(UTC)로 바꿔 내려 준다. */
    private static final LocalDateTime SAVED_AT = LocalDateTime.of(2026, 11, 20, 15, 30, 0);

    private void folderRows(FolderUserRow... rows) {
        when(statsMapper.findFolderUserAverages(eq(SRN_PLUS), eq(TABLE_ID), eq("레이팅 제외"), any(LocalDateTime.class))).thenReturn(List.of(rows));
    }

    @Test
    void 폴더_분포는_폴더_오름차순으로_묶고_유저별_합과_채보_수를_그대로_내려_준다() {
        folderRows(cell(11, "7.0", 2, "180.00"), cell(10, "6.0", 3, "270.00"), cell(11, "6.0", 1, "95.50"));
        ratedBatchByUserId();

        FolderDistributionPage page = service.folderDistribution(ADMIN, 0, 100);

        assertThat(page.content()).extracting(f -> f.tier().toPlainString()).containsExactly("6.0", "7.0");
        assertThat(page.content().get(0).cells()).extracting(c -> c.userId()).containsExactly(10L, 11L);   // 폴더 안은 유저 id 순
        assertThat(page.content().get(0).cells().get(0).charts()).isEqualTo(3);
        assertThat(page.content().get(0).cells().get(0).sumRate()).isEqualByComparingTo("270.00");
        assertThat(page.totalElements()).isEqualTo(2);
        assertThat(page.meta().minPlayers()).isEqualTo(3);   // 표본 부족 기준은 응답에 실어 화면이 쓴다
    }

    @Test
    void 폴더_분포_칸은_마지막_기록_저장_시각을_UTC_Instant로_내려_준다() {
        folderRows(cell(10, "6.0", 3, "270.00"));
        ratedBatchByUserId();

        FolderDistributionPage page = service.folderDistribution(ADMIN, 0, 100);

        // 2026-11-20 15:30 UTC (Seoul로는 11-21 00:30이지만 날짜 변환은 화면이 한다)
        assertThat(page.content().get(0).cells().get(0).lastRecordedAt()).isEqualTo(java.time.Instant.parse("2026-11-20T15:30:00Z"));
    }

    @Test
    void 폴더_분포의_유저는_티어와_닉네임이_붙고_한_번만_나오며_티어는_후보_쿼리_한_번으로_구한다() {
        folderRows(cell(10, "6.0", 3, "270.00"), cell(10, "7.0", 2, "180.00"), cell(11, "6.0", 1, "95.50"));
        ratedBatchByUserId();

        FolderDistributionPage page = service.folderDistribution(ADMIN, 0, 100);

        assertThat(page.users()).extracting(u -> u.userId()).containsExactly(10L, 11L);
        assertThat(page.users().get(0).nickname()).isEqualTo("nick10");
        assertThat(page.users().get(0).tier().key()).isEqualTo("t10");
        verify(skillService, times(1)).ratedBatch(anyCollection());   // 유저 수와 상관없이 한 번(N+1 없음)
    }

    @Test
    void 폴더_분포는_폴더_단위로_페이지를_자르고_그_쪽의_유저만_티어를_구한다() {
        folderRows(cell(10, "6.0", 1, "90.00"), cell(11, "6.5", 1, "80.00"), cell(12, "7.0", 1, "70.00"));
        ratedBatchByUserId();

        FolderDistributionPage page = service.folderDistribution(ADMIN, 1, 2);

        assertThat(page.content()).extracting(f -> f.tier().toPlainString()).containsExactly("7.0");
        assertThat(page.totalPages()).isEqualTo(2);
        assertThat(page.users()).extracting(u -> u.userId()).containsExactly(12L);
    }

    @Test
    void 레이팅_서열표가_없으면_빈_결과이고_폴더_쿼리와_총점_계산을_부르지_않는다() {
        // 서열표가 없으면 tableId가 null이다. (채보 집계 쿼리는 null tableId로 불리지만 mock 기본값인 빈 목록을 돌려주면 된다.
        // 여기서 eq(TABLE_ID)로 스텁하면 인자가 달라 Mockito 엄격 스텁 오류가 난다.)
        when(tableRepository.findFirstByNoteOptionAndStatusOrderByIdAsc(NoteOption.SUPER_RANDOM_PLUS, TableStatus.ACTIVE)).thenReturn(Optional.empty());

        FolderDistributionPage page = service.folderDistribution(ADMIN, 0, 100);

        assertThat(page.content()).isEmpty();
        assertThat(page.users()).isEmpty();
        assertThat(page.totalPages()).isZero();
        verify(statsMapper, never()).findFolderUserAverages(any(), any(), any(), any());
        verify(skillService, never()).ratedBatch(anyCollection());
    }

    @Test
    void 서열표는_있지만_기록이_없으면_빈_결과이고_총점_계산을_부르지_않는다() {
        folderRows();

        FolderDistributionPage page = service.folderDistribution(ADMIN, 0, 100);

        assertThat(page.content()).isEmpty();
        assertThat(page.users()).isEmpty();
        verify(skillService, never()).ratedBatch(anyCollection());
    }

    @Test
    void 티어를_계산할_수_없는_유저는_티어_null로_나온다() {
        folderRows(cell(10, "6.0", 3, "270.00"));
        when(skillService.ratedBatch(anyCollection())).thenReturn(Map.of());

        FolderDistributionPage page = service.folderDistribution(ADMIN, 0, 100);

        assertThat(page.users().get(0).tier()).isNull();
    }

    @Test
    void 폴더_분포도_ADMIN_미만이거나_차단된_계정은_403이고_아무것도_읽지_않는다() {
        user(2L, Role.USER, true);
        user(3L, Role.ADMIN, false);

        for (long actor : new long[] {2L, 3L, 99L}) {
            assertThatThrownBy(() -> service.folderDistribution(actor, 0, 100))
                    .isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        }
        verifyNoInteractions(statsMapper);
    }

    // ---- 폴더 분포 상세 (D97)

    private static FolderRecordRow rec(long id, String title, String rate, boolean fc, boolean counted) {
        return new FolderRecordRow(id, 100 + id, title, id % 2 == 0 ? "BASS" : "GUITAR", "MASTER", d("9.50"), d("6.4"), d(rate), fc,
                LocalDateTime.of(2026, 11, 5, 3, 0, 0), counted);
    }

    private void detailRows(FolderRecordRow... rows) {
        when(statsMapper.findPublicNickname(10L)).thenReturn("nick10");
        when(statsMapper.findFolderUserRecords(eq(SRN_PLUS), eq(TABLE_ID), anyString(), eq(10L), any(BigDecimal.class), any(BigDecimal.class)))
                .thenReturn(List.of(rows));
    }

    @Test
    void 폴더_상세의_합계와_평균은_평균에_든_곡만으로_내고_제외된_곡은_개수만_센다() {
        detailRows(rec(1, "가", "90.00", false, true), rec(2, "나", "70.50", false, true), rec(3, "다", "99.00", false, false));

        FolderUserRecords r = service.folderUserRecords(ADMIN, d("6.4"), null, 10L, 0, 100);

        assertThat(r.countedCharts()).isEqualTo(2);
        assertThat(r.sumRate()).isEqualByComparingTo("160.50");
        assertThat(r.avgRate()).isEqualByComparingTo("80.25");   // 160.50 / 2 (폴더 분포의 sumRate / charts와 같은 값)
        assertThat(r.excludedCharts()).isEqualTo(1);
        assertThat(r.totalElements()).isEqualTo(3);
        assertThat(r.nickname()).isEqualTo("nick10");
    }

    @Test
    void 폴더_상세는_평균에_든_곡을_먼저_달성률_높은_순으로_내고_단계와_저장_시각을_붙인다() {
        detailRows(rec(3, "다", "99.00", false, false), rec(1, "가", "90.00", false, true), rec(2, "나", "100.00", false, true),
                rec(4, "라", "96.00", true, true));

        FolderUserRecords r = service.folderUserRecords(ADMIN, d("6.4"), null, 10L, 0, 100);

        assertThat(r.content()).extracting(c -> c.chart().songDifficultyId()).containsExactly(2L, 4L, 1L, 3L);
        assertThat(r.content()).extracting(c -> c.stage().label()).containsExactly("EXC", "FC", "S+", "SS");
        assertThat(r.content().get(2).savedAt()).isEqualTo(Instant.parse("2026-11-05T03:00:00Z"));
        assertThat(r.content().get(3).counted()).isFalse();
    }

    @Test
    void 폴더_상세는_쪽으로_자르지만_합계는_모든_곡으로_낸다() {
        detailRows(rec(1, "가", "90.00", false, true), rec(2, "나", "80.00", false, true), rec(3, "다", "70.00", false, true));

        FolderUserRecords r = service.folderUserRecords(ADMIN, d("6.4"), null, 10L, 1, 2);

        assertThat(r.content()).hasSize(1);
        assertThat(r.totalPages()).isEqualTo(2);
        assertThat(r.countedCharts()).isEqualTo(3);
        assertThat(r.avgRate()).isEqualByComparingTo("80.00");
    }

    @Test
    void 폴더_상세의_0_5_묶음은_folder부터_0_4_위까지를_읽는다() {
        when(statsMapper.findPublicNickname(10L)).thenReturn("nick10");

        FolderUserRecords r = service.folderUserRecords(ADMIN, d("6.0"), "0.5", 10L, 0, 100);

        ArgumentCaptor<BigDecimal> to = ArgumentCaptor.forClass(BigDecimal.class);
        verify(statsMapper).findFolderUserRecords(eq(SRN_PLUS), eq(TABLE_ID), anyString(), eq(10L), eq(d("6.0")), to.capture());
        assertThat(to.getValue()).isEqualByComparingTo("6.4");
        assertThat(r.tierTo()).isEqualByComparingTo("6.4");
        assertThat(r.avgRate()).isNull();   // 평균에 든 곡이 없으면 평균 없음(0으로 나누지 않는다)
        assertThat(r.content()).isEmpty();
    }

    @Test
    void 폴더_상세는_공개가_아니거나_없는_유저를_404로_막고_기록을_읽지_않는다() {
        // findPublicNickname이 null(비공개·차단·탈퇴·없는 유저 모두)
        assertThatThrownBy(() -> service.folderUserRecords(ADMIN, d("6.4"), null, 99L, 0, 100))
                .isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.NOT_FOUND);
        verify(statsMapper, never()).findFolderUserRecords(any(), any(), any(), any(), any(), any());
    }

    @Test
    void 폴더_상세는_허용하지_않는_단위와_폴더_값을_400으로_막는다() {
        for (String unit : new String[] {"1", "0.25", "abc", "0.5; DROP"}) {
            assertThatThrownBy(() -> service.folderUserRecords(ADMIN, d("6.4"), unit, 10L, 0, 100))
                    .isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.VALIDATION_ERROR);
        }
        for (String folder : new String[] {"6.45", "-0.1", "100.0"}) {
            assertThatThrownBy(() -> service.folderUserRecords(ADMIN, d(folder), null, 10L, 0, 100))
                    .isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.VALIDATION_ERROR);
        }
        verify(statsMapper, never()).findFolderUserRecords(any(), any(), any(), any(), any(), any());
    }

    @Test
    void 폴더_상세도_ADMIN_미만이거나_차단된_계정은_403이고_아무것도_읽지_않는다() {
        user(2L, Role.USER, true);
        user(3L, Role.ADMIN, false);

        for (long actor : new long[] {2L, 3L, 99L}) {
            assertThatThrownBy(() -> service.folderUserRecords(actor, d("6.4"), null, 10L, 0, 100))
                    .isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        }
        verifyNoInteractions(statsMapper);
    }

    // ---- 곡 상세 (D123)

    /** 폴더 6.0의 채보 1~4(플레이어 3명씩, 평균 95·80·90·70)가 레이팅 후보. 채보 1은 Guitar·단일이고 채보 2는 Bass·이중, 3·4는 Guitar·단일. */
    private void detailFolder() {
        deviationRows(
                dagg(1, "6.0", "GUITAR", "단일", 3, "285", "27125"),   // 합·제곱합은 폴더 평균(평균 = 합 ÷ 3)에만 쓰인다. 보고 있는 채보(1)의 곡 SE는 유저 줄에서 따로 낸다
                dagg(2, "6.0", "BASS", "이중", 3, "240", "19200"),
                dagg(3, "6.0", "GUITAR", "단일", 3, "270", "24300"),
                dagg(4, "6.0", "GUITAR", "단일", 3, "210", "14700"),
                dagg(9, "6.0", "BASS", "단일", 3, "300", "30000"));    // 평균 100
    }

    @Test
    void 곡_상세는_요약_숫자에_사분위와_구간_개수와_SE를_더해_내려_준다() {
        detailFolder();
        chartInfo(1, "6.0");
        // 유저별 최고 [100, 96, 94, 92, 88, 85]: n=6
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(List.of(
                player(10, "100.00", 2), player(11, "96.00", 1), player(12, "94.00", 1), player(13, "92.00", 1),
                player(14, "88.00", 1), player(15, "85.00", 1)));

        ChartDetail d = service.detail(ADMIN, 1L, null);

        // 평균 555/6 = 92.5, 중앙값 (92 + 94)/2 = 93, 사분위: 정렬 [85, 88, 92, 94, 96, 100] 아래 [85, 88, 92] -> 88, 위 [94, 96, 100] -> 96
        assertThat(d.players()).isEqualTo(6);
        assertThat(d.records()).isEqualTo(7);
        assertThat(d.avgRate()).isEqualByComparingTo("92.50");
        assertThat(d.medianRate()).isEqualByComparingTo("93.00");
        assertThat(d.q1Rate()).isEqualByComparingTo("88.00");
        assertThat(d.q3Rate()).isEqualByComparingTo("96.00");
        // 구간: 80 미만 0, S(80~87.49) [85] 1, S+(87.5~94.99) [88, 92, 94] 3, SS [96] 1, MAX [100] 1
        assertThat(d.bins()).isEqualTo(new ChartStatsResponse.Bins(0, 1, 3, 1, 1));
        // 표본 SD: 편차 제곱합 = 7.5² + 3.5² + 1.5² + 0.5² + 4.5² + 7.5² = 56.25 + 12.25 + 2.25 + 0.25 + 20.25 + 56.25 = 147.5, /5 = 29.5, √29.5 ≈ 5.4314, SE ≈ 5.4314/√6 ≈ 2.2174
        assertThat(d.songSe()).isEqualByComparingTo("2.22");
        assertThat(d.basis()).isEqualTo("all");
        assertThat(d.lowSample()).isFalse();
        assertThat(d.levelPeers()).isNull();
        assertThat(d.pattern()).isEqualTo("단일");
        // 폴더 평균 (자기 제외 2·3·4·9 = 80, 90, 70, 100) = 85, 편차 +7.5
        assertThat(d.folderAvgRate()).isEqualByComparingTo("85.00");
        assertThat(d.deviation()).isEqualByComparingTo("7.50");
        assertThat(d.compareCharts()).isEqualTo(4);
        assertThat(d.folderSe()).isNotNull();
        assertThat(d.deviationSe()).isNotNull();
    }

    @Test
    void 곡_상세_사분위는_플레이어_4명이면_null이고_구간_개수는_나온다() {
        detailFolder();
        chartInfo(1, "6.0");
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(List.of(
                player(10, "100.00", 1), player(11, "96.00", 1), player(12, "94.00", 1), player(13, "70.00", 1)));

        ChartDetail d = service.detail(ADMIN, 1L, null);

        assertThat(d.players()).isEqualTo(4);
        assertThat(d.q1Rate()).isNull();
        assertThat(d.q3Rate()).isNull();
        assertThat(d.bins()).isEqualTo(new ChartStatsResponse.Bins(1, 0, 1, 1, 1));
        assertThat(d.lowSample()).isTrue();   // 5명 미만
    }

    @Test
    void 곡_상세_플레이어_3명은_숫자와_구간_개수가_나오고_2명은_모두_null이다() {
        detailFolder();
        chartInfo(1, "6.0");
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(List.of(
                player(10, "70.00", 1), player(11, "75.00", 1), player(12, "82.00", 1)));

        ChartDetail three = service.detail(ADMIN, 1L, null);

        assertThat(three.avgRate()).isNotNull();
        assertThat(three.medianRate()).isEqualByComparingTo("75.00");
        assertThat(three.songSe()).isNotNull();
        assertThat(three.bins()).isEqualTo(new ChartStatsResponse.Bins(2, 1, 0, 0, 0));   // 시안 ⑥ 모양: ~80: 2 · S: 1
        assertThat(three.q1Rate()).isNull();

        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(List.of(player(10, "70.00", 1), player(11, "75.00", 1)));

        ChartDetail two = service.detail(ADMIN, 1L, null);

        assertThat(two.players()).isEqualTo(2);
        assertThat(two.avgRate()).isNull();
        assertThat(two.medianRate()).isNull();
        assertThat(two.songSe()).isNull();
        assertThat(two.bins()).isNull();
        assertThat(two.deviation()).isNull();
    }

    @Test
    void 곡_상세는_basis에_따라_폴더_평균과_비교_채보_수가_달라진다() {
        detailFolder();
        chartInfo(1, "6.0");
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(List.of(
                player(10, "90.00", 1), player(11, "90.00", 1), player(12, "90.00", 1)));

        // 전체: 2·3·4·9 = (80 + 90 + 70 + 100) / 4 = 85
        ChartDetail all = service.detail(ADMIN, 1L, "all");
        assertThat(all.folderAvgRate()).isEqualByComparingTo("85.00");
        assertThat(all.compareCharts()).isEqualTo(4);
        // 같은 속성(단일): 3·4·9 = (90 + 70 + 100) / 3 = 86.67
        ChartDetail pattern = service.detail(ADMIN, 1L, "pattern");
        assertThat(pattern.basis()).isEqualTo("pattern");
        assertThat(pattern.folderAvgRate()).isEqualByComparingTo("86.67");
        assertThat(pattern.compareCharts()).isEqualTo(3);
        // 같은 파트(Guitar): 3·4 두 개뿐이라 3개 미만 -> 평균 null, 비교 채보 수는 실제 수 2
        ChartDetail part = service.detail(ADMIN, 1L, "part");
        assertThat(part.basis()).isEqualTo("part");
        assertThat(part.folderAvgRate()).isNull();
        assertThat(part.deviation()).isNull();
        assertThat(part.compareCharts()).isEqualTo(2);
        assertThat(part.folderSe()).isNull();
    }

    @Test
    void 곡_상세의_밖의_basis는_400이고_아무것도_읽지_않는다() {
        for (String bad : new String[] {"ALL", "x", "part; DROP"}) {
            assertThatThrownBy(() -> service.detail(ADMIN, 1L, bad)).isInstanceOf(ApiException.class)
                    .extracting("errorCode").isEqualTo(ErrorCode.VALIDATION_ERROR);
        }
        verify(statsMapper, never()).findChartInfo(anyLong(), any());
        verify(statsMapper, never()).findPlayerRows(any(), anyLong(), any());
    }

    @Test
    void 곡_상세는_USER와_차단된_계정에는_403이고_없는_채보는_404다() {
        user(2L, Role.USER, true);
        user(3L, Role.ADMIN, false);
        for (long actor : new long[] {2L, 3L, 99L}) {
            assertThatThrownBy(() -> service.detail(actor, 1L, null)).isInstanceOf(ApiException.class)
                    .extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        }
        verifyNoInteractions(statsMapper);

        aggregates();
        when(statsMapper.findChartInfo(77L, TABLE_ID)).thenReturn(null);
        assertThatThrownBy(() -> service.detail(ADMIN, 77L, null)).isInstanceOf(ApiException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.NOT_FOUND);
    }

    @Test
    void 미정_곡_상세는_편차_대신_같은_레벨_확정_채보_요약을_낸다() {
        aggregates();
        chartInfo(7, null);   // 레벨 9.50, 기준 난이도 없음
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(7L), any())).thenReturn(List.of(
                player(10, "90.00", 1), player(11, "80.00", 1), player(12, "70.00", 1)));
        when(statsMapper.findLevelPeerTiers(TABLE_ID, d("9.50"), 7L)).thenReturn(List.of(d("6.9"), d("6.2"), d("6.5")));

        ChartDetail d = service.detail(ADMIN, 7L, null);

        assertThat(d.chart().tier()).isNull();
        assertThat(d.folderAvgRate()).isNull();
        assertThat(d.deviation()).isNull();
        assertThat(d.deviationSe()).isNull();
        assertThat(d.levelPeers().count()).isEqualTo(3);
        assertThat(d.levelPeers().min()).isEqualByComparingTo("6.2");
        assertThat(d.levelPeers().median()).isEqualByComparingTo("6.5");
        assertThat(d.levelPeers().max()).isEqualByComparingTo("6.9");
        assertThat(d.avgRate()).isEqualByComparingTo("80.00");
    }

    @Test
    void 미정_곡의_같은_레벨_확정_채보가_2개면_levelPeers가_null이고_기준_난이도_있는_곡은_읽지_않는다() {
        aggregates();
        chartInfo(7, null);
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(7L), any())).thenReturn(List.of());
        when(statsMapper.findLevelPeerTiers(TABLE_ID, d("9.50"), 7L)).thenReturn(List.of(d("6.2"), d("6.9")));

        assertThat(service.detail(ADMIN, 7L, null).levelPeers()).isNull();

        chartInfo(1, "6.0");
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(List.of());
        service.detail(ADMIN, 1L, null);
        verify(statsMapper, never()).findLevelPeerTiers(any(), any(), eq(1L));   // 기준 난이도가 있는 곡은 같은 레벨 요약을 내지 않는다
    }

    @Test
    void 곡_상세는_응답에_유저_값_필드가_없다() {
        // 개별 유저 값(닉네임·유저 id·유저별 달성률)이 응답에 새지 않게: 필드 이름을 검사한다
        for (java.lang.reflect.RecordComponent c : ChartDetail.class.getRecordComponents()) {
            assertThat(c.getName()).doesNotContainIgnoringCase("user").doesNotContainIgnoringCase("nickname").doesNotContainIgnoringCase("email");
        }
        for (java.lang.reflect.RecordComponent c : ChartStatsResponse.Bins.class.getRecordComponents()) {
            assertThat(c.getType()).isEqualTo(int.class);   // 개수뿐
        }
    }

    // ---- bin 필터 (D123)

    @Test
    void bin을_주면_그_달성률_구간의_플레이어만_나온다() {
        chartInfo(1, "6.0");
        aggregates();
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(List.of(
                player(10, "79.99", 1), player(11, "80.00", 1), player(12, "87.49", 1), player(13, "87.50", 1),
                player(14, "94.99", 1), player(15, "95.00", 1), player(16, "99.99", 1), player(17, "100.00", 1)));
        ratedBatchByUserId();

        assertThat(service.players(ADMIN, 1L, null, "lt80", 0, 20).content()).extracting(PlayerRow::userId).containsExactly(10L);
        assertThat(service.players(ADMIN, 1L, null, "s", 0, 20).content()).extracting(PlayerRow::userId).containsExactly(12L, 11L);
        assertThat(service.players(ADMIN, 1L, null, "sp", 0, 20).content()).extracting(PlayerRow::userId).containsExactly(14L, 13L);
        assertThat(service.players(ADMIN, 1L, null, "ss", 0, 20).content()).extracting(PlayerRow::userId).containsExactly(16L, 15L);
        Page<PlayerRow> max = service.players(ADMIN, 1L, null, "max", 0, 20);
        assertThat(max.content()).extracting(PlayerRow::userId).containsExactly(17L);
        assertThat(max.totalElements()).isEqualTo(1);
        // 비우면 전체
        assertThat(service.players(ADMIN, 1L, null, null, 0, 20).totalElements()).isEqualTo(8);
        assertThat(service.players(ADMIN, 1L, null, "", 0, 20).totalElements()).isEqualTo(8);
    }

    @Test
    void 밖의_bin은_400이고_DB를_읽지_않는다() {
        for (String bad : new String[] {"LT80", "S+", "x", "1; DROP"}) {
            assertThatThrownBy(() -> service.players(ADMIN, 1L, null, bad, 0, 20)).isInstanceOf(ApiException.class)
                    .extracting("errorCode").isEqualTo(ErrorCode.VALIDATION_ERROR);
        }
        verify(statsMapper, never()).findPlayerRows(any(), anyLong(), any());
    }

    // ---- band 필터·구간별 요약·산점도 (D124)

    /** 구간표(시드와 같은 24단계)를 준비한다. */
    private void tiers() {
        lenient().when(playerTierRepository.findAllByOrderBySortOrderAsc()).thenReturn(PlayerBandTest.seededTiers());
    }

    /** ratedBatch가 유저 id마다 정해진 총점을 돌려준다(정해지지 않은 id는 총점 0, 레이팅 없음). */
    @SuppressWarnings("unchecked")
    private void ratedTotals(Map<Long, String> totals) {
        lenient().when(skillService.ratedBatch(anyCollection())).thenAnswer(inv -> {
            Map<Long, SkillService.RatedSkill> map = new LinkedHashMap<>();
            for (Long id : (Collection<Long>) inv.getArgument(0)) {
                map.put(id, rated(totals.getOrDefault(id, "0"), "t" + id));
            }
            return map;
        });
    }

    /** 총점 경계 4명: 6,999.99(저) / 7,000.00(중) / 9,999.99(중) / 10,000.00(고). 달성률은 id 순서대로 낮아진다. */
    private void boundaryPlayers() {
        chartInfo(1, "6.0");
        tiers();
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(List.of(
                player(1, "99.00", 1), player(2, "97.00", 1), player(3, "95.00", 1), player(4, "81.00", 1)));
        ratedTotals(Map.of(1L, "10000.00", 2L, "9999.99", 3L, "7000.00", 4L, "6999.99"));
    }

    @Test
    void band을_주면_그_총점_구간의_플레이어만_나오고_경계_총점이_갈린다() {
        boundaryPlayers();

        assertThat(service.players(ADMIN, 1L, null, null, "low", 0, 20).content()).extracting(PlayerRow::userId).containsExactly(4L);
        assertThat(service.players(ADMIN, 1L, null, null, "mid", 0, 20).content()).extracting(PlayerRow::userId).containsExactly(2L, 3L);
        Page<PlayerRow> high = service.players(ADMIN, 1L, null, null, "high", 0, 20);
        assertThat(high.content()).extracting(PlayerRow::userId).containsExactly(1L);
        assertThat(high.totalElements()).isEqualTo(1);
        // 비우면 전체
        assertThat(service.players(ADMIN, 1L, null, null, null, 0, 20).totalElements()).isEqualTo(4);
        assertThat(service.players(ADMIN, 1L, null, null, "", 0, 20).totalElements()).isEqualTo(4);
    }

    @Test
    void band과_bin을_같이_주면_교집합이다() {
        boundaryPlayers();

        // 중 구간(2, 3번) 중 SS(95~99.99)는 둘 다, S(80~87.49)는 없다. 고 구간(1번, 99.00)은 SS
        assertThat(service.players(ADMIN, 1L, null, "ss", "mid", 0, 20).content()).extracting(PlayerRow::userId).containsExactly(2L, 3L);
        assertThat(service.players(ADMIN, 1L, null, "s", "mid", 0, 20).content()).isEmpty();
        assertThat(service.players(ADMIN, 1L, null, "ss", "high", 0, 20).content()).extracting(PlayerRow::userId).containsExactly(1L);
        assertThat(service.players(ADMIN, 1L, null, "ss", "low", 0, 20).content()).isEmpty();   // 저 구간(4번)은 81.00 = S
        assertThat(service.players(ADMIN, 1L, null, "s", "low", 0, 20).content()).extracting(PlayerRow::userId).containsExactly(4L);
    }

    @Test
    void band을_줘도_총점_조회는_후보_쿼리_한_번이다() {
        boundaryPlayers();

        service.players(ADMIN, 1L, "rate", null, "mid", 0, 20);
        service.players(ADMIN, 1L, "score", null, "mid", 0, 20);

        verify(skillService, times(2)).ratedBatch(anyCollection());   // 호출마다 한 번(구간 걸러내기 + 정렬 + 페이지 표시가 같은 맵을 쓴다)
    }

    @Test
    void 밖의_band은_400이고_DB를_읽지_않는다() {
        for (String bad : new String[] {"LOW", "all", "1; DROP", "mid,high"}) {
            assertThatThrownBy(() -> service.players(ADMIN, 1L, null, null, bad, 0, 20)).isInstanceOf(ApiException.class)
                    .extracting("errorCode").isEqualTo(ErrorCode.VALIDATION_ERROR);
        }
        verify(statsMapper, never()).findPlayerRows(any(), anyLong(), any());
    }

    @Test
    void 구간별_요약_경계_총점으로_저_중_고에_나뉘고_평균_중앙값은_손계산과_같다() {
        chartInfo(1, "6.0");
        tiers();
        // 저 2명(6,999.99 / 0) -> 표본 부족, 중 3명(7,000 / 8,000 / 9,999.99): 90, 92, 94 -> 평균 92, 중앙 92, 고 4명(10,000 이상): 96, 97, 98, 99 -> 평균 97.5, 중앙 97.5
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(List.of(
                player(1, "70.00", 1), player(2, "80.00", 1),
                player(3, "90.00", 1), player(4, "92.00", 1), player(5, "94.00", 1),
                player(6, "96.00", 1), player(7, "97.00", 1), player(8, "98.00", 1), player(9, "99.00", 1)));
        ratedTotals(Map.of(1L, "6999.99", 2L, "0", 3L, "7000.00", 4L, "8000.00", 5L, "9999.99",
                6L, "10000.00", 7L, "10500.00", 8L, "11000.00", 9L, "11500.00"));

        ChartBands result = service.bands(ADMIN, 1L);

        assertThat(result.players()).isEqualTo(9);
        assertThat(result.bands()).extracting(BandSummary::band).containsExactly("low", "mid", "high");
        BandSummary low = result.bands().get(0);
        assertThat(low.players()).isEqualTo(2);
        assertThat(low.avgRate()).isNull();
        assertThat(low.medianRate()).isNull();
        assertThat(low.minRate()).isNull();                        // 최저·최고도 3명 미만이면 숨긴다
        assertThat(low.maxRate()).isNull();
        BandSummary mid = result.bands().get(1);
        assertThat(mid.players()).isEqualTo(3);                    // n=3은 값이 나온다
        assertThat(mid.avgRate()).isEqualByComparingTo("92.00");
        assertThat(mid.medianRate()).isEqualByComparingTo("92.00");
        assertThat(mid.minRate()).isEqualByComparingTo("90.00");
        assertThat(mid.maxRate()).isEqualByComparingTo("94.00");
        BandSummary high = result.bands().get(2);
        assertThat(high.players()).isEqualTo(4);
        assertThat(high.avgRate()).isEqualByComparingTo("97.50");
        assertThat(high.medianRate()).isEqualByComparingTo("97.50");   // 짝수 명: 가운데 97, 98의 평균
        assertThat(high.minRate()).isEqualByComparingTo("96.00");
        assertThat(high.maxRate()).isEqualByComparingTo("99.00");
        assertThat(result.points()).isNull();                      // 9명 < 18명
        assertThat(result.scatterMinPlayers()).isEqualTo(18);
    }

    @Test
    void 구간_인원이_0명이어도_세_줄이_나오고_값은_null이다() {
        chartInfo(1, "6.0");
        tiers();
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(List.of());

        ChartBands result = service.bands(ADMIN, 1L);

        assertThat(result.players()).isZero();
        assertThat(result.bands()).hasSize(3).allSatisfy(b -> {
            assertThat(b.players()).isZero();
            assertThat(b.avgRate()).isNull();
            assertThat(b.medianRate()).isNull();
            assertThat(b.minRate()).isNull();
            assertThat(b.maxRate()).isNull();
        });
        assertThat(result.points()).isNull();
        verify(skillService, never()).ratedBatch(anyCollection());   // 플레이어가 없으면 총점 쿼리도 나가지 않는다
    }

    private void players(int count) {
        chartInfo(1, "6.0");
        tiers();
        List<ChartPlayerRow> rows = new ArrayList<>();
        Map<Long, String> totals = new LinkedHashMap<>();
        for (long i = 1; i <= count; i++) {
            rows.add(player(i, "80.00", 1));
            totals.put(i, (6000 + i * 100) + ".50");
        }
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(rows);
        ratedTotals(totals);
    }

    @Test
    void 산점도_점은_플레이어_17명이면_없고_18명이면_있다() {
        players(17);
        assertThat(service.bands(ADMIN, 1L).points()).isNull();

        players(18);
        List<ScatterPoint> points = service.bands(ADMIN, 1L).points();
        assertThat(points).hasSize(18);
        assertThat(points.get(0).score()).isEqualByComparingTo("6100.50");   // 총점 오름차순, 소수 둘째 자리
        assertThat(points.get(0).rate()).isEqualByComparingTo("80.00");
    }

    @Test
    void 산점도_점의_순서는_유저_id_순서가_아니라_값_순서다() {
        chartInfo(1, "6.0");
        tiers();
        when(statsMapper.findPlayerRows(eq(SRN_PLUS), eq(1L), any())).thenReturn(
                java.util.stream.LongStream.rangeClosed(1, 18).mapToObj(i -> player(i, "90.00", 1)).toList());
        Map<Long, String> totals = new LinkedHashMap<>();
        for (long i = 1; i <= 18; i++) {
            totals.put(i, (19 - i) + "00.00");   // id가 클수록 총점이 낮다
        }
        ratedTotals(totals);

        List<ScatterPoint> points = service.bands(ADMIN, 1L).points();

        assertThat(points).extracting(ScatterPoint::score).isSorted();
        assertThat(points.get(0).score()).isEqualByComparingTo("100.00");
    }

    @Test
    void 구간_요약_응답에는_식별_필드가_없다() {
        for (Class<?> type : new Class<?>[] {ChartBands.class, BandSummary.class, ScatterPoint.class}) {
            assertThat(java.util.Arrays.stream(type.getRecordComponents()).map(c -> c.getName().toLowerCase(java.util.Locale.ROOT)))
                    .noneMatch(n -> n.contains("nick") || n.contains("user") || n.contains("id") || n.contains("tier") || n.contains("email")
                            || n.contains("role") || n.contains("google") || n.contains("sub"));
        }
        assertThat(java.util.Arrays.stream(ScatterPoint.class.getRecordComponents()).map(java.lang.reflect.RecordComponent::getName))
                .containsExactly("score", "rate");
        assertThat(java.util.Arrays.stream(ChartBands.class.getRecordComponents()).map(java.lang.reflect.RecordComponent::getName))
                .containsExactly("players", "scatterMinPlayers", "bands", "points");
    }

    @Test
    void 구간_요약은_구간을_골라도_새로_계산해_내보내지_않는다_파라미터가_없고_늘_전체_기준이다() throws NoSuchMethodException {
        // 구간(band) 선택은 players() 목록에만 있고 bands()는 곡 id 하나만 받는다: 필터한 구간의 평균·SE가 나갈 길이 없다
        assertThat(ChartStatsService.class.getMethod("bands", Long.class, Long.class).getParameterCount()).isEqualTo(2);
    }

    @Test
    void 구간_요약의_권한과_404() {
        user(2L, Role.USER, true);
        assertThatThrownBy(() -> service.bands(2L, 1L)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        assertThatThrownBy(() -> service.bands(null, 1L)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        verify(statsMapper, never()).findPlayerRows(any(), anyLong(), any());

        when(statsMapper.findChartInfo(77L, TABLE_ID)).thenReturn(null);
        assertThatThrownBy(() -> service.bands(ADMIN, 77L)).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.NOT_FOUND);
    }

    @Test
    void 구간_요약을_부르면_기존_상세_응답_필드는_그대로다() {
        // /detail은 건드리지 않았다: ChartDetail 필드 이름이 D123 그대로인지 한 번 고정한다
        assertThat(java.util.Arrays.stream(ChartDetail.class.getRecordComponents()).map(java.lang.reflect.RecordComponent::getName))
                .containsExactly("chart", "pattern", "players", "records", "avgRate", "medianRate", "q1Rate", "q3Rate", "folderAvgRate",
                        "deviation", "folderSampleCharts", "compareCharts", "basis", "songSe", "folderSe", "deviationSe", "bins", "levelPeers",
                        "lowSample", "meta");
    }
}
