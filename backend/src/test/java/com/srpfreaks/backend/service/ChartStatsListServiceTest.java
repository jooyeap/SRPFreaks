package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.dto.ChartStatsResponse.ChartListPage;
import com.srpfreaks.backend.dto.ChartStatsResponse.ChartListRow;
import com.srpfreaks.backend.entity.DifficultyTable;
import com.srpfreaks.backend.entity.NoteOption;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.entity.TableStatus;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.mapper.ChartListAggregateRow;
import com.srpfreaks.backend.mapper.ChartStatsMapper;
import com.srpfreaks.backend.repository.DifficultyTableRepository;
import com.srpfreaks.backend.repository.SongRepository;
import com.srpfreaks.backend.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * 서열표 분석 곡 목록(D122) 서비스. DB 없이 mapper를 가짜로 두고 필터·정렬·페이지·편차 연결·권한·화이트리스트를 확인한다.
 * 숫자는 직접 계산한 값이다(아래 sample() 주석). 쿼리 자체(비공개 유저 제외, 미정 포함 조건)는 ChartStatsMapperTest가 실제 MySQL에서 확인한다.
 */
@ExtendWith(MockitoExtension.class)
class ChartStatsListServiceTest {

    static final long ADMIN = 1L;
    static final long TABLE_ID = 5L;
    static final String SRN_PLUS = NoteOption.SUPER_RANDOM_PLUS.name();

    @Mock UserRepository userRepository;
    @Mock ChartStatsMapper statsMapper;
    @Mock SkillService skillService;
    @Mock DifficultyTableRepository tableRepository;
    @Mock SongRepository songRepository;

    ChartStatsListService service;

    @BeforeEach
    void setUp() {
        // 2026-11-14 12:00 KST
        Clock clock = Clock.fixed(Instant.parse("2026-11-14T03:00:00Z"), ZoneOffset.UTC);
        service = new ChartStatsListService(userRepository, statsMapper, skillService, tableRepository, songRepository, clock);
        user(ADMIN, Role.ADMIN, true);
        lenient().when(skillService.ratingConfig()).thenReturn(config());
        DifficultyTable table = DifficultyTable.create("SRN+ 서열표", null, NoteOption.SUPER_RANDOM_PLUS);
        ReflectionTestUtils.setField(table, "id", TABLE_ID);
        lenient().when(tableRepository.findFirstByNoteOptionAndStatusOrderByIdAsc(NoteOption.SUPER_RANDOM_PLUS, TableStatus.ACTIVE))
                .thenReturn(Optional.of(table));
        lenient().when(statsMapper.countPublicUsers()).thenReturn(12);
    }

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

    private void user(long id, Role role, boolean active) {
        User u = User.create("sub" + id, "u" + id + "@example.com", "nick" + id, role);
        ReflectionTestUtils.setField(u, "id", id);
        if (!active) {
            u.block();
        }
        lenient().when(userRepository.findById(id)).thenReturn(Optional.of(u));
    }

    private static BigDecimal d(String v) {
        return new BigDecimal(v);
    }

    /** sumSq가 null이면 유저 값이 모두 같다고 보고(제곱합 = 합² / 인원) 곡 SE를 0으로 둔다. */
    private static ChartListAggregateRow row(long id, String tier, String part, String difficulty, String pattern, int players, String sum,
                                             String sumSq, long records, long recent) {
        BigDecimal sumValue = d(sum);
        BigDecimal sq = sumSq != null ? d(sumSq)
                : sumValue.multiply(sumValue).divide(BigDecimal.valueOf(players), 6, RoundingMode.HALF_UP);
        return new ChartListAggregateRow(id, 100 + id, "곡" + id, part, difficulty, d("9.50"), tier == null ? null : d(tier), pattern,
                players, records, sumValue, sq, recent);
    }

    private void rows(ChartListAggregateRow... rows) {
        lenient().when(statsMapper.findChartListAggregates(eq(SRN_PLUS), eq(TABLE_ID), eq("레이팅 제외"), any(LocalDateTime.class)))
                .thenReturn(List.of(rows));
    }

