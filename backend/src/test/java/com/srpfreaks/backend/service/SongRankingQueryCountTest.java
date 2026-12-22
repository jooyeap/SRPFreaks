package com.srpfreaks.backend.service;

import com.srpfreaks.backend.dto.SongRankingResponse;
import com.srpfreaks.backend.entity.AchievementStage;
import com.srpfreaks.backend.entity.AppSetting;
import com.srpfreaks.backend.entity.DifficultyTable;
import com.srpfreaks.backend.entity.NoteOption;
import com.srpfreaks.backend.entity.PatternType;
import com.srpfreaks.backend.entity.PlayerTier;
import com.srpfreaks.backend.entity.SongDifficulty;
import com.srpfreaks.backend.entity.TableStatus;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.mapper.PublicRatingCandidate;
import com.srpfreaks.backend.mapper.RankingRow;
import com.srpfreaks.backend.mapper.SkillMapper;
import com.srpfreaks.backend.mapper.SongRankingMapper;
import com.srpfreaks.backend.repository.AppSettingRepository;
import com.srpfreaks.backend.repository.DifficultyTableRepository;
import com.srpfreaks.backend.repository.PlayerTierRepository;
import com.srpfreaks.backend.repository.SongDifficultyRepository;
import com.srpfreaks.backend.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.beans.BeanUtils;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.LongStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 곡별 순위(GET /difficulties/{id}/ranking)의 DB 호출 횟수와 결과를 진짜 SongRankingService + 진짜 SkillService(저장소·MyBatis만 가짜)로 센다.
 * 이 호출 하나하나가 쿼리 한 번이므로 "한 페이지에 몇 명이 나오든 쿼리 수가 같다"를 호출 횟수로 확인한다(Docker 없이도 돈다, PlayerListQueryCountTest와 같은 방식).
 * 쿼리 수 = 채보 확인 1 + 설정 2(순위가 쓰는 옵션 확인 1 + 레이팅 계산 1) + 인원 1 + 한 페이지 1 + 내 정보 1 + 서열표 1 + 티어표 1 + 후보 1.
 * 예전(ratedAll)은 후보 쿼리가 페이지의 줄 수만큼이라 (줄 수 + 3)회가 더 붙었다.
 * 순위·동점·공개 범위(쿼리가 정한다)는 SongRankingMapperTest가 실제 MySQL에서 확인하고, 여기서는 서비스가 그 결과를 그대로 쓰는지 본다.
 */
