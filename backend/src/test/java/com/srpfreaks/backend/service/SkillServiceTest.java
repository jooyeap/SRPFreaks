package com.srpfreaks.backend.service;

import com.srpfreaks.backend.dto.NotRatedReason;
import com.srpfreaks.backend.dto.RatingCandidatesResponse;
import com.srpfreaks.backend.dto.SkillEntryResponse;
import com.srpfreaks.backend.dto.SkillResponse;
import com.srpfreaks.backend.entity.AchievementStage;
import com.srpfreaks.backend.entity.AppSetting;
import com.srpfreaks.backend.entity.DifficultyTable;
import com.srpfreaks.backend.entity.NoteOption;
import com.srpfreaks.backend.entity.PatternType;
import com.srpfreaks.backend.entity.PlayerTier;
import com.srpfreaks.backend.entity.TableStatus;
import com.srpfreaks.backend.mapper.ChartRatingRow;
import com.srpfreaks.backend.mapper.PublicRatingCandidate;
import com.srpfreaks.backend.mapper.RatingCandidate;
import com.srpfreaks.backend.mapper.SkillMapper;
import com.srpfreaks.backend.repository.AppSettingRepository;
import com.srpfreaks.backend.repository.DifficultyTableRepository;
import com.srpfreaks.backend.repository.PlayerTierRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.BeanUtils;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 레이팅 목록 계산을 직접 계산한 예시값으로 검증한다. 기본 설정(15 / 25)은 테스트 편의상 작은 개수로 바꿔서 쓴다. */
@ExtendWith(MockitoExtension.class)
class SkillServiceTest {

    static final Long USER = 7L;
    static final Long TABLE_ID = 1L;

    @Mock AppSettingRepository settingRepository;
    @Mock DifficultyTableRepository tableRepository;
    @Mock PlayerTierRepository tierRepository;
    @Mock SkillMapper skillMapper;

    SkillService service;
    DifficultyTable table;

    @BeforeEach
    void setUp() {
        service = new SkillService(settingRepository, tableRepository, tierRepository, skillMapper);
        table = DifficultyTable.create("SRN+ 서열표", null, NoteOption.SUPER_RANDOM_PLUS);
        ReflectionTestUtils.setField(table, "id", TABLE_ID);
    }

    // ---- 준비용 도우미

    private void settings(int single, int other) {
        List<AppSetting> list = new ArrayList<>();
        String[][] values = {{"pivot", "6.0"}, {"high_slope", "5"}, {"high_offset", "15"}, {"low_slope", "10"},
                {"low_offset", "45"}, {"cap_rate", "80"}, {"max_rate", "95"}, {"bonus", "3.2"},
                {"score_multiplier", "20"}, {"list_single", String.valueOf(single)},
                {"list_other", String.valueOf(other)}, {"note_option", "SUPER_RANDOM_PLUS"}};
        for (String[] v : values) {
            list.add(AppSetting.create("rating." + v[0], v[1], null));
        }
        list.add(AppSetting.create("ui.show_song_images", "false", null));   // rating.*가 아닌 설정은 무시된다
        when(settingRepository.findAll()).thenReturn(list);
    }

    private void tableExists() {
        when(tableRepository.findFirstByNoteOptionAndStatusOrderByIdAsc(NoteOption.SUPER_RANDOM_PLUS, TableStatus.ACTIVE))
                .thenReturn(Optional.of(table));
    }

    private void tiers(int... minScores) {
        List<PlayerTier> list = new ArrayList<>();
        for (int i = 0; i < minScores.length; i++) {
            PlayerTier t = BeanUtils.instantiateClass(PlayerTier.class);
            ReflectionTestUtils.setField(t, "tierKey", "T" + minScores[i]);
            ReflectionTestUtils.setField(t, "displayName", "Tier" + minScores[i]);
            ReflectionTestUtils.setField(t, "minScore", minScores[i]);
            ReflectionTestUtils.setField(t, "sortOrder", i + 1);
            list.add(t);
        }
        when(tierRepository.findAllByOrderBySortOrderAsc()).thenReturn(list);
    }

    private void candidates(RatingCandidate... rows) {
        when(skillMapper.findRatingCandidates(any(), any(), any(), any())).thenReturn(List.of(rows));
    }

    private static RatingCandidate cand(long id, long songId, PatternType pattern, String tier, String rate) {
        return cand(id, songId, pattern.getLabel(), tier, rate, false);
    }

    private static RatingCandidate cand(long id, long songId, String pattern, String tier, String rate, boolean fc) {
        return cand(id, songId, pattern, tier, rate, fc, null);
    }

    private static RatingCandidate cand(long id, long songId, String pattern, String tier, String rate, boolean fc,
                                        LocalDateTime achievedAt) {
        return new RatingCandidate(id, songId, "곡" + songId, "GUITAR", "MASTER", new BigDecimal("9.50"),
                tier == null ? null : new BigDecimal(tier), pattern, new BigDecimal(rate), fc, achievedAt);
    }

    // ---- 테스트