    /**
     * 폴더 6.0: 채보 1~4는 3명씩(평균 95·80·90·70), 5는 2명(평균 없음), 6은 미정(4명, 평균 75), 폴더 7.0: 채보 7(5명, 평균 90, 비교 채보 없음).
     * 폴더 6.0 편차(basis=all, 자기와 표본 부족 채보를 뺀 나머지의 평균): 1 → (80+90+70)/3=80 → +15, 2 → (95+90+70)/3=85 → −5,
     * 3 → (95+80+70)/3=81.67 → +8.33, 4 → (95+80+90)/3=88.33 → −18.33. 채보 5·6·7은 편차 없음.
     * 채보 2는 속성 복합·ADV·Bass 아님, 3은 Bass, 4는 EXT.
     */
    private void sample() {
        rows(
                row(1, "6.0", "GUITAR", "MASTER", "단일", 3, "285", null, 5, 2),
                row(2, "6.0", "GUITAR", "ADVANCED", "복합", 3, "240", null, 9, 0),
                row(3, "6.0", "BASS", "MASTER", "단일", 3, "270", null, 7, 4),
                row(4, "6.0", "GUITAR", "EXTREME", "단일", 3, "210", null, 6, 1),
                row(5, "6.0", "GUITAR", "MASTER", "단일", 2, "170", null, 20, 0),
                row(6, null, "GUITAR", "MASTER", null, 4, "300", null, 11, 3),
                row(7, "7.0", "GUITAR", "MASTER", "단일", 5, "450", null, 3, 9));
    }

    private static ChartStatsListService.Query query() {
        return new ChartStatsListService.Query(null, null, null, null, null, null, null, null, null, null, null, 0, 50);
    }

    private static ChartStatsListService.Query withSort(String sort, String dir) {
        ChartStatsListService.Query q = query();
        return new ChartStatsListService.Query(q.q(), q.part(), q.difficulty(), q.pattern(), q.tier(), q.tierMin(), q.tierMax(),
                q.minPlayers(), q.basis(), sort, dir, q.page(), q.size());
    }

    private static ChartStatsListService.Query filter(String part, List<String> difficulty, List<String> pattern, String tier,
                                                      String tierMin, String tierMax, String minPlayers, String basis) {
        return new ChartStatsListService.Query(null, part, difficulty, pattern, tier, tierMin, tierMax, minPlayers, basis, null, null, 0, 50);
    }

    private List<Long> ids(ChartListPage page) {
        return page.content().stream().map(r -> r.chart().songDifficultyId()).toList();
    }

    private List<Long> ids(ChartStatsListService.Query query) {
        return ids(service.list(ADMIN, query));
    }

    // ---- 기본 목록·정렬

    @Test
    void 기본은_편차_절대값_큰_순이고_표본_3명_미만은_빠지며_편차가_없는_줄은_맨_아래다() {
        sample();

        ChartListPage page = service.list(ADMIN, query());

        // |편차|: 4=18.33, 1=15, 3=8.33, 2=5. 편차가 없는 6(미정)·7(비교 채보 없음)은 채보 id 순으로 맨 아래. 5는 2명이라 minPlayers 3에서 빠진다
        assertThat(ids(page)).containsExactly(4L, 1L, 3L, 2L, 6L, 7L);
        assertThat(page.sortApplied()).isEqualTo("deviation");
        assertThat(page.dir()).isEqualTo("desc");
        assertThat(page.basis()).isEqualTo("all");
        assertThat(page.minPlayers()).isEqualTo(3);
        assertThat(page.totalElements()).isEqualTo(6);
        assertThat(page.meta().publicUsers()).isEqualTo(12);
        assertThat(page.meta().generatedAt()).isEqualTo(Instant.parse("2026-11-14T03:00:00Z"));
    }

