package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.dto.NextSeasonCandidatesResponse;
import com.srpfreaks.backend.dto.NextSeasonChartsResponse.ChartScore;
import com.srpfreaks.backend.dto.NextSeasonPreviewResponse;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse.GroupResult;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse.Item;
import com.srpfreaks.backend.dto.NextSeasonTesterResponse;
import com.srpfreaks.backend.dto.NotRatedReason;
import com.srpfreaks.backend.dto.PageResponse;
import com.srpfreaks.backend.dto.SkillResponse;
import com.srpfreaks.backend.entity.AppSetting;
import com.srpfreaks.backend.entity.DifficultyTable;
import com.srpfreaks.backend.entity.NoteOption;
import com.srpfreaks.backend.entity.PatternType;
import com.srpfreaks.backend.entity.PlayerTier;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.entity.TableStatus;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.entity.SongDifficulty;
import com.srpfreaks.backend.mapper.ChartRatingRow;
import com.srpfreaks.backend.mapper.NextSeasonCandidateRow;
import com.srpfreaks.backend.mapper.NextSeasonChangeMapper;
import com.srpfreaks.backend.mapper.NextSeasonValueRow;
import com.srpfreaks.backend.mapper.RatingCandidate;
import com.srpfreaks.backend.mapper.SkillMapper;
import com.srpfreaks.backend.repository.AppSettingRepository;
import com.srpfreaks.backend.repository.DifficultyTableRepository;
import com.srpfreaks.backend.repository.PlayerTierRepository;
import com.srpfreaks.backend.repository.SongDifficultyRepository;
import com.srpfreaks.backend.repository.UserRepository;
import com.srpfreaks.backend.service.NextSeasonRatingRules.Group;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.BeanUtils;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 다음 시즌 미리보기의 목록 선정·합계·차이(D131).
 * 지금 점수는 실제 SkillService로 계산한다. 그래야 "지금 값은 그대로"와 "후보를 한 번만 읽음"을 함께 볼 수 있다.
 */
class NextSeasonRatingServiceTest {

    private static final Long ACTOR = 7L;

    private final AppSettingRepository settings = Mockito.mock(AppSettingRepository.class);
    private final DifficultyTableRepository tables = Mockito.mock(DifficultyTableRepository.class);
    private final PlayerTierRepository tiers = Mockito.mock(PlayerTierRepository.class);
    private final SkillMapper mapper = Mockito.mock(SkillMapper.class);
    private final UserRepository users = Mockito.mock(UserRepository.class);
    private final SongDifficultyRepository charts = Mockito.mock(SongDifficultyRepository.class);
    /** 기본은 바뀌는 채보가 없는 상태(빈 목록)다. */
    private final NextSeasonChangeMapper changes = Mockito.mock(NextSeasonChangeMapper.class);

    private SkillService skillService;
    private NextSeasonRatingService service;
    private long nextId = 1;

    @BeforeEach
    void setUp() {
        skillService = new SkillService(settings, tables, tiers, mapper);
        service = new NextSeasonRatingService(skillService, new TesterAccessPolicy(users), charts, changes);
        String[][] values = {{"pivot", "6.0"}, {"high_slope", "5"}, {"high_offset", "15"}, {"low_slope", "10"},
                {"low_offset", "45"}, {"cap_rate", "80"}, {"max_rate", "95"}, {"bonus", "3.2"},
                {"score_multiplier", "20"}, {"list_single", "15"}, {"list_other", "25"},
                {"note_option", "SUPER_RANDOM_PLUS"}};
        List<AppSetting> rows = new ArrayList<>();
        for (String[] v : values) {
            rows.add(AppSetting.create("rating." + v[0], v[1], null));
        }
        when(settings.findAll()).thenReturn(rows);
        DifficultyTable table = DifficultyTable.create("SRN+ 서열표", null, NoteOption.SUPER_RANDOM_PLUS);
        ReflectionTestUtils.setField(table, "id", 1L);
        when(tables.findFirstByNoteOptionAndStatusOrderByIdAsc(NoteOption.SUPER_RANDOM_PLUS, TableStatus.ACTIVE))
                .thenReturn(Optional.of(table));
        List<PlayerTier> tierRows = List.of(tier(0, 1), tier(245, 2), tier(300, 3), tier(500, 4));
        when(tiers.findAllByOrderBySortOrderAsc()).thenReturn(tierRows);
        actor(Role.ADMIN);
    }

    private static PlayerTier tier(int minScore, int order) {
        PlayerTier t = BeanUtils.instantiateClass(PlayerTier.class);
        ReflectionTestUtils.setField(t, "tierKey", "T" + minScore);
        ReflectionTestUtils.setField(t, "displayName", "Tier" + minScore);
        ReflectionTestUtils.setField(t, "minScore", minScore);
        ReflectionTestUtils.setField(t, "sortOrder", order);
        return t;
    }