    @Test
    void 단일과_그_외를_나눠_각각_상위_N개를_뽑고_합산한다() {
        settings(2, 3);
        tableExists();
        tiers(0, 500, 1000, 1500, 2000);
        candidates(
                // 단일: V 높은 순 = S2(16.0) > S1(15.2) > S3(7.2). 상위 2개만
                cand(1, 10, PatternType.SINGLE, "6.0", "95.00"),     // R=15,  V=12+3.2   = 15.2 -> 304.00
                cand(2, 11, PatternType.SINGLE, "7.0", "80.00"),     // R=20,  V=16.0              -> 320.00
                cand(3, 12, PatternType.SINGLE, "5.0", "100.00"),    // R=5,   V=4+3.2     = 7.2   -> 144.00 (탈락)
                // 그 외: 복합/이중/삼중이 한 그룹. 상위 3개만
                cand(4, 10, PatternType.COMPOUND, "6.5", "100.00"),  // R=17.5, V=14+3.2   = 17.2  -> 344.00
                cand(5, 13, PatternType.DOUBLE, "6.0", "95.00"),     // 15.2 -> 304.00
                cand(6, 14, PatternType.TRIPLE, "6.0", "95.00"),     // 15.2 -> 304.00 (동점: id 작은 5가 먼저)
                cand(7, 15, PatternType.COMPOUND, "5.0", "40.00"));  // R=5,   V=2.0       -> 40.00 (탈락)

        SkillResponse response = service.mySkill(USER);

        assertThat(response.single()).extracting(SkillEntryResponse::songDifficultyId).containsExactly(2L, 1L);
        assertThat(response.other()).extracting(SkillEntryResponse::songDifficultyId).containsExactly(4L, 5L, 6L);
        assertThat(response.single()).extracting(SkillEntryResponse::rank).containsExactly(1, 2);
        assertThat(response.other()).extracting(SkillEntryResponse::rank).containsExactly(1, 2, 3);
        assertThat(response.singleScore()).isEqualByComparingTo("624.00");     // 320 + 304
        assertThat(response.otherScore()).isEqualByComparingTo("952.00");      // 344 + 304 + 304
        assertThat(response.totalScore()).isEqualByComparingTo("1576.00");
        assertThat(response.singleLimit()).isEqualTo(2);
        assertThat(response.otherLimit()).isEqualTo(3);
    }

    @Test
    void 복합단일은_그_외_그룹에_들어가고_단일_15에는_들어가지_않으며_레이팅_제외는_어느_그룹에도_없다() {
        settings(2, 2);
        tableExists();
        tiers(0);
        candidates(
                cand(1, 10, PatternType.SINGLE, "6.0", "95.00"),            // 15.2 -> 304.00 (단일)
                cand(2, 11, PatternType.COMPOSITE_SINGLE, "7.0", "80.00"),  // R=20, V=16.0 -> 320.00 (그 외, 단일 아님)
                cand(3, 12, PatternType.COMPOUND, "6.0", "95.00"),          // 304.00 (그 외)
                cand(4, 13, PatternType.COMPOSITE_SINGLE, "5.0", "100.00"), // 144.00 (그 외, 2개 제한으로 탈락)
                cand(5, 14, PatternType.EXCLUDED, "9.0", "100.00"));        // 어느 그룹에도 없다

        SkillResponse response = service.mySkill(USER);

        assertThat(response.single()).extracting(SkillEntryResponse::songDifficultyId).containsExactly(1L);
        assertThat(response.other()).extracting(SkillEntryResponse::songDifficultyId).containsExactly(2L, 3L);
        assertThat(response.singleScore()).isEqualByComparingTo("304.00");
        assertThat(response.otherScore()).isEqualByComparingTo("624.00");      // 320 + 304
        assertThat(response.totalScore()).isEqualByComparingTo("928.00");
    }

    @Test
    void 합계는_반올림하기_전_점수로_더하고_표시할_때만_둘째_자리로_반올림한다() {
        settings(2, 5);
        tableExists();
        tiers(0);
        // T=5.9 (R=14), A=80.09: V = 11.2 + 3.2 x 0.09/15 = 11.2192 -> 점수 224.384 -> 표시 224.38
        // 두 채보의 표시 점수를 더하면 448.76이지만, 반올림 전 합 448.768을 반올림한 합계는 448.77이다.
        candidates(cand(1, 10, PatternType.SINGLE, "5.9", "80.09"), cand(2, 11, PatternType.SINGLE, "5.9", "80.09"));

        SkillResponse response = service.mySkill(USER);

        assertThat(response.single()).extracting(SkillEntryResponse::score).allSatisfy(
                s -> assertThat(s).isEqualByComparingTo("224.38"));
        assertThat(response.singleScore()).isEqualByComparingTo("448.77");
        assertThat(response.totalScore()).isEqualByComparingTo("448.77");
    }

    @Test
    void 티어는_반올림_전_합계의_정수부로_판정한다() {
        settings(2, 5);
        tableExists();
        tiers(0, 449);
        // 합계 448.768 -> 표시는 448.77이지만 정수부는 448이므로 449 구간에 못 미친다(소수 버림, D20)
        candidates(cand(1, 10, PatternType.SINGLE, "5.9", "80.09"), cand(2, 11, PatternType.SINGLE, "5.9", "80.09"));

        assertThat(service.mySkill(USER).tier().minScore()).isZero();
    }

    @Test
    void 같은_곡의_다른_채보도_각각_센다() {
        settings(5, 5);
        tableExists();
        tiers(0);
        // 곡 10의 채보 두 개(id 1, 2)가 모두 단일 목록에 들어간다 (곡당 1채보로 거르지 않는다)
        candidates(cand(1, 10, PatternType.SINGLE, "6.0", "95.00"), cand(2, 10, PatternType.SINGLE, "6.0", "90.00"));

        SkillResponse response = service.mySkill(USER);

        assertThat(response.single()).hasSize(2);
        assertThat(response.single()).extracting(SkillEntryResponse::songId).containsExactly(10L, 10L);
    }