    @Test
    void 편차_오름차순은_절대값이_작은_순이고_값이_없는_줄은_여전히_맨_아래다() {
        sample();

        assertThat(ids(withSort("deviation", "asc"))).containsExactly(2L, 3L, 1L, 4L, 6L, 7L);
    }

    @Test
    void 줄의_숫자는_편차_목록_정의와_같다() {
        sample();

        List<ChartListRow> content = service.list(ADMIN, query()).content();
        ChartListRow first = content.get(0);   // 채보 4

        assertThat(first.avgRate()).isEqualByComparingTo("70.00");
        assertThat(first.folderAvgRate()).isEqualByComparingTo("88.33");
        assertThat(first.deviation()).isEqualByComparingTo("-18.33");
        assertThat(first.compareCharts()).isEqualTo(3);
        assertThat(first.pattern()).isEqualTo("단일");
        assertThat(first.players()).isEqualTo(3);
        assertThat(first.records()).isEqualTo(6);
        assertThat(first.recent7()).isEqualTo(1);
        assertThat(first.lowSample()).isTrue();
        // 곡 SE: 값이 모두 같게 만든 데이터라 0, 폴더 SE는 비교 채보 평균 [95, 80, 90]의 표본 SD ÷ √3
        assertThat(first.songSe()).isEqualByComparingTo("0.00");
        assertThat(first.folderSe()).isNotNull();
        assertThat(first.deviationSe()).isEqualByComparingTo(first.folderSe());
    }

    @Test
    void 곡_SE는_표본_SD를_루트_n으로_나눈_값이다() {
        // 값 [90, 94, 98] → 합 282, 제곱합 26540, 분산 16, SD 4, SE 4/√3 = 2.31
        rows(row(1, "6.0", "GUITAR", "MASTER", "단일", 3, "282", "26540", 3, 0));

        ChartListRow only = service.list(ADMIN, query()).content().get(0);

        assertThat(only.avgRate()).isEqualByComparingTo("94.00");
        assertThat(only.songSe()).isEqualByComparingTo("2.31");
        assertThat(only.deviation()).isNull();           // 비교 채보 0개
        assertThat(only.deviationSe()).isNull();
        assertThat(only.compareCharts()).isZero();
    }

    @Test
    void 미정_줄은_편차_관련_값이_모두_null이다() {
        sample();

        ChartListRow undecided = service.list(ADMIN, filter(null, null, null, "undecided", null, null, null, null)).content().get(0);

        assertThat(undecided.chart().tier()).isNull();
        assertThat(undecided.avgRate()).isEqualByComparingTo("75.00");
        assertThat(undecided.folderAvgRate()).isNull();
        assertThat(undecided.deviation()).isNull();
        assertThat(undecided.compareCharts()).isNull();
        assertThat(undecided.folderSe()).isNull();
        assertThat(undecided.deviationSe()).isNull();
        assertThat(undecided.songSe()).isNotNull();
    }

    @Test
    void 정렬_키마다_순서와_동점은_채보_id_오름차순이다() {
        sample();

        // 평균: 1=95, 3=90, 7=90, 2=80, 6=75, 4=70 (3과 7은 동점 → id 순)
        assertThat(ids(withSort("avg", null))).containsExactly(1L, 3L, 7L, 2L, 6L, 4L);
        assertThat(ids(withSort("avg", "asc"))).containsExactly(4L, 6L, 2L, 3L, 7L, 1L);
        // 인원: 7=5, 6=4, 나머지 3명(1,2,3,4 → id 순)
        assertThat(ids(withSort("players", "desc"))).containsExactly(7L, 6L, 1L, 2L, 3L, 4L);
        // 기록(저장 횟수): 6=11, 2=9, 3=7, 4=6, 1=5, 7=3
        assertThat(ids(withSort("records", "desc"))).containsExactly(6L, 2L, 3L, 4L, 1L, 7L);
        assertThat(ids(withSort("records", "asc"))).containsExactly(7L, 1L, 4L, 3L, 2L, 6L);
        // 최근 7일: 7=9, 3=4, 6=3, 1=2, 4=1, 2=0
        assertThat(ids(withSort("recent7", "desc"))).containsExactly(7L, 3L, 6L, 1L, 4L, 2L);
    }