    private User actor(Role role) {
        User user = User.create("sub-7", "u7@example.com", null, role);
        when(users.findById(ACTOR)).thenReturn(Optional.of(user));
        return user;
    }

    private void candidates(List<RatingCandidate> rows) {
        when(mapper.findRatingCandidates(any(), any(), any(), any())).thenReturn(rows);
    }

    private RatingCandidate cand(PatternType pattern, String tier, String rate) {
        return cand(pattern == null ? null : pattern.getLabel(), tier, rate, false);
    }

    private RatingCandidate cand(String pattern, String tier, String rate, boolean fc) {
        long id = nextId++;
        // 같은 곡(1번)의 다른 채보로 둔다: 곡당 1채보로 거르지 않는다
        return new RatingCandidate(id, 1L, "곡", "GUITAR", "MASTER", new BigDecimal("9.50"),
                tier == null ? null : new BigDecimal(tier), pattern, new BigDecimal(rate), fc, null);
    }

    private List<RatingCandidate> many(int count, PatternType pattern) {
        List<RatingCandidate> rows = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            // 90.00부터 0.10씩 낮아진다 -> 만든 순서가 곧 점수 순서다
            rows.add(cand(pattern, "6.0", new BigDecimal("90.00").subtract(new BigDecimal("0.10").multiply(BigDecimal.valueOf(i))).toString()));
        }
        return rows;
    }

    private static GroupResult group(NextSeasonRatingResponse r, Group key) {
        return r.groups().stream().filter(g -> g.key() == key).findFirst().orElseThrow();
    }

    @Test
    void 그룹마다_15_10_25개까지만_넣고_복합단일_11번째는_어디에도_없다() {
        List<RatingCandidate> rows = new ArrayList<>();
        rows.addAll(many(17, PatternType.SINGLE));
        List<RatingCandidate> composite = many(12, PatternType.COMPOSITE_SINGLE);
        rows.addAll(composite);
        rows.addAll(many(10, PatternType.COMPOUND));
        rows.addAll(many(10, PatternType.DOUBLE));
        rows.addAll(many(7, PatternType.TRIPLE));
        candidates(rows);

        NextSeasonRatingResponse r = service.preview(ACTOR);

        assertThat(r.groups()).extracting(GroupResult::key).containsExactly(Group.SINGLE, Group.COMPOSITE_SINGLE, Group.OTHER);
        assertThat(r.groups()).extracting(GroupResult::limit).containsExactly(15, 10, 25);
        assertThat(r.groups()).extracting(GroupResult::chartCount).containsExactly(15, 10, 25);
        assertThat(r.next().chartCount()).isEqualTo(50);
        assertThat(r.next().limit()).isEqualTo(50);
        assertThat(r.current().chartCount()).isEqualTo(40);
        assertThat(r.current().limit()).isEqualTo(40);

        List<Long> listed = r.groups().stream().flatMap(g -> g.items().stream()).map(Item::songDifficultyId).toList();
        assertThat(listed).doesNotContain(composite.get(10).songDifficultyId(), composite.get(11).songDifficultyId());
        assertThat(group(r, Group.OTHER).items()).extracting(Item::pattern).doesNotContain("복합(단일)");
        assertThat(group(r, Group.SINGLE).items()).extracting(Item::rank).startsWith(1, 2, 3).endsWith(15);
    }

    @Test
    void 단일_16곡과_복합단일_11곡이면_15위와_10위까지만_더한다() {
        List<RatingCandidate> single = many(16, PatternType.SINGLE);
        List<RatingCandidate> composite = many(11, PatternType.COMPOSITE_SINGLE);
        List<RatingCandidate> rows = new ArrayList<>(single);
        rows.addAll(composite);
        candidates(rows);

        NextSeasonRatingResponse r = service.preview(ACTOR);

        List<Long> listed = r.groups().stream().flatMap(g -> g.items().stream()).map(Item::songDifficultyId).toList();
        assertThat(listed).hasSize(25)
                .contains(single.get(14).songDifficultyId(), composite.get(9).songDifficultyId())
                .doesNotContain(single.get(15).songDifficultyId(), composite.get(10).songDifficultyId());
        // 1위 = 90.00% -> 192 + 30 + 6 = 228점, 한 곡마다 0.10% = 0.3점씩 낮다
        // 단일 15곡 = 228 × 15 − 0.3 × (0+…+14 = 105) = 3420 − 31.5 = 3388.50
        assertThat(group(r, Group.SINGLE).score()).isEqualByComparingTo("3388.50");
        // 복합(단일) 10곡 = 228 × 10 − 0.3 × (0+…+9 = 45) = 2280 − 13.5 = 2266.50
        assertThat(group(r, Group.COMPOSITE_SINGLE).score()).isEqualByComparingTo("2266.50");
        // 밀려난 16위(223.5점)와 11위(225점)는 비어 있는 그 외로 옮기지 않는다
        assertThat(group(r, Group.OTHER).items()).isEmpty();
        assertThat(r.next().totalScore()).isEqualByComparingTo("5655.00");
    }

    @Test
    void 모자란_칸은_다른_그룹으로_채우지_않고_0점이다() {
        List<RatingCandidate> rows = new ArrayList<>(many(30, PatternType.SINGLE));
        rows.add(cand(PatternType.COMPOSITE_SINGLE, "6.0", "95.18"));   // 245.00
        candidates(rows);

        NextSeasonRatingResponse r = service.preview(ACTOR);

        assertThat(group(r, Group.SINGLE).chartCount()).isEqualTo(15);
        assertThat(group(r, Group.COMPOSITE_SINGLE).chartCount()).isEqualTo(1);
        assertThat(group(r, Group.COMPOSITE_SINGLE).score()).isEqualByComparingTo("245.00");
        assertThat(group(r, Group.OTHER).chartCount()).isZero();
        assertThat(group(r, Group.OTHER).score()).isEqualByComparingTo("0");
        assertThat(r.next().chartCount()).isEqualTo(16);
    }

    @Test
    void 제외_속성_없음_기준_난이도_없음은_빠진다() {
        candidates(List.of(
                cand(PatternType.EXCLUDED, "7.0", "100.00"),
                cand((PatternType) null, "7.0", "100.00"),
                cand(PatternType.SINGLE, null, "100.00"),
                cand(PatternType.SINGLE, "6.0", "80.00")));

        NextSeasonRatingResponse r = service.preview(ACTOR);

        assertThat(r.next().chartCount()).isEqualTo(1);
        assertThat(r.next().totalScore()).isEqualByComparingTo("195.00");
    }

    @Test
    void 점수가_같으면_채보_id가_작은_쪽이_먼저다() {
        RatingCandidate first = cand(PatternType.SINGLE, "6.0", "95.00");
        RatingCandidate second = cand(PatternType.SINGLE, "6.0", "99.00");   // 95 이상은 모두 245점
        candidates(List.of(second, first));

        assertThat(group(service.preview(ACTOR), Group.SINGLE).items()).extracting(Item::songDifficultyId)
                .containsExactly(first.songDifficultyId(), second.songDifficultyId());
    }

    @Test
    void 합계는_반올림_전_값으로_더한다() {
        // T6.8, 72.47% = 214.3088점. 여섯 개를 더하면 1285.8528 -> 1285.85
        // 반올림한 214.31을 여섯 번 더하면 1285.86이라 두 방식이 갈린다
        List<RatingCandidate> rows = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            rows.add(cand(PatternType.SINGLE, "6.8", "72.47"));
        }
        candidates(rows);

        NextSeasonRatingResponse r = service.preview(ACTOR);

        assertThat(r.next().totalScore()).isEqualByComparingTo("1285.85");
        assertThat(group(r, Group.SINGLE).score()).isEqualByComparingTo("1285.85");
        assertThat(group(r, Group.SINGLE).items().get(0).score()).isEqualByComparingTo("214.31");
    }

    @Test
    void 티어_경계는_정수부로_판정한다() {
        candidates(List.of(cand(PatternType.SINGLE, "6.0", "94.99")));   // 242.97 -> 245 미만
        assertThat(service.preview(ACTOR).next().tier().key()).isEqualTo("T0");

        candidates(List.of(cand(PatternType.SINGLE, "6.0", "95.00")));   // 245.00
        assertThat(service.preview(ACTOR).next().tier().key()).isEqualTo("T245");
    }

    @Test
    void 차이는_새_점수에서_지금_점수의_80퍼센트를_뺀_값이다() {
        candidates(List.of(cand(PatternType.SINGLE, "6.3", "89.50")));

        NextSeasonRatingResponse r = service.preview(ACTOR);
        Item item = group(r, Group.SINGLE).items().get(0);

        // R=16.5. 새 점수 211.2 + 28.5 + 6 = 245.70
        assertThat(item.base()).isEqualByComparingTo("211.20");
        assertThat(item.over()).isEqualByComparingTo("28.50");
        assertThat(item.overRate()).isEqualByComparingTo("9.50");
        assertThat(item.reward()).isEqualByComparingTo("6");
        assertThat(item.score()).isEqualByComparingTo("245.70");
        // 지금 점수 (13.2 + 3.2 × 9.5/15) × 20 = 304.5333, 80% = 243.6267
        assertThat(item.currentScore()).isEqualByComparingTo("304.53");
        assertThat(item.currentScaled()).isEqualByComparingTo("243.63");
        assertThat(item.diff()).isEqualByComparingTo("2.07");
        assertThat(item.inCurrentList()).isTrue();
        // 총점 차이는 80%를 곱하지 않는다: 245.70 − 304.5333
        assertThat(r.totalDiff()).isEqualByComparingTo("-58.83");
        assertThat(r.rules().comparePercent()).isEqualByComparingTo("80");
    }

    @Test
    void 지금_목록에_없던_채보는_새로_포함으로_알린다() {
        // 지금은 복합(단일)도 그 외 25곡 안에서 겨룬다. 복합이 25곡을 다 채워 복합(단일) 3곡은 지금 목록에 없다
        List<RatingCandidate> rows = new ArrayList<>(many(25, PatternType.COMPOUND));
        for (int i = 0; i < 3; i++) {
            rows.add(cand(PatternType.COMPOSITE_SINGLE, "6.0", "80.00"));
        }
        candidates(rows);

        NextSeasonRatingResponse r = service.preview(ACTOR);

        assertThat(group(r, Group.OTHER).items()).hasSize(25).allMatch(Item::inCurrentList);
        assertThat(group(r, Group.COMPOSITE_SINGLE).items()).hasSize(3).noneMatch(Item::inCurrentList);
    }

    @Test
    void 지금_레이팅은_내_레이팅과_같고_후보는_한_번만_읽는다() {
        List<RatingCandidate> rows = new ArrayList<>(many(17, PatternType.SINGLE));
        rows.addAll(many(6, PatternType.COMPOSITE_SINGLE));
        candidates(rows);

        NextSeasonRatingResponse r = service.preview(ACTOR);
        verify(mapper, times(1)).findRatingCandidates(eq(ACTOR), anyString(), any(), anyString());

        SkillResponse skill = skillService.mySkill(ACTOR);
        assertThat(r.current().totalScore()).isEqualByComparingTo(skill.totalScore());
        assertThat(r.current().tier()).isEqualTo(skill.tier());
        assertThat(r.current().chartCount()).isEqualTo(skill.single().size() + skill.other().size());
    }

    @Test
    void 기록이_없으면_빈_목록과_0점이다() {
        candidates(List.of());

        NextSeasonRatingResponse r = service.preview(ACTOR);

        assertThat(r.next().totalScore()).isEqualByComparingTo("0");
        assertThat(r.totalDiff()).isEqualByComparingTo("0");
        assertThat(r.groups()).allMatch(g -> g.items().isEmpty());
    }

    @Test
    void 테스터가_아닌_USER이거나_차단됐거나_없으면_403이고_기록을_읽지_않는다() {
        actor(Role.USER);
        assertThatThrownBy(() -> service.preview(ACTOR)).isInstanceOf(ApiException.class);

        actor(Role.ROOT).block();
        assertThatThrownBy(() -> service.preview(ACTOR)).isInstanceOf(ApiException.class);

        when(users.findById(ACTOR)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.preview(ACTOR)).isInstanceOf(ApiException.class);

        verify(mapper, never()).findRatingCandidates(any(), any(), any(), any());
    }

    // ---- 후보곡 · 채보 점수 · 입력 중 예상 (D133)

    @Test
    void 후보곡은_그룹마다_정원_다음_순위부터이고_덜_찬_그룹은_비어_있다() {
        List<RatingCandidate> rows = new ArrayList<>(many(17, PatternType.SINGLE));
        rows.addAll(many(12, PatternType.COMPOSITE_SINGLE));
        rows.addAll(many(24, PatternType.COMPOUND));
        candidates(rows);

        NextSeasonCandidatesResponse r = service.candidates(ACTOR);

        assertThat(r.chartCount()).isEqualTo(50);
        // 15위 = 88.60% -> 192 + 25.8 + 6 = 223.8, 16위 = 88.50% -> 223.5
        assertThat(r.groups().get(0).entryLine()).isEqualByComparingTo("223.80");
        assertThat(r.groups().get(0).items()).extracting(c -> c.entry().rank()).containsExactly(16, 17);
        assertThat(r.groups().get(0).items().get(0).entry().score()).isEqualByComparingTo("223.50");
        assertThat(r.groups().get(0).items().get(1).gapToEntry()).isEqualByComparingTo("0.60");
        assertThat(r.groups().get(1).key()).isEqualTo(Group.COMPOSITE_SINGLE);
        // 복합(단일) 10위 = 89.10% -> 192 + 27.3 + 6 = 225.3
        assertThat(r.groups().get(1).entryLine()).isEqualByComparingTo("225.30");
        assertThat(r.groups().get(1).items()).extracting(c -> c.entry().rank()).containsExactly(11, 12);
        assertThat(r.groups().get(2).entryLine()).isNull();
        assertThat(r.groups().get(2).items()).isEmpty();
    }

    @Test
    void 후보곡은_그룹마다_10곡까지다() {
        candidates(many(40, PatternType.SINGLE));
        assertThat(service.candidates(ACTOR).groups().get(0).items()).hasSize(10);
    }

    @Test
    void 채보_점수는_고른_난이도만_주고_순위와_보더는_그룹_전체로_센다() {
        List<RatingCandidate> rows = new ArrayList<>(many(15, PatternType.SINGLE));
        RatingCandidate outside = cand(PatternType.SINGLE, "5.5", "80.00");       // 128 + 3 = 131
        RatingCandidate other = cand(PatternType.TRIPLE, "5.5", "70.00");         // 112 - 6 = 106
        rows.add(outside);
        rows.add(other);
        candidates(rows);

        List<ChartScore> scores = service.charts(ACTOR, new BigDecimal("5.50")).charts();

        assertThat(scores).extracting(ChartScore::songDifficultyId).containsExactly(outside.songDifficultyId(), other.songDifficultyId());
        assertThat(scores.get(0).score()).isEqualByComparingTo("131.00");
        assertThat(scores.get(0).rank()).isEqualTo(16);
        assertThat(scores.get(0).inList()).isFalse();
        assertThat(scores.get(0).gapToEntry()).isEqualByComparingTo("92.80");      // 223.8 - 131
        assertThat(scores.get(1).inList()).isTrue();
        assertThat(scores.get(1).entryLine()).isNull();
        assertThat(scores.get(1).gapToEntry()).isNull();
    }

    private void target(long chartId, String tier, PatternType pattern, String bestRate) {
        when(charts.findByIdAndDeletedFalse(chartId)).thenReturn(Optional.of(Mockito.mock(SongDifficulty.class)));
        when(mapper.findChartRating(any(), any(), any(), eq(chartId))).thenReturn(new ChartRatingRow(chartId, 1L,
                tier == null ? null : new BigDecimal(tier), pattern.getLabel(), true, bestRate == null ? null : new BigDecimal(bestRate)));
    }

    @Test
    void 예상은_새로_들어가는_곡이면_밀려난_점수를_뺀_만큼_오른다() {
        candidates(many(15, PatternType.SINGLE));
        target(900L, "6.0", PatternType.SINGLE, null);

        NextSeasonPreviewResponse r = service.previewRecord(ACTOR, 900L, new BigDecimal("95.00"), false);

        assertThat(r.score()).isEqualByComparingTo("245.00");
        assertThat(r.rank()).isEqualTo(1);
        assertThat(r.entered()).isTrue();
        assertThat(r.change()).isEqualByComparingTo("21.20");                      // 245 - 223.8
        assertThat(r.totalAfter().subtract(r.totalBefore())).isEqualByComparingTo(r.change());
        assertThat(r.currentRate()).isNull();
    }

    @Test
    void 예상은_내_최고_기록과_합쳐서_내고_점수는_입력한_값_그대로다() {
        RatingCandidate mine = cand(PatternType.SINGLE, "6.0", "90.00");           // 228
        candidates(List.of(mine));
        target(mine.songDifficultyId(), "6.0", PatternType.SINGLE, "90.00");

        NextSeasonPreviewResponse lower = service.previewRecord(ACTOR, mine.songDifficultyId(), new BigDecimal("75.00"), false);
        assertThat(lower.score()).isEqualByComparingTo("180.00");
        assertThat(lower.change()).isEqualByComparingTo("0.00");
        assertThat(lower.entered()).isFalse();
        assertThat(lower.currentRate()).isEqualByComparingTo("90.00");

        // 85% 풀콤보: 이 기록은 211점, 저장 뒤에는 90% + 풀콤보라 229점
        NextSeasonPreviewResponse combo = service.previewRecord(ACTOR, mine.songDifficultyId(), new BigDecimal("85.00"), true);
        assertThat(combo.score()).isEqualByComparingTo("211.00");
        assertThat(combo.change()).isEqualByComparingTo("1.00");
    }

    @Test
    void 레이팅_대상이_아니면_이유만_주고_없는_채보는_404다() {
        candidates(List.of());
        target(900L, null, PatternType.SINGLE, null);
        assertThat(service.previewRecord(ACTOR, 900L, new BigDecimal("90"), false).notRatedReason()).isEqualTo(NotRatedReason.TIER_UNDECIDED);
        target(901L, "6.0", PatternType.EXCLUDED, null);
        assertThat(service.previewRecord(ACTOR, 901L, new BigDecimal("90"), false).notRatedReason()).isEqualTo(NotRatedReason.EXCLUDED);
        assertThatThrownBy(() -> service.previewRecord(ACTOR, 999L, new BigDecimal("90"), false)).isInstanceOf(ApiException.class);
    }

    @Test
    void 새_조회도_정책_밖이면_403이고_기록을_읽지_않는다() {
        actor(Role.USER);
        assertThatThrownBy(() -> service.candidates(ACTOR)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.charts(ACTOR, new BigDecimal("6.0"))).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.previewRecord(ACTOR, 900L, new BigDecimal("90"), false)).isInstanceOf(ApiException.class);
        verify(mapper, never()).findRatingCandidates(any(), any(), any(), any());
        verify(charts, never()).findByIdAndDeletedFalse(any());
    }

    // ---- 다음 시즌에 바뀌는 난이도·속성·레이팅 반영 (D135)

    /** 같은 채보를 바뀐 난이도·속성으로 돌려준다(쿼리가 주는 모양 그대로, 값이 비어 있을 수 있다). */
    private static NextSeasonCandidateRow changed(RatingCandidate now, String tier, String pattern) {
        return changed(now, tier, pattern, true);
    }

    /** ratingEnabled는 다음 시즌의 레이팅 반영이다. */
    private static NextSeasonCandidateRow changed(RatingCandidate now, String tier, String pattern, boolean ratingEnabled) {
        return new NextSeasonCandidateRow(now.songDifficultyId(), now.songId(), now.title(), now.part(), now.difficulty(), now.level(),
                tier == null ? null : new BigDecimal(tier), pattern, now.bestRate(), now.fullCombo(), null, ratingEnabled);
    }

    private void changes(NextSeasonCandidateRow... rows) {
        when(changes.findMyChangedCharts(eq(1L), eq(ACTOR), eq("SUPER_RANDOM_PLUS"))).thenReturn(List.of(rows));
    }

    @Test
    void 바뀐_난이도와_속성으로_계산하고_지금_점수는_그대로다() {
        RatingCandidate now = cand(PatternType.SINGLE, "5.8", "90.21");
        candidates(List.of(now));
        NextSeasonRatingResponse before = service.preview(ACTOR);
        // 5.8 -> R 13: 13 × 12.8 + 10.21 × 3 + 3 + 3 = 166.4 + 30.63 + 6 = 203.03
        assertThat(before.next().totalScore()).isEqualByComparingTo("203.03");

        changes(changed(now, "5.7", "복합(단일)"));
        NextSeasonRatingResponse after = service.preview(ACTOR);

        // 5.7 -> R 12: 12 × 12.8 + 10.21 × 3 + 3 + 3 = 153.6 + 30.63 + 6 = 190.23
        Item item = group(after, Group.COMPOSITE_SINGLE).items().get(0);
        assertThat(item.score()).isEqualByComparingTo("190.23");
        assertThat(item.ratingConstant()).isEqualByComparingTo("12");
        assertThat(item.tier()).isEqualByComparingTo("5.7");
        assertThat(item.pattern()).isEqualTo("복합(단일)");
        assertThat(group(after, Group.SINGLE).items()).isEmpty();
        assertThat(after.next().totalScore()).isEqualByComparingTo("190.23");
        // 지금 점수는 지금 난이도(R 13)로: (13 × 0.8 + 3.2 × 10.21 / 15) × 20 = 208 + 43.5626… = 251.56, 80% = 201.25
        assertThat(item.currentScore()).isEqualByComparingTo("251.56");
        assertThat(item.currentScaled()).isEqualByComparingTo("201.25");
        assertThat(item.diff()).isEqualByComparingTo("-11.02");   // 190.23 − 201.2501… = −11.0201…
        assertThat(after.current()).isEqualTo(before.current());
        assertThat(item.inCurrentList()).isTrue();
    }

    @Test
    void 지금은_대상이_아니던_채보가_들어오고_미정과_레이팅_제외가_되면_나간다() {
        RatingCandidate stay = cand(PatternType.SINGLE, "6.0", "80.00");       // 195
        RatingCandidate toUndecided = cand(PatternType.SINGLE, "6.0", "85.00");
        RatingCandidate toExcluded = cand(PatternType.TRIPLE, "6.0", "85.00");
        RatingCandidate toNoPattern = cand(PatternType.TRIPLE, "6.0", "85.00");
        candidates(List.of(stay, toUndecided, toExcluded, toNoPattern));
        RatingCandidate decided = cand(PatternType.DOUBLE, null, "80.00");     // 지금은 미정이라 후보 쿼리에 없다
        changes(changed(toUndecided, null, "단일"), changed(toExcluded, "6.0", "레이팅 제외"),
                changed(toNoPattern, "6.0", null), changed(decided, "5.2", "이중"));

        NextSeasonRatingResponse r = service.preview(ACTOR);

        assertThat(r.groups().stream().flatMap(g -> g.items().stream()).map(Item::songDifficultyId))
                .containsExactly(stay.songDifficultyId(), decided.songDifficultyId());
        Item entered = group(r, Group.OTHER).items().get(0);
        // 5.2 -> R 7: 7 × 12.8 + 3 = 92.6. 지금은 점수가 없어 견줄 값도 없다
        assertThat(entered.score()).isEqualByComparingTo("92.60");
        assertThat(entered.currentScore()).isNull();
        assertThat(entered.currentScaled()).isNull();
        assertThat(entered.diff()).isNull();
        assertThat(entered.inCurrentList()).isFalse();
        assertThat(r.next().totalScore()).isEqualByComparingTo("287.60");
        assertThat(r.current().chartCount()).isEqualTo(4);   // 지금 목록은 그대로
    }

    @Test
    void 난이도별_점수와_후보곡도_바뀐_값으로_묶인다() {
        RatingCandidate now = cand(PatternType.SINGLE, "5.8", "90.21");
        List<RatingCandidate> rows = new ArrayList<>(many(15, PatternType.SINGLE));
        rows.add(now);
        candidates(rows);
        assertThat(service.charts(ACTOR, new BigDecimal("5.8")).charts()).hasSize(1);

        changes(changed(now, "5.7", "단일"));

        assertThat(service.charts(ACTOR, new BigDecimal("5.8")).charts()).isEmpty();
        assertThat(service.charts(ACTOR, new BigDecimal("5.7")).charts()).singleElement()
                .satisfies(c -> assertThat(c.score()).isEqualByComparingTo("190.23"));
        assertThat(service.candidates(ACTOR).groups().get(0).items()).singleElement()
                .satisfies(c -> assertThat(c.entry().score()).isEqualByComparingTo("190.23"));
    }

    @Test
    void 입력_중_예상은_바뀐_난이도로_내고_미정에서_값이_생기면_대상이_된다() {
        candidates(List.of());
        target(900L, null, PatternType.SINGLE, null);
        when(changes.findNextValues(1L, 900L)).thenReturn(List.of(new NextSeasonValueRow(900L, new BigDecimal("5.7"), "단일", "상", true)));

        NextSeasonPreviewResponse r = service.previewRecord(ACTOR, 900L, new BigDecimal("90.21"), false);

        assertThat(r.notRatedReason()).isNull();
        assertThat(r.score()).isEqualByComparingTo("190.23");
        assertThat(r.totalAfter()).isEqualByComparingTo("190.23");

        target(901L, "6.0", PatternType.SINGLE, null);
        when(changes.findNextValues(1L, 901L)).thenReturn(List.of(new NextSeasonValueRow(901L, null, "단일", null, true)));
        assertThat(service.previewRecord(ACTOR, 901L, new BigDecimal("90"), false).notRatedReason())
                .isEqualTo(NotRatedReason.TIER_UNDECIDED);
    }

    @Test
    void 레이팅_반영이_켜지면_들어오고_꺼지면_빠진다() {
        RatingCandidate stay = cand(PatternType.SINGLE, "6.0", "80.00");       // R 15: 192 + 3 = 195
        RatingCandidate turnedOff = cand(PatternType.SINGLE, "5.8", "90.21");  // 203.03
        candidates(List.of(stay, turnedOff));
        NextSeasonRatingResponse before = service.preview(ACTOR);
        assertThat(before.next().totalScore()).isEqualByComparingTo("398.03");

        // 지금은 꺼져 있어 후보 쿼리에 없던 채보. 난이도도 5.8 → 5.7로 함께 바뀐다
        RatingCandidate turnedOn = cand(PatternType.SINGLE, "5.8", "90.21");
        changes(changed(turnedOff, "5.8", "단일", false), changed(turnedOn, "5.7", "단일", true));
        NextSeasonRatingResponse after = service.preview(ACTOR);

        assertThat(group(after, Group.SINGLE).items()).extracting(Item::songDifficultyId)
                .containsExactly(stay.songDifficultyId(), turnedOn.songDifficultyId());
        Item entered = group(after, Group.SINGLE).items().get(1);
        assertThat(entered.score()).isEqualByComparingTo("190.23");   // R 12: 153.6 + 30.63 + 6
        assertThat(entered.currentScore()).isNull();                  // 지금은 대상이 아니라 견줄 점수가 없다
        assertThat(after.next().totalScore()).isEqualByComparingTo("385.23");   // 195 + 190.23
        assertThat(after.current()).isEqualTo(before.current());
        assertThat(service.charts(ACTOR, new BigDecimal("5.8")).charts()).isEmpty();
    }

    @Test
    void 추천도만_바뀐_채보는_점수도_목록도_그대로다() {
        RatingCandidate now = cand(PatternType.SINGLE, "5.8", "90.21");
        RatingCandidate other = cand(PatternType.DOUBLE, "6.0", "80.00");
        candidates(List.of(now, other));
        NextSeasonRatingResponse before = service.preview(ACTOR);

        changes(changed(now, "5.8", "단일"));   // 쿼리는 바뀐 채보로 돌려주지만 계산에 쓰는 값은 지금과 같다

        assertThat(service.preview(ACTOR)).isEqualTo(before);
    }

    @Test
    void 입력_중_예상도_다음_시즌의_레이팅_반영으로_대상을_가린다() {
        candidates(List.of());
        target(900L, "5.7", PatternType.SINGLE, null);
        when(changes.findNextValues(1L, 900L)).thenReturn(List.of(new NextSeasonValueRow(900L, new BigDecimal("5.7"), "단일", "상", false)));
        assertThat(service.previewRecord(ACTOR, 900L, new BigDecimal("90.21"), false).notRatedReason())
                .isEqualTo(NotRatedReason.EXCLUDED);

        when(mapper.findChartRating(any(), any(), any(), eq(900L)))
                .thenReturn(new ChartRatingRow(900L, 1L, new BigDecimal("5.7"), "단일", false, null));
        assertThat(service.previewRecord(ACTOR, 900L, new BigDecimal("90.21"), false).notRatedReason())
                .isEqualTo(NotRatedReason.EXCLUDED);
        when(changes.findNextValues(1L, 900L)).thenReturn(List.of(new NextSeasonValueRow(900L, new BigDecimal("5.7"), "단일", "상", true)));
        assertThat(service.previewRecord(ACTOR, 900L, new BigDecimal("90.21"), false).score()).isEqualByComparingTo("190.23");
    }

    // ---- 테스터끼리 보기 (D132 개정)

    private User stored(long id, String nickname, Role role) {
        User user = User.create("sub-" + id, "u" + id + "@example.com", nickname, role);
        ReflectionTestUtils.setField(user, "id", id);
        when(users.findById(id)).thenReturn(Optional.of(user));
        return user;
    }

    /** 유저마다 다른 달성률의 채보 하나를 준다. */
    private void ratesOf(Map<Long, String> rates) {
        rates.forEach((id, rate) -> when(mapper.findRatingCandidates(eq(id), any(), any(), any()))
                .thenReturn(List.of(cand(PatternType.SINGLE, "6.0", rate))));
    }

    @Test
    void 테스터_목록은_다음_시즌_총점_순이고_동점은_id가_작은_쪽이_먼저다() {
        User me = stored(7L, null, Role.ADMIN);
        User tie = stored(9L, "tie", Role.USER);
        User best = stored(12L, "best", Role.USER);
        User blocked = stored(13L, "blocked", Role.USER);
        blocked.block();
        // 저장소는 순서 없이, 차단된 사람까지 돌려준다. 거르는 것은 정책이다
        for (User user : List.of(tie, best, blocked)) {
            user.grantTester();
        }
        when(users.findByTesterTrueOrRoleIn(any())).thenReturn(List.of(best, blocked, tie, me));
        ratesOf(Map.of(7L, "80.00", 9L, "80.00", 12L, "95.00"));

        PageResponse<NextSeasonTesterResponse> page = service.testers(7L, 0, 20);

        assertThat(page.content()).extracting(NextSeasonTesterResponse::userId).containsExactly(12L, 7L, 9L);
        assertThat(page.content()).extracting(NextSeasonTesterResponse::rank).containsExactly(1, 2, 3);
        assertThat(page.totalElements()).isEqualTo(3);
        NextSeasonTesterResponse mine = page.content().get(1);
        assertThat(mine.me()).isTrue();
        assertThat(mine.nickname()).isNull();   // 닉네임이 없으면 이메일로 대신하지 않는다
        assertThat(mine.nextScore()).isEqualByComparingTo("195.00");     // 192 + 3
        assertThat(mine.currentScore()).isEqualByComparingTo("240.00");  // 15 × 0.8 × 20
        assertThat(mine.totalDiff()).isEqualByComparingTo("-45.00");
        assertThat(mine.chartCount()).isEqualTo(1);
        assertThat(mine.lackCount()).isEqualTo(49);
        assertThat(page.content()).filteredOn(NextSeasonTesterResponse::me).hasSize(1);

        // 설정·서열표·티어 구간은 한 번, 후보 쿼리는 볼 수 있는 사람마다 한 번. 공개 유저 전용 쿼리는 쓰지 않는다
        verify(settings, times(1)).findAll();
        verify(tiers, times(1)).findAllByOrderBySortOrderAsc();
        verify(mapper, times(3)).findRatingCandidates(any(), any(), any(), any());
        verify(mapper, never()).findRatingCandidatesForPublicUsers(any(), any(), any(), any());
    }

    @Test
    void 테스터_목록은_쪽을_나눠도_순위가_이어지고_범위를_넘으면_비어_있다() {
        User me = stored(7L, "me", Role.ADMIN);
        User other = stored(9L, "other", Role.ADMIN);
        when(users.findByTesterTrueOrRoleIn(any())).thenReturn(List.of(me, other));
        ratesOf(Map.of(7L, "80.00", 9L, "95.00"));

        PageResponse<NextSeasonTesterResponse> second = service.testers(7L, 1, 1);
        assertThat(second.content()).extracting(NextSeasonTesterResponse::rank).containsExactly(2);
        assertThat(second.totalPages()).isEqualTo(2);
        assertThat(service.testers(7L, 9, 1).content()).isEmpty();
    }

    @Test
    void 정책_밖의_사람은_목록도_상세도_403이다() {
        stored(7L, "user", Role.USER);
        assertThatThrownBy(() -> service.testers(7L, 0, 20))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN));
        assertThatThrownBy(() -> service.tester(7L, 9L))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN));
        verify(mapper, never()).findRatingCandidates(any(), any(), any(), any());
    }
}