    @Test
    void 목록이_모자라면_있는_만큼만_합산한다() {
        settings(15, 25);
        tableExists();
        tiers(0, 500);
        candidates(cand(1, 10, PatternType.SINGLE, "6.0", "95.00"));

        SkillResponse response = service.mySkill(USER);

        assertThat(response.single()).hasSize(1);
        assertThat(response.other()).isEmpty();
        assertThat(response.totalScore()).isEqualByComparingTo("304.00");
    }

    @Test
    void 항목은_R_V_점수와_달성_단계를_담는다() {
        settings(1, 1);
        tableExists();
        tiers(0);
        candidates(cand(1, 10, "단일", "7.0", "96.00", true));   // R=20, V=16+3.2 = 19.2 -> 384.00, FC

        SkillEntryResponse e = service.mySkill(USER).single().get(0);

        assertThat(e.ratingConstant()).isEqualByComparingTo("20");
        assertThat(e.value()).isEqualByComparingTo("19.2");
        assertThat(e.score()).isEqualByComparingTo("384.00");
        assertThat(e.tier()).isEqualByComparingTo("7.0");
        assertThat(e.stage()).isEqualTo(AchievementStage.FC);
        assertThat(e.pattern()).isEqualTo("단일");
        assertThat(e.achievementRate()).isEqualByComparingTo("96.00");
    }

    @Test
    void 속성이_없거나_레이팅_제외이거나_기준_난이도가_없는_행은_방어적으로_제외한다() {
        settings(5, 5);
        tableExists();
        tiers(0);
        candidates(
                cand(1, 10, "레이팅 제외", "6.0", "95.00", false),
                cand(2, 11, (String) null, "6.0", "95.00", false),
                cand(3, 12, "단일", null, "95.00", false),
                cand(4, 13, "알수없음", "6.0", "95.00", false),
                cand(5, 14, "단일", "6.0", "95.00", false));

        SkillResponse response = service.mySkill(USER);

        assertThat(response.single()).extracting(SkillEntryResponse::songDifficultyId).containsExactly(5L);
        assertThat(response.other()).isEmpty();
    }

    @Test
    void 레이팅_서열표가_없으면_빈_목록이고_후보_조회도_하지_않는다() {
        settings(15, 25);
        tiers(0, 500);
        when(tableRepository.findFirstByNoteOptionAndStatusOrderByIdAsc(any(), any())).thenReturn(Optional.empty());

        SkillResponse response = service.mySkill(USER);

        assertThat(response.single()).isEmpty();
        assertThat(response.other()).isEmpty();
        assertThat(response.totalScore()).isEqualByComparingTo("0");
        assertThat(response.tier().minScore()).isZero();
        verify(skillMapper, never()).findRatingCandidates(any(), any(), any(), any());
    }

    @Test
    void 쿼리에는_토큰의_사용자와_설정의_노트_옵션_표_id를_넘긴다() {
        settings(15, 25);
        tableExists();
        tiers(0);
        candidates();

        service.mySkill(USER);

        verify(skillMapper).findRatingCandidates(USER, "SUPER_RANDOM_PLUS", TABLE_ID, "레이팅 제외");
    }

    @Test
    void 플레이어_티어는_합계의_정수부가_구간_시작_이상인_가장_높은_구간이다() {
        settings(5, 5);
        tableExists();
        tiers(0, 304, 305);

        // 점수 304.00 -> 정수부 304 -> 시작 304 이상이므로 Tier304, 다음은 Tier305
        candidates(cand(1, 10, PatternType.SINGLE, "6.0", "95.00"));
        SkillResponse exact = service.mySkill(USER);
        assertThat(exact.tier().minScore()).isEqualTo(304);
        assertThat(exact.tier().nextMinScore()).isEqualTo(305);

        // 달성률 94.99 -> V = 12 + 3.2 x 14.99/15 = 15.19786... -> x20 = 303.957 -> 303.96 -> 정수부 303 -> 시작 0 구간
        candidates(cand(1, 10, PatternType.SINGLE, "6.0", "94.99"));
        SkillResponse below = service.mySkill(USER);
        assertThat(below.totalScore()).isEqualByComparingTo("303.96");
        assertThat(below.tier().minScore()).isZero();
        assertThat(below.tier().nextMinScore()).isEqualTo(304);
    }

    @Test
    void 가장_높은_구간이면_다음_티어는_null이다() {
        settings(5, 5);
        tableExists();
        tiers(0, 100);
        candidates(cand(1, 10, PatternType.SINGLE, "6.0", "95.00"));   // 304.00 > 100

        SkillResponse.PlayerTierResponse tier = service.mySkill(USER).tier();

        assertThat(tier.minScore()).isEqualTo(100);
        assertThat(tier.nextDisplayName()).isNull();
        assertThat(tier.nextMinScore()).isNull();
    }

    @Test
    void 구간표가_비어_있으면_티어는_null이다() {
        settings(5, 5);
        tableExists();
        tiers();
        candidates();

        assertThat(service.mySkill(USER).tier()).isNull();
    }

    @Test
    void 레이팅_설정이_빠져_있으면_예외로_알린다() {
        when(settingRepository.findAll()).thenReturn(List.of(AppSetting.create("rating.pivot", "6.0", null)));

        assertThatThrownBy(() -> service.mySkill(USER)).isInstanceOf(IllegalStateException.class);
    }