// 테스트마다 쓰는 가짜 쿼리가 달라서 안 쓴 준비는 허용한다
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class SongRankingQueryCountTest {

    private static final long CHART = 12L;
    private static final long TABLE_ID = 1L;
    private static final long ME = 9_000L;
    private static final String SRN_PLUS = NoteOption.SUPER_RANDOM_PLUS.name();
    private static final LocalDateTime T1 = LocalDateTime.of(2026, 10, 1, 12, 0);
    private static final LocalDateTime T2 = LocalDateTime.of(2026, 10, 2, 12, 0);

    @Mock SongDifficultyRepository songDifficultyRepository;
    @Mock UserRepository userRepository;
    @Mock SongRankingMapper rankingMapper;
    @Mock AppSettingRepository settingRepository;
    @Mock DifficultyTableRepository tableRepository;
    @Mock PlayerTierRepository tierRepository;
    @Mock SkillMapper skillMapper;

    SkillService skillService;
    SongRankingService service;

    @BeforeEach
    void setUp() {
        skillService = new SkillService(settingRepository, tableRepository, tierRepository, skillMapper);
        service = new SongRankingService(songDifficultyRepository, userRepository, rankingMapper, skillService);

        when(songDifficultyRepository.findByIdAndDeletedFalse(CHART)).thenReturn(Optional.of(mock(SongDifficulty.class)));

        List<AppSetting> settings = new ArrayList<>();
        String[][] values = {{"pivot", "6.0"}, {"high_slope", "5"}, {"high_offset", "15"}, {"low_slope", "10"},
                {"low_offset", "45"}, {"cap_rate", "80"}, {"max_rate", "95"}, {"bonus", "3.2"},
                {"score_multiplier", "20"}, {"list_single", "2"}, {"list_other", "3"}, {"note_option", SRN_PLUS}};
        for (String[] v : values) {
            settings.add(AppSetting.create("rating." + v[0], v[1], null));
        }
        when(settingRepository.findAll()).thenReturn(settings);
        DifficultyTable table = DifficultyTable.create("SRN+ 서열표", null, NoteOption.SUPER_RANDOM_PLUS);
        ReflectionTestUtils.setField(table, "id", TABLE_ID);
        when(tableRepository.findFirstByNoteOptionAndStatusOrderByIdAsc(NoteOption.SUPER_RANDOM_PLUS, TableStatus.ACTIVE))
                .thenReturn(Optional.of(table));
        List<PlayerTier> tiers = new ArrayList<>();
        int[] mins = {0, 500, 1000};
        for (int i = 0; i < mins.length; i++) {
            PlayerTier t = BeanUtils.instantiateClass(PlayerTier.class);
            ReflectionTestUtils.setField(t, "tierKey", "T" + mins[i]);
            ReflectionTestUtils.setField(t, "displayName", "Tier" + mins[i]);
            ReflectionTestUtils.setField(t, "minScore", mins[i]);
            ReflectionTestUtils.setField(t, "sortOrder", i + 1);
            tiers.add(t);
        }
        when(tierRepository.findAllByOrderBySortOrderAsc()).thenReturn(tiers);
    }

    private static User viewer(boolean publicProfile) {
        User u = User.create("sub-me", "me@example.com", "ユーザー" + ME);
        if (publicProfile) {
            u.changeProfilePublic(true);
        }
        ReflectionTestUtils.setField(u, "id", ME);
        return u;
    }

    private static PublicRatingCandidate pub(long userId, long id, PatternType pattern, String tier, String rate, LocalDateTime at) {
        return new PublicRatingCandidate(userId, id, 100 + id, "곡" + id, "GUITAR", "MASTER", new BigDecimal("9.50"),
                new BigDecimal(tier), pattern.getLabel(), new BigDecimal(rate), false, at);
    }

    /**
     * 유저 id에 따라 총점이 달라서 티어(T0 / T500 / T1000)가 섞인다. 같은 값이 두 유저에게 있어 동점 처리도 탄다.
     * id % 3 == 0: 단일 1곡(점수 320 -> T0), 1: 단일 2곡(624 -> T500), 2: 단일 2곡 + 그 외 2곡(1084 -> T1000).
     */
    private static List<PublicRatingCandidate> candidatesOf(long userId) {
        List<PublicRatingCandidate> list = new ArrayList<>();
        list.add(pub(userId, 2, PatternType.SINGLE, "7.0", "80.00", T1));
        if (userId % 3 != 0) {
            list.add(pub(userId, 1, PatternType.SINGLE, "6.0", "95.00", T2));
        }
        if (userId % 3 == 2) {
            list.add(pub(userId, 3, PatternType.COMPOUND, "6.5", "88.50", T1));
            list.add(pub(userId, 4, PatternType.TRIPLE, "5.0", "100.00", T1));
        }
        return list;
    }

    /** 순위 한 줄. 달성률은 내려가는 순서로, 일부는 같은 달성률·같은 시각(동점)이라 mapper가 user_id 순으로 줄을 세워 준 모양이다. */
    private static List<RankingRow> rowsFor(List<Long> ids) {
        List<RankingRow> rows = new ArrayList<>();
        for (int i = 0; i < ids.size(); i++) {
            String rate = String.format(java.util.Locale.ROOT, "%.2f", 99.0 - (i / 2) * 0.1);   // 두 명씩 같은 달성률
            rows.add(new RankingRow(ids.get(i), "ユーザー" + ids.get(i), new BigDecimal(rate), false, T1));
        }
        return rows;
    }

    /** 공개 유저 n명이 있는 채보. 한 페이지(offset, size)에는 id 1..n 중 그 구간이 나오고, 후보 쿼리는 넘어온 id의 후보만 돌려준다. */
    private List<RankingRow> givenRanking(int n, int page, int size) {
        List<Long> all = LongStream.rangeClosed(1, n).boxed().toList();
        List<RankingRow> rows = rowsFor(all);
        int from = Math.min(page * size, n);
        int to = Math.min(from + size, n);
        List<RankingRow> pageRows = rows.subList(from, to);
        when(rankingMapper.countPlayers(CHART, SRN_PLUS)).thenReturn((long) n);
        when(rankingMapper.findPage(CHART, SRN_PLUS, size, (long) page * size)).thenReturn(pageRows);
        // 예전 방식(ratedAll)이 유저마다 부르는 후보 쿼리 / 지금 방식(ratedBatch)이 한 번에 부르는 후보 쿼리: 같은 후보를 준다
        for (long id = 1; id <= n; id++) {
            when(skillMapper.findRatingCandidates(eq(id), any(), any(), any()))
                    .thenReturn(candidatesOf(id).stream().map(PublicRatingCandidate::toCandidate).toList());
        }
        // doAnswer: when(...)로 쓰면 스텁을 다시 걸 때 이전 스텁이 any()(null)로 호출되어 NPE가 난다
        org.mockito.Mockito.doAnswer(inv -> {
            Collection<Long> ids = inv.getArgument(0);
            return ids.stream().flatMap(id -> candidatesOf(id).stream()).toList();
        }).when(skillMapper).findRatingCandidatesForPublicUsers(any(), any(), any(), any());
        return pageRows;
    }

    @Test
    void 한_페이지에_1명이_나오든_50명이_나오든_쿼리_수는_같다() {
        for (int n : new int[] {1, 200}) {
            clearInvocations(songDifficultyRepository, userRepository, rankingMapper, settingRepository, tableRepository, tierRepository, skillMapper);
            when(userRepository.findById(ME)).thenReturn(Optional.of(viewer(false)));
            givenRanking(n, 0, 50);   // n = 1이면 1줄, 200이면 50줄(페이지 상한)

            service.ranking(ME, CHART, 0, 50);

            verify(songDifficultyRepository, times(1)).findByIdAndDeletedFalse(CHART);
            verify(rankingMapper, times(1)).countPlayers(CHART, SRN_PLUS);
            verify(rankingMapper, times(1)).findPage(eq(CHART), eq(SRN_PLUS), anyInt(), anyLong());
            verify(userRepository, times(1)).findById(ME);
            verify(settingRepository, times(2)).findAll();   // 순위의 옵션 확인 1 + ratedBatch 1
            verify(tableRepository, times(1)).findFirstByNoteOptionAndStatusOrderByIdAsc(any(), any());
            verify(tierRepository, times(1)).findAllByOrderBySortOrderAsc();
            verify(skillMapper, times(1)).findRatingCandidatesForPublicUsers(any(), any(), any(), any());
            verify(skillMapper, never()).findRatingCandidates(any(), any(), any(), any());   // 유저마다 도는 후보 쿼리는 없다
        }
    }

    @Test
    void ratedBatch로_바꿔도_줄마다_붙는_티어는_ratedAll로_계산한_티어와_같다() {
        when(userRepository.findById(ME)).thenReturn(Optional.of(viewer(false)));
        List<RankingRow> rows = givenRanking(30, 0, 30);

        SongRankingResponse res = service.ranking(ME, CHART, 0, 30);

        var viaAll = skillService.ratedAll(rows.stream().map(RankingRow::userId).toList());
        assertThat(res.items()).hasSize(30);
        for (SongRankingResponse.Item item : res.items()) {
            var expected = viaAll.get(item.userId()).skill().tier();
            assertThat(item.tier()).as("유저 %d", item.userId()).isNotNull();
            assertThat(item.tier().key()).isEqualTo(expected.key());
            assertThat(item.tier().displayName()).isEqualTo(expected.displayName());
        }
        // 비교가 의미 있도록 티어가 실제로 섞여 있어야 한다
        assertThat(res.items().stream().map(i -> i.tier().key()).collect(Collectors.toSet())).containsExactlyInAnyOrder("T0", "T500", "T1000");
    }

    @Test
    void 순위_번호_순서_동점_단계는_mapper_결과를_그대로_따른다() {
        when(userRepository.findById(ME)).thenReturn(Optional.of(viewer(false)));
        // 2페이지(page=1, size=10): 11~20위. 두 명씩 같은 달성률(동점)이지만 번호는 겹치지 않는다
        List<RankingRow> rows = givenRanking(25, 1, 10);

        SongRankingResponse res = service.ranking(ME, CHART, 1, 10);

        assertThat(res.items()).extracting(SongRankingResponse.Item::rank).containsExactlyElementsOf(
                java.util.stream.IntStream.rangeClosed(11, 20).boxed().toList());
        assertThat(res.items()).extracting(SongRankingResponse.Item::userId)
                .containsExactlyElementsOf(rows.stream().map(RankingRow::userId).toList());
        assertThat(res.items()).extracting(SongRankingResponse.Item::achievementRate)
                .containsExactlyElementsOf(rows.stream().map(RankingRow::bestRate).toList());
        assertThat(res.items()).extracting(SongRankingResponse.Item::stage)
                .containsOnly(AchievementStage.SS);   // 99.0~97.8 모두 95 이상, FC 아님
        assertThat(res.players()).isEqualTo(25);
        assertThat(res.totalPages()).isEqualTo(3);
    }

    @Test
    void 티어_계산에는_이_페이지에_나온_공개_유저만_넘기고_비공개인_나는_넘기지_않는다() {
        // 비공개인 내 id는 순위 줄에 없다(mapper가 공개 유저만 돌려준다). 줄에 있는 id만 후보 쿼리로 간다
        when(userRepository.findById(ME)).thenReturn(Optional.of(viewer(false)));
        List<RankingRow> rows = givenRanking(5, 0, 20);

        SongRankingResponse res = service.ranking(ME, CHART, 0, 20);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Collection<Long>> captor = ArgumentCaptor.forClass(Collection.class);
        verify(skillMapper).findRatingCandidatesForPublicUsers(captor.capture(), any(), any(), any());
        assertThat(captor.getValue()).containsExactlyElementsOf(rows.stream().map(RankingRow::userId).toList());
        assertThat(captor.getValue()).doesNotContain(ME);
        // 비공개인 나: 순위에 없다고만 알리고 내 기록은 조회하지 않는다
        assertThat(res.me().inRanking()).isFalse();
        assertThat(res.me().rank()).isNull();
        assertThat(res.items()).extracting(SongRankingResponse.Item::isMe).containsOnly(false);
        verify(rankingMapper, never()).findMine(anyLong(), any(), anyLong());
        verify(rankingMapper, never()).countAhead(anyLong(), any(), any(), any(), anyLong());
    }

    @Test
    void 내가_공개_유저이면_내_줄에_isMe와_티어가_붙고_내_순위는_앞_사람_수_더하기_1이다() {
        when(userRepository.findById(ME)).thenReturn(Optional.of(viewer(true)));
        List<RankingRow> pageRows = new ArrayList<>(givenRanking(3, 0, 20));
        // 내 줄을 2위로 끼워 넣는다(mapper가 정렬해 준 결과라고 본다)
        RankingRow mine = new RankingRow(ME, "ユーザー" + ME, new BigDecimal("98.50"), false, T1);
        pageRows.add(1, mine);
        when(rankingMapper.findPage(CHART, SRN_PLUS, 20, 0L)).thenReturn(pageRows);
        when(rankingMapper.findMine(CHART, SRN_PLUS, ME)).thenReturn(mine);
        when(rankingMapper.countAhead(CHART, SRN_PLUS, mine.bestRate(), T1, ME)).thenReturn(1L);
        when(skillMapper.findRatingCandidates(eq(ME), any(), any(), any()))
                .thenReturn(candidatesOf(ME).stream().map(PublicRatingCandidate::toCandidate).toList());

        SongRankingResponse res = service.ranking(ME, CHART, 0, 20);

        assertThat(res.items()).extracting(SongRankingResponse.Item::isMe).containsExactly(false, true, false, false);
        Map<Long, SongRankingResponse.Item> byId = res.items().stream().collect(Collectors.toMap(SongRankingResponse.Item::userId, i -> i));
        assertThat(byId.get(ME).rank()).isEqualTo(2);
        assertThat(byId.get(ME).tier()).isNotNull();   // 공개인 나도 다른 줄과 같은 방식으로 티어가 붙는다
        assertThat(res.me().inRanking()).isTrue();
        assertThat(res.me().rank()).isEqualTo(2);
        assertThat(res.me().achievementRate()).isEqualByComparingTo("98.50");
        verify(skillMapper, never()).findRatingCandidates(any(), any(), any(), any());
    }

    @Test
    void 줄이_없으면_티어_계산을_하지_않고_빈_목록을_낸다() {
        when(userRepository.findById(ME)).thenReturn(Optional.of(viewer(false)));
        givenRanking(0, 0, 20);

        SongRankingResponse res = service.ranking(ME, CHART, 0, 20);

        assertThat(res.items()).isEmpty();
        assertThat(res.players()).isZero();
        verify(skillMapper, never()).findRatingCandidatesForPublicUsers(any(), any(), any(), any());
        verify(skillMapper, never()).findRatingCandidates(any(), any(), any(), any());
    }
}