    @Test
    void 평균_정렬에서도_평균이_없는_줄은_맨_아래다() {
        sample();

        // minPlayers 0이면 2명짜리 5(평균 없음)가 들어오는데, 오름차순에서도 맨 아래
        List<Long> asc = ids(new ChartStatsListService.Query(null, null, null, null, null, null, null, "0", null, "avg", "asc", 0, 50));

        assertThat(asc).containsExactly(4L, 6L, 2L, 3L, 7L, 1L, 5L);
    }

    @Test
    void 미정만_고르면_편차_정렬이_기록순으로_바뀌고_sortApplied로_알린다() {
        sample();

        ChartListPage page = service.list(ADMIN, filter(null, null, null, "undecided", null, null, null, null));
        assertThat(page.sortApplied()).isEqualTo("records");
        assertThat(ids(page)).containsExactly(6L);

        // 평균 정렬은 미정에서도 낼 수 있어 그대로다
        ChartStatsListService.Query avg = new ChartStatsListService.Query(null, null, null, null, "undecided", null, null, null, null, "avg", null, 0, 50);
        assertThat(service.list(ADMIN, avg).sortApplied()).isEqualTo("avg");
    }

    // ---- 필터

    @Test
    void 파트_난이도_속성_필터() {
        sample();

        assertThat(ids(filter("bass", null, null, null, null, null, null, null))).containsExactly(3L);
        assertThat(ids(filter(null, List.of("EXT"), null, null, null, null, null, null))).containsExactly(4L);
        assertThat(ids(filter(null, List.of("EXT", "ADV"), null, null, null, null, null, null))).containsExactly(4L, 2L);
        assertThat(ids(filter(null, null, List.of("복합"), null, null, null, null, null))).containsExactly(2L);
        // 속성이 없는 미정 줄은 속성 필터를 걸면 빠진다
        assertThat(ids(filter(null, null, List.of("단일", "복합"), null, null, null, null, null))).doesNotContain(6L);
    }

    @Test
    void 복합_단일은_복합과_따로_고른다() {
        rows(
                row(1, "6.0", "GUITAR", "MASTER", "복합", 3, "285", null, 5, 2),
                row(2, "6.0", "GUITAR", "MASTER", "복합(단일)", 3, "240", null, 9, 0),
                row(3, "6.0", "GUITAR", "MASTER", "단일", 3, "270", null, 7, 4));

        assertThat(ids(filter(null, null, List.of("복합(단일)"), null, null, null, null, null))).containsExactly(2L);
        assertThat(ids(filter(null, null, List.of("복합"), null, null, null, null, null))).containsExactly(1L);
        assertThat(ids(filter(null, null, List.of("복합", "복합(단일)"), null, null, null, null, null)))
                .containsExactlyInAnyOrder(1L, 2L);
    }

    @Test
    void 서열표_기준_난이도_전체_있음_미정과_구간() {
        sample();

        assertThat(ids(filter(null, null, null, "all", null, null, null, null))).hasSize(6);
        assertThat(ids(filter(null, null, null, "set", null, null, null, null))).containsExactly(4L, 1L, 3L, 2L, 7L);
        assertThat(ids(filter(null, null, null, "undecided", null, null, null, null))).containsExactly(6L);
        assertThat(ids(filter(null, null, null, null, "7.0", null, null, null))).containsExactly(7L);
        assertThat(ids(filter(null, null, null, null, null, "6.0", null, null))).containsExactly(4L, 1L, 3L, 2L);
        assertThat(ids(filter(null, null, null, null, "6.0", "6.0", null, null))).containsExactly(4L, 1L, 3L, 2L);
        // 구간을 걸면 기준 난이도가 없는 미정은 들어갈 수 없다
        assertThat(ids(filter(null, null, null, "all", "0.0", "99.9", null, null))).doesNotContain(6L);
    }