    // ---- 마지막 달성 시각 (유저 목록 동점 처리, D26)

    @Test
    void 마지막_달성_시각은_레이팅_목록에_들어간_채보들의_달성_시각_중_가장_늦은_것이다() {
        settings(1, 1);
        tableExists();
        tiers(0);
        candidates(
                cand(1, 10, PatternType.SINGLE.getLabel(), "7.0", "80.00", false, LocalDateTime.of(2026, 10, 1, 0, 0)),   // 단일 1위 (목록 안)
                cand(2, 11, PatternType.COMPOUND.getLabel(), "7.0", "80.00", false, LocalDateTime.of(2026, 10, 3, 0, 0)), // 그 외 1위 (목록 안)
                // 탈락한 채보(점수가 낮아 목록에 못 들어감)의 시각은 아무리 늦어도 쓰지 않는다
                cand(3, 12, PatternType.SINGLE.getLabel(), "5.0", "50.00", false, LocalDateTime.of(2026, 12, 25, 0, 0)));

        SkillService.RatedSkill rated = service.rated(USER);

        assertThat(rated.lastAchievedAt()).isEqualTo(LocalDateTime.of(2026, 10, 3, 0, 0));
        assertThat(rated.skill().single()).hasSize(1);
        assertThat(rated.skill().other()).hasSize(1);
    }

    @Test
    void 달성_시각이_없거나_목록이_비면_마지막_달성_시각은_null이다() {
        settings(1, 1);
        tableExists();
        tiers(0);
        candidates();

        assertThat(service.rated(USER).lastAchievedAt()).isNull();

        candidates(cand(1, 10, PatternType.SINGLE, "7.0", "80.00"));   // 시각 값이 비어 있는 후보
        assertThat(service.rated(USER).lastAchievedAt()).isNull();
    }

    @Test
    void mySkill은_rated의_레이팅_부분과_같다() {
        settings(1, 1);
        tableExists();
        tiers(0);
        candidates(cand(1, 10, PatternType.SINGLE, "7.0", "80.00"));

        assertThat(service.mySkill(USER).totalScore()).isEqualByComparingTo(service.rated(USER).skill().totalScore());
    }

    @Test
    void ratedAll은_설정_서열표_티어표를_한_번만_읽고_유저별_결과를_따로_계산한다() {
        settings(1, 1);
        tableExists();
        tiers(0, 100);
        // 유저마다 후보가 다르다: 7번은 7.0 / 80.00 한 채보, 8번은 후보 없음
        when(skillMapper.findRatingCandidates(eq(7L), any(), any(), any()))
                .thenReturn(List.of(cand(1, 10, PatternType.SINGLE, "7.0", "80.00")));
        when(skillMapper.findRatingCandidates(eq(8L), any(), any(), any())).thenReturn(List.of());

        java.util.Map<Long, SkillService.RatedSkill> result = service.ratedAll(List.of(7L, 8L));

        assertThat(result.keySet()).containsExactly(7L, 8L);   // 요청한 순서를 지킨다
        assertThat(result.get(7L).skill().totalScore()).isGreaterThan(BigDecimal.ZERO);
        assertThat(result.get(8L).skill().totalScore()).isEqualByComparingTo("0.00");
        // 한 유저씩 rated()를 불렀을 때와 숫자가 같다 (같은 계산 코드를 쓴다)
        assertThat(result.get(7L).skill().totalScore()).isEqualByComparingTo(service.rated(7L).skill().totalScore());
    }

    @Test
    void ratedAll은_유저가_여러_명이어도_공통_조회를_반복하지_않는다() {
        settings(1, 1);
        tableExists();
        tiers(0);
        candidates();   // 모든 유저의 후보가 비어 있다

        service.ratedAll(List.of(1L, 2L, 3L));

        verify(settingRepository, org.mockito.Mockito.times(1)).findAll();
        verify(tableRepository, org.mockito.Mockito.times(1))
                .findFirstByNoteOptionAndStatusOrderByIdAsc(NoteOption.SUPER_RANDOM_PLUS, TableStatus.ACTIVE);
        verify(tierRepository, org.mockito.Mockito.times(1)).findAllByOrderBySortOrderAsc();
        verify(skillMapper, org.mockito.Mockito.times(3)).findRatingCandidates(any(), any(), any(), any());
    }

    @Test
    void ratedAll은_유저가_없으면_아무것도_조회하지_않는다() {
        assertThat(service.ratedAll(List.of())).isEmpty();

        org.mockito.Mockito.verifyNoInteractions(settingRepository, tableRepository, tierRepository, skillMapper);
    }

    // ---- chartRating (저장 결과 카드용 한 채보 상태)

    private ChartRating chartRating(ChartRatingRow row) {
        settings(15, 25);
        tableExists();
        when(skillMapper.findChartRating(USER, "SUPER_RANDOM_PLUS", TABLE_ID, 5L)).thenReturn(row);
        return service.chartRating(USER, 5L);
    }

    @Test
    void chartRating_기준_난이도_6_0과_달성률_95는_점수_304_00이고_80은_240_00이다() {
        ChartRating at95 = chartRating(new ChartRatingRow(5L, 1L, new BigDecimal("6.0"), "단일", true, new BigDecimal("95.00")));
        assertThat(at95.notRatedReason()).isNull();
        assertThat(at95.group()).isEqualTo(PatternType.RatingGroup.SINGLE);
        assertThat(at95.score()).isEqualByComparingTo("304.00");
    }

    @Test
    void chartRating_달성률_80은_240_00이고_복합단일은_그_외_그룹이다() {
        ChartRating at80 = chartRating(new ChartRatingRow(5L, 1L, new BigDecimal("6.0"), "복합(단일)", true, new BigDecimal("80.00")));
        assertThat(at80.score()).isEqualByComparingTo("240.00");
        assertThat(at80.group()).isEqualTo(PatternType.RatingGroup.OTHER);
    }

    @Test
    void chartRating_기준_난이도_없으면_TIER_UNDECIDED_속성_제외나_서열표_없음이면_EXCLUDED이다() {
        assertThat(chartRating(new ChartRatingRow(5L, 1L, null, "단일", true, new BigDecimal("95.00"))).notRatedReason())
                .isEqualTo(NotRatedReason.TIER_UNDECIDED);
        assertThat(chartRating(new ChartRatingRow(5L, 1L, new BigDecimal("6.0"), "레이팅 제외", true, null)).notRatedReason())
                .isEqualTo(NotRatedReason.EXCLUDED);
        assertThat(chartRating(new ChartRatingRow(5L, 1L, new BigDecimal("6.0"), null, true, null)).notRatedReason())
                .isEqualTo(NotRatedReason.EXCLUDED);
        assertThat(chartRating(new ChartRatingRow(5L, 1L, new BigDecimal("6.0"), "단일", false, null)).notRatedReason())
                .isEqualTo(NotRatedReason.EXCLUDED);
        assertThat(chartRating(new ChartRatingRow(5L, null, null, null, null, new BigDecimal("90.00"))).notRatedReason())
                .isEqualTo(NotRatedReason.EXCLUDED);
    }

    // ---- 공개 유저 여러 명을 후보 쿼리 한 번으로 (서열표 분석 D77)

    private static PublicRatingCandidate pub(long userId, long id, long songId, PatternType pattern, String tier, String rate) {
        RatingCandidate c = cand(id, songId, pattern, tier, rate);
        return new PublicRatingCandidate(userId, c.songDifficultyId(), c.songId(), c.title(), c.part(), c.difficulty(), c.level(), c.tier(),
                c.pattern(), c.bestRate(), c.fullCombo(), c.achievedAt());
    }

    @Test
    void ratedBatch는_유저가_여러_명이어도_후보_쿼리를_한_번만_돌고_ratedAll과_같은_점수를_낸다() {
        settings(2, 3);
        tableExists();
        tiers(0, 500, 1000);
        when(skillMapper.findRatingCandidatesForPublicUsers(any(), any(), any(), any())).thenReturn(List.of(
                pub(7, 1, 10, PatternType.SINGLE, "6.0", "95.00"),     // 304.00
                pub(7, 2, 11, PatternType.SINGLE, "7.0", "80.00"),     // 320.00
                pub(8, 3, 10, PatternType.SINGLE, "6.0", "95.00"),     // 304.00
                pub(8, 4, 12, PatternType.COMPOUND, "6.5", "100.00"))); // 344.00

        java.util.Map<Long, SkillService.RatedSkill> result = service.ratedBatch(List.of(7L, 8L, 9L));

        // 유저 7: 단일 320 + 304 = 624, 유저 8: 단일 304 + 그 외 344 = 648, 후보가 없는 유저 9: 0점
        assertThat(result.get(7L).skill().totalScore()).isEqualByComparingTo("624.00");
        assertThat(result.get(8L).skill().totalScore()).isEqualByComparingTo("648.00");
        assertThat(result.get(9L).skill().totalScore()).isEqualByComparingTo("0");
        assertThat(result.get(7L).skill().tier().key()).isEqualTo("T500");
        // 한 번에 가져온다: 유저마다 부르는 후보 쿼리는 쓰지 않고, 설정·서열표·티어표도 한 번씩만 읽는다
        verify(skillMapper, org.mockito.Mockito.times(1)).findRatingCandidatesForPublicUsers(any(), any(), any(), any());
        verify(skillMapper, never()).findRatingCandidates(any(), any(), any(), any());
        verify(settingRepository, org.mockito.Mockito.times(1)).findAll();
        verify(tableRepository, org.mockito.Mockito.times(1)).findFirstByNoteOptionAndStatusOrderByIdAsc(any(), any());
        verify(tierRepository, org.mockito.Mockito.times(1)).findAllByOrderBySortOrderAsc();
    }

    @Test
    void ratedBatch의_점수는_같은_후보를_ratedAll로_계산한_점수와_같다() {
        settings(2, 3);
        tableExists();
        tiers(0, 500, 1000);
        RatingCandidate a = cand(1, 10, PatternType.SINGLE, "6.0", "95.00");
        RatingCandidate b = cand(2, 11, PatternType.TRIPLE, "7.0", "88.50");
        candidates(a, b);
        BigDecimal viaRatedAll = service.ratedAll(List.of(7L)).get(7L).skill().totalScore();

        when(skillMapper.findRatingCandidatesForPublicUsers(any(), any(), any(), any())).thenReturn(List.of(
                pub(7, 1, 10, PatternType.SINGLE, "6.0", "95.00"), pub(7, 2, 11, PatternType.TRIPLE, "7.0", "88.50")));
        BigDecimal viaBatch = service.ratedBatch(List.of(7L)).get(7L).skill().totalScore();

        assertThat(viaBatch).isEqualByComparingTo(viaRatedAll);
    }