    @Test
    void minPlayers_경계는_이상이다() {
        sample();

        assertThat(ids(filter(null, null, null, null, null, null, "3", null))).doesNotContain(5L);
        assertThat(ids(filter(null, null, null, null, null, null, "2", null))).contains(5L);
        assertThat(ids(filter(null, null, null, null, null, null, "4", null))).containsExactly(6L, 7L);
        assertThat(ids(filter(null, null, null, null, null, null, "0", null))).contains(5L);
    }

    @Test
    void 필터를_바꿔도_다른_채보의_편차_숫자는_변하지_않는다() {
        sample();

        // 비교 풀은 필터 전에 만든다: 파트 필터로 채보 1만 남겨도 폴더 평균은 같은 폴더 전체로 낸다
        ChartListRow filtered = service.list(ADMIN, filter("guitar", List.of("MAS"), null, null, null, null, null, null)).content().stream()
                .filter(r -> r.chart().songDifficultyId() == 1L).findFirst().orElseThrow();

        assertThat(filtered.deviation()).isEqualByComparingTo("15.00");
    }

    @Test
    void basis에_따라_폴더_평균의_비교_채보가_바뀐다() {
        sample();

        // 같은 파트(Guitar) 비교: 채보 1의 비교 채보는 2·4(3은 Bass, 5는 표본 부족) 2개뿐이라 3개 미만 → 편차 없음, compareCharts는 실제 수 2
        ChartListRow part = service.list(ADMIN, filter(null, null, null, null, null, null, null, "part")).content().stream()
                .filter(r -> r.chart().songDifficultyId() == 1L).findFirst().orElseThrow();
        assertThat(part.deviation()).isNull();
        assertThat(part.compareCharts()).isEqualTo(2);

        // 같은 속성(단일) 비교: 채보 1의 비교 채보는 3·4(2는 복합, 5는 표본 부족) 2개 → 역시 편차 없음
        ChartListRow pattern = service.list(ADMIN, filter(null, null, null, null, null, null, null, "pattern")).content().stream()
                .filter(r -> r.chart().songDifficultyId() == 1L).findFirst().orElseThrow();
        assertThat(pattern.deviation()).isNull();
        assertThat(pattern.compareCharts()).isEqualTo(2);
        assertThat(service.list(ADMIN, filter(null, null, null, null, null, null, null, "part")).basis()).isEqualTo("part");
    }

    @Test
    void 곡_검색은_기존_곡_검색_규칙으로_곡_id를_고른다() {
        sample();
        when(songRepository.searchIds(eq("%Nat!_x%"), eq("%nat!_x%"))).thenReturn(List.of(101L, 102L));

        ChartStatsListService.Query q = new ChartStatsListService.Query(" Nat_x ", null, null, null, null, null, null, null, null, null, null, 0, 50);

        assertThat(ids(q)).containsExactly(1L, 2L);
    }

    // ---- 페이지

    @Test
    void 페이지는_기본_50이고_최대_50이며_총_개수는_필터_결과_전체다() {
        sample();

        ChartStatsListService.Query small = new ChartStatsListService.Query(null, null, null, null, null, null, null, null, null, null, null, 1, 2);
        ChartListPage page = service.list(ADMIN, small);
        assertThat(ids(page)).containsExactly(3L, 2L);
        assertThat(page.totalElements()).isEqualTo(6);
        assertThat(page.totalPages()).isEqualTo(3);
        assertThat(page.page()).isEqualTo(1);

        ChartStatsListService.Query big = new ChartStatsListService.Query(null, null, null, null, null, null, null, null, null, null, null, 0, 500);
        assertThat(service.list(ADMIN, big).size()).isEqualTo(50);
        ChartStatsListService.Query negative = new ChartStatsListService.Query(null, null, null, null, null, null, null, null, null, null, null, -3, 0);
        ChartListPage clamped = service.list(ADMIN, negative);
        assertThat(clamped.page()).isZero();
        assertThat(clamped.size()).isEqualTo(1);
    }