    @Test
    void ratedBatch는_유저가_없으면_아무것도_조회하지_않고_서열표가_없으면_후보_쿼리를_부르지_않는다() {
        assertThat(service.ratedBatch(List.of())).isEmpty();
        verify(skillMapper, never()).findRatingCandidatesForPublicUsers(any(), any(), any(), any());

        settings(2, 3);
        when(tableRepository.findFirstByNoteOptionAndStatusOrderByIdAsc(any(), any())).thenReturn(Optional.empty());
        tiers(0, 500);
        assertThat(service.ratedBatch(List.of(7L)).get(7L).skill().totalScore()).isEqualByComparingTo("0");
        verify(skillMapper, never()).findRatingCandidatesForPublicUsers(any(), any(), any(), any());
    }

    // ---- 레이팅 목록 40채보의 속성별 점수 합(라이벌 속성별 점수 차용, 2026-11-10)

    private static SkillService.ScoredChart sc(long id, PatternType pattern, String score) {
        return new SkillService.ScoredChart(cand(id, 100 + id, pattern, "5.6", "90.00"), pattern, new BigDecimal(score));
    }

    @Test
    void 레이팅_목록_속성별_점수_합은_그룹별_상위_N개만_속성마다_더한다() {
        settings(2, 2);   // 단일 2 + 그 외 2
        List<SkillService.ScoredChart> list = List.of(
                sc(1, PatternType.SINGLE, "300.00"), sc(2, PatternType.SINGLE, "250.00"), sc(3, PatternType.SINGLE, "200.00"),   // 단일: 300+250
                sc(4, PatternType.COMPOUND, "240.00"), sc(5, PatternType.TRIPLE, "230.00"), sc(6, PatternType.COMPOUND, "220.00"),   // 그 외: 240+230
                sc(7, PatternType.COMPOSITE_SINGLE, "225.00"));   // 복합(단일)은 그 외 그룹이라 상위 2에 못 들었다

        java.util.Map<PatternType, BigDecimal> sums = service.ratingListScoreByPattern(java.util.Map.of(USER, list)).get(USER);

        assertThat(sums.get(PatternType.SINGLE)).isEqualByComparingTo("550.00");
        assertThat(sums.get(PatternType.COMPOUND)).isEqualByComparingTo("240.00");
        assertThat(sums.get(PatternType.TRIPLE)).isEqualByComparingTo("230.00");
        assertThat(sums).doesNotContainKeys(PatternType.COMPOSITE_SINGLE, PatternType.DOUBLE);
        // 속성별 합을 모두 더하면 레이팅 목록 합계(총점)와 같다
        assertThat(sums.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo("1020.00");
    }

    @Test
    void 레이팅_목록_속성별_점수_합에서_점수가_같으면_채보_id가_작은_쪽이_먼저_들어간다() {
        settings(1, 1);
        List<SkillService.ScoredChart> list = List.of(
                sc(9, PatternType.DOUBLE, "230.00"), sc(3, PatternType.TRIPLE, "230.00"));   // 그 외 1자리: 동점이라 id 3(삼중)

        java.util.Map<PatternType, BigDecimal> sums = service.ratingListScoreByPattern(java.util.Map.of(USER, list)).get(USER);

        assertThat(sums.get(PatternType.TRIPLE)).isEqualByComparingTo("230.00");
        assertThat(sums).doesNotContainKey(PatternType.DOUBLE);
    }

    // ---- 후보곡 (레이팅 목록 다음 순위 10곡씩)

    /**
     * 기준 난이도 6.0(R=15), 달성률 80 이하면 V = 15 x A/100, 점수 = V x 20 = 3 x A. 그래서 달성률 하나가 점수 3배라 손으로 계산하기 쉽다.
     * count개의 채보를 달성률 80, 79, 78, ... 순으로 만든다(id는 idStart부터 1씩 늘고 곡도 하나씩 다르다).
     */
    private List<RatingCandidate> descending(long idStart, PatternType pattern, int count) {
        List<RatingCandidate> rows = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            rows.add(cand(idStart + i, 100 + idStart + i, pattern, "6.0", String.valueOf(80 - i) + ".00"));
        }
        return rows;
    }

    @Test
    void 단일_30곡이면_16위부터_25위까지만_돌려주고_진입선은_15위_점수다() {
        settings(15, 25);
        tableExists();
        when(skillMapper.findRatingCandidates(any(), any(), any(), any())).thenReturn(descending(1, PatternType.SINGLE, 30));

        RatingCandidatesResponse response = service.ratingCandidates(USER);

        // i번째(1부터) 채보 달성률 = 81 - i, 점수 = 3 x (81 - i). 15위 = 달성률 66 -> 198.00, 16위 = 65 -> 195.00, 25위 = 56 -> 168.00
        assertThat(response.single().entryLine()).isEqualByComparingTo("198.00");
        assertThat(response.single().items()).hasSize(10);
        assertThat(response.single().items()).extracting(c -> c.entry().rank())
                .containsExactly(16, 17, 18, 19, 20, 21, 22, 23, 24, 25);
        assertThat(response.single().items()).extracting(c -> c.entry().songDifficultyId())
                .containsExactly(16L, 17L, 18L, 19L, 20L, 21L, 22L, 23L, 24L, 25L);
        assertThat(response.single().items().get(0).entry().score()).isEqualByComparingTo("195.00");
        assertThat(response.single().items().get(0).gapToEntry()).isEqualByComparingTo("3.00");   // 198 - 195
        assertThat(response.single().items().get(9).entry().score()).isEqualByComparingTo("168.00");
        assertThat(response.single().items().get(9).gapToEntry()).isEqualByComparingTo("30.00");  // 198 - 168
        // 그 외 그룹은 대상이 없으니 진입선 없음 + 빈 목록
        assertThat(response.other().entryLine()).isNull();
        assertThat(response.other().items()).isEmpty();
    }

    @Test
    void 그_외_그룹은_복합_이중_삼중_복합단일을_합쳐_26위부터_35위까지이고_단일과_섞이지_않는다() {
        settings(15, 25);
        tableExists();
        List<RatingCandidate> rows = new ArrayList<>();
        // 그 외 40곡: 복합 / 이중 / 삼중 / 복합(단일)을 번갈아 넣는다. 달성률 80, 79, ... 41 -> 점수 240, 237, ...
        PatternType[] kinds = {PatternType.COMPOUND, PatternType.DOUBLE, PatternType.TRIPLE, PatternType.COMPOSITE_SINGLE};
        for (int i = 0; i < 40; i++) {
            rows.add(cand(100 + i, 200 + i, kinds[i % 4], "6.0", (80 - i) + ".00"));
        }
        // 단일 16곡(15곡 + 1곡). 단일 점수가 그 외보다 높아도 그룹이 달라 순위에 영향이 없다.
        for (int i = 0; i < 16; i++) {
            rows.add(cand(300 + i, 400 + i, PatternType.SINGLE, "7.0", "95.00"));   // T=7.0: R=5x7-15=20, V=20x0.8+3.2=19.2 -> 384.00
        }
        when(skillMapper.findRatingCandidates(any(), any(), any(), any())).thenReturn(rows);

        RatingCandidatesResponse response = service.ratingCandidates(USER);

        // 그 외: 25위 = 달성률 56 -> 168.00(진입선), 26위 = 55 -> 165.00, 35위 = 46 -> 138.00
        assertThat(response.other().entryLine()).isEqualByComparingTo("168.00");
        assertThat(response.other().items()).extracting(c -> c.entry().rank())
                .containsExactly(26, 27, 28, 29, 30, 31, 32, 33, 34, 35);
        assertThat(response.other().items().get(0).entry().songDifficultyId()).isEqualTo(125L);
        assertThat(response.other().items().get(0).gapToEntry()).isEqualByComparingTo("3.00");
        assertThat(response.other().items().get(9).entry().score()).isEqualByComparingTo("138.00");
        assertThat(response.other().items().get(9).gapToEntry()).isEqualByComparingTo("30.00");
        // 단일: 16곡이 모두 같은 384.00 -> 16위 한 곡만 후보곡이고 같은 점수라 gap 0.00
        assertThat(response.single().entryLine()).isEqualByComparingTo("384.00");
        assertThat(response.single().items()).hasSize(1);
        assertThat(response.single().items().get(0).entry().rank()).isEqualTo(16);
        assertThat(response.single().items().get(0).entry().songDifficultyId()).isEqualTo(315L);   // 동점이라 id 큰 쪽이 뒤
        assertThat(response.single().items().get(0).gapToEntry()).isEqualByComparingTo("0.00");
    }

    @Test
    void 경계_달성률_0_80_95_100과_기준_난이도_6점0_전후의_진입선까지_점수() {
        settings(1, 1);
        tableExists();
        candidates(
                cand(1, 10, PatternType.SINGLE, "7.0", "100.00"),   // R=20, V=16+3.2=19.2 -> 384.00 (1위 = 진입선)
                cand(2, 11, PatternType.SINGLE, "6.0", "100.00"),   // R=15, V=12+3.2=15.2 -> 304.00 (95 이상은 같다) gap 80.00
                cand(3, 12, PatternType.SINGLE, "6.0", "95.00"),    // 304.00 (동점, id가 큰 쪽이 뒤) gap 80.00
                cand(4, 13, PatternType.SINGLE, "6.0", "80.00"),    // V=12.0 -> 240.00 gap 144.00
                cand(5, 14, PatternType.SINGLE, "5.9", "80.00"),    // T<=6.0: R=10x5.9-45=14, V=11.2 -> 224.00 gap 160.00
                cand(6, 15, PatternType.SINGLE, "6.1", "0.00"),     // T>6.0: R=5x6.1-15=15.5, A=0 -> 0.00 gap 384.00
                cand(7, 16, PatternType.COMPOUND, "6.0", "95.00"),  // 그 외 1위 = 진입선 304.00
                cand(8, 17, PatternType.COMPOUND, "6.0", "80.00"));  // 240.00 gap 64.00

        RatingCandidatesResponse response = service.ratingCandidates(USER);

        assertThat(response.single().entryLine()).isEqualByComparingTo("384.00");
        assertThat(response.single().items()).extracting(c -> c.entry().songDifficultyId()).containsExactly(2L, 3L, 4L, 5L, 6L);
        assertThat(response.single().items()).extracting(c -> c.entry().rank()).containsExactly(2, 3, 4, 5, 6);
        assertThat(response.single().items()).extracting(c -> c.gapToEntry().toPlainString())   // 표시값은 항상 소수 둘째 자리
                .containsExactly("80.00", "80.00", "144.00", "160.00", "384.00");
        assertThat(response.single().items().get(4).entry().score()).isEqualByComparingTo("0.00");
        assertThat(response.other().entryLine()).isEqualByComparingTo("304.00");
        assertThat(response.other().items()).hasSize(1);
        assertThat(response.other().items().get(0).gapToEntry()).isEqualByComparingTo("64.00");
    }