    @Test
    void 서열표가_없으면_모든_채보가_미정이다() {
        when(tableRepository.findFirstByNoteOptionAndStatusOrderByIdAsc(NoteOption.SUPER_RANDOM_PLUS, TableStatus.ACTIVE)).thenReturn(Optional.empty());
        when(statsMapper.findChartListAggregates(eq(SRN_PLUS), eq((Long) null), eq("레이팅 제외"), any(LocalDateTime.class)))
                .thenReturn(List.of(row(6, null, "GUITAR", "MASTER", null, 4, "300", null, 11, 3)));

        ChartListPage page = service.list(ADMIN, query());

        assertThat(ids(page)).containsExactly(6L);
        assertThat(page.sortApplied()).isEqualTo("deviation");
    }

    @Test
    void 최근_7일은_서울_달력으로_오늘_포함_7일이다() {
        sample();

        service.list(ADMIN, query());

        ArgumentCaptor<LocalDateTime> since = ArgumentCaptor.forClass(LocalDateTime.class);
        verify(statsMapper).findChartListAggregates(eq(SRN_PLUS), eq(TABLE_ID), eq("레이팅 제외"), since.capture());
        assertThat(since.getValue()).isEqualTo(LocalDateTime.of(2026, 11, 7, 15, 0));   // 2026-11-08 00:00 KST
    }

    // ---- 화이트리스트 400

    @Test
    void 허용_밖의_값은_모두_400이고_DB를_읽지_않는다() {
        Map<String, ChartStatsListService.Query> bad = new LinkedHashMap<>();
        bad.put("part", filter("drums", null, null, null, null, null, null, null));
        bad.put("difficulty", filter(null, List.of("XXX"), null, null, null, null, null, null));
        bad.put("pattern", filter(null, null, List.of("레이팅 제외"), null, null, null, null, null));
        bad.put("tier", filter(null, null, null, "none", null, null, null, null));
        bad.put("tierMin 소수 둘째", filter(null, null, null, null, "6.05", null, null, null));
        bad.put("tierMin 글자", filter(null, null, null, null, "abc", null, null, null));
        bad.put("tierMax 음수", filter(null, null, null, null, null, "-1", null, null));
        bad.put("tierMin>tierMax", filter(null, null, null, null, "7.0", "6.0", null, null));
        bad.put("minPlayers 음수", filter(null, null, null, null, null, null, "-1", null));
        bad.put("minPlayers 큼", filter(null, null, null, null, null, null, "101", null));
        bad.put("minPlayers 글자", filter(null, null, null, null, null, null, "x", null));
        bad.put("basis", filter(null, null, null, null, null, null, null, "all2"));
        bad.put("sort", withSort("name", null));
        bad.put("dir", withSort(null, "up"));
        bad.put("q 너무 김", new ChartStatsListService.Query("가".repeat(101), null, null, null, null, null, null, null, null, null, null, 0, 50));

        bad.forEach((name, q) -> assertThatThrownBy(() -> service.list(ADMIN, q))
                .as(name).isInstanceOf(ApiException.class).extracting("errorCode").isEqualTo(ErrorCode.VALIDATION_ERROR));
        verifyNoInteractions(statsMapper, songRepository);
    }

    // ---- 권한

    @Test
    void USER_차단된_ADMIN_없는_계정은_403이고_DB를_읽지_않는다() {
        user(2L, Role.USER, true);
        user(3L, Role.ADMIN, false);

        for (Long actor : new Long[]{2L, 3L, 99L, null}) {
            assertThatThrownBy(() -> service.list(actor, query())).isInstanceOf(ApiException.class)
                    .extracting("errorCode").isEqualTo(ErrorCode.FORBIDDEN);
        }
        verifyNoInteractions(statsMapper, songRepository);
    }
}