    @Test
    void 경계에서_점수가_같으면_채보_id가_작은_쪽이_목록에_들어가고_큰_쪽이_후보곡이다() {
        settings(2, 2);
        tableExists();
        candidates(
                cand(1, 10, PatternType.SINGLE, "6.0", "90.00"),    // 더 높음 (V=12+3.2x10/15=14.1333)
                cand(2, 11, PatternType.SINGLE, "6.0", "80.00"),    // 동점 3개: id 2가 2위(진입선), 3·4가 후보곡
                cand(3, 12, PatternType.SINGLE, "6.0", "80.00"),
                cand(4, 13, PatternType.SINGLE, "6.0", "80.00"),
                cand(5, 14, PatternType.SINGLE, "6.0", "70.00"));   // V=10.5 -> 210.00

        RatingCandidatesResponse response = service.ratingCandidates(USER);
        SkillResponse list = service.mySkill(USER);

        assertThat(list.single()).extracting(SkillEntryResponse::songDifficultyId).containsExactly(1L, 2L);
        assertThat(response.single().entryLine()).isEqualByComparingTo("240.00");
        assertThat(response.single().items()).extracting(c -> c.entry().songDifficultyId()).containsExactly(3L, 4L, 5L);
        assertThat(response.single().items()).extracting(c -> c.entry().rank()).containsExactly(3, 4, 5);
        assertThat(response.single().items().get(0).gapToEntry()).isEqualByComparingTo("0.00");
        assertThat(response.single().items().get(1).gapToEntry()).isEqualByComparingTo("0.00");
        assertThat(response.single().items().get(2).gapToEntry()).isEqualByComparingTo("30.00");
        // 레이팅 목록과 후보곡은 겹치지 않는다
        assertThat(response.single().items()).extracting(c -> c.entry().songDifficultyId())
                .doesNotContainAnyElementsOf(list.single().stream().map(SkillEntryResponse::songDifficultyId).toList());
    }

    @Test
    void 그룹이_목록_크기에_못_미치면_진입선도_후보곡도_없고_딱_맞아도_후보곡은_비어_있다() {
        settings(15, 25);
        tableExists();
        List<RatingCandidate> rows = new ArrayList<>(descending(1, PatternType.SINGLE, 14));   // 단일 14곡 (<15)
        rows.addAll(descending(100, PatternType.TRIPLE, 25));                                  // 그 외 25곡 (= 25)
        when(skillMapper.findRatingCandidates(any(), any(), any(), any())).thenReturn(rows);

        RatingCandidatesResponse response = service.ratingCandidates(USER);

        assertThat(response.single().entryLine()).isNull();
        assertThat(response.single().items()).isEmpty();
        // 25곡이 정확히 찼으면 진입선(25위 점수)은 있지만 아직 밀려난 곡이 없다. 25위 = 달성률 56 -> 168.00
        assertThat(response.other().entryLine()).isEqualByComparingTo("168.00");
        assertThat(response.other().items()).isEmpty();
    }

    @Test
    void 후보곡이_10곡_미만이면_있는_만큼만_돌려준다() {
        settings(2, 2);
        tableExists();
        when(skillMapper.findRatingCandidates(any(), any(), any(), any())).thenReturn(descending(1, PatternType.SINGLE, 5));

        RatingCandidatesResponse response = service.ratingCandidates(USER);

        assertThat(response.single().items()).extracting(c -> c.entry().rank()).containsExactly(3, 4, 5);
    }

    @Test
    void 기준_난이도나_속성이_없는_채보와_레이팅_제외는_후보곡에도_들어가지_않는다() {
        settings(1, 1);
        tableExists();
        candidates(
                cand(1, 10, PatternType.SINGLE, "6.0", "95.00"),             // 304.00 (1위 = 진입선)
                cand(2, 11, "레이팅 제외", "7.0", "100.00", false),
                cand(3, 12, (String) null, "7.0", "100.00", false),
                cand(4, 13, "단일", null, "100.00", false),
                cand(5, 14, PatternType.SINGLE, "6.0", "80.00"));            // 240.00 -> 유일한 후보곡

        RatingCandidatesResponse response = service.ratingCandidates(USER);

        assertThat(response.single().items()).extracting(c -> c.entry().songDifficultyId()).containsExactly(5L);
        assertThat(response.other().entryLine()).isNull();
    }

    @Test
    void 레이팅_서열표가_없으면_빈_응답이고_후보_조회도_하지_않는다() {
        settings(15, 25);
        when(tableRepository.findFirstByNoteOptionAndStatusOrderByIdAsc(any(), any())).thenReturn(Optional.empty());

        RatingCandidatesResponse response = service.ratingCandidates(USER);

        assertThat(response.single().entryLine()).isNull();
        assertThat(response.single().items()).isEmpty();
        assertThat(response.other().items()).isEmpty();
        verify(skillMapper, never()).findRatingCandidates(any(), any(), any(), any());
    }

    @Test
    void 후보곡_쿼리에는_토큰의_사용자와_SRN_옵션과_표_id를_넘긴다() {
        settings(15, 25);
        tableExists();
        candidates();

        service.ratingCandidates(USER);

        verify(skillMapper).findRatingCandidates(USER, "SUPER_RANDOM_PLUS", TABLE_ID, "레이팅 제외");
    }
}
