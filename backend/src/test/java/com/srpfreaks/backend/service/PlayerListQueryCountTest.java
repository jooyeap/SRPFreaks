package com.srpfreaks.backend.service;

import com.srpfreaks.backend.dto.PageResponse;
import com.srpfreaks.backend.dto.PlayerSummaryResponse;
import com.srpfreaks.backend.entity.AppSetting;
import com.srpfreaks.backend.entity.DifficultyTable;
import com.srpfreaks.backend.entity.NoteOption;
import com.srpfreaks.backend.entity.PatternType;
import com.srpfreaks.backend.entity.PlayerTier;
import com.srpfreaks.backend.entity.TableStatus;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.entity.UserStatus;
import com.srpfreaks.backend.mapper.PublicRatingCandidate;
import com.srpfreaks.backend.mapper.RatingCandidate;
import com.srpfreaks.backend.mapper.SkillMapper;
import com.srpfreaks.backend.repository.AppSettingRepository;
import com.srpfreaks.backend.repository.DifficultyTableRepository;
import com.srpfreaks.backend.repository.PlayerTierRepository;
import com.srpfreaks.backend.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.beans.BeanUtils;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 공개 유저 목록(GET /players)의 DB 호출 횟수와 결과를 진짜 PlayerService + 진짜 SkillService(저장소·MyBatis만 가짜)로 센다.
 * 이 호출 하나하나가 쿼리 한 번이므로 "공개 유저가 몇 명이든 쿼리 수가 같다"를 호출 횟수로 확인한다(Docker 없이도 돈다).
 * 쿼리 수 = 공개 유저 조회 1 + 설정 1 + 서열표 1 + 티어표 1 + 후보 1 = 5회. 예전(ratedAll)은 후보 쿼리가 유저 수만큼이라 N + 4회였다.
 * 그리고 같은 후보로 ratedAll(예전 방식)과 ratedBatch(지금 방식)가 점수·티어·순서·동점 처리까지 같은 목록을 내는지 비교한다.
 */
// 테스트마다 쓰는 가짜 쿼리가 달라서(예전 방식 / 지금 방식) 안 쓴 준비는 허용한다
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class PlayerListQueryCountTest {

    private static final long TABLE_ID = 1L;
    private static final LocalDateTime T1 = LocalDateTime.of(2026, 10, 1, 12, 0);
    private static final LocalDateTime T2 = LocalDateTime.of(2026, 10, 2, 12, 0);

    @Mock UserRepository userRepository;
    @Mock AppSettingRepository settingRepository;
    @Mock DifficultyTableRepository tableRepository;
    @Mock PlayerTierRepository tierRepository;
    @Mock SkillMapper skillMapper;

    SkillService skillService;
    PlayerService playerService;

    @BeforeEach
    void setUp() {
        skillService = new SkillService(settingRepository, tableRepository, tierRepository, skillMapper);
        playerService = new PlayerService(userRepository, skillService);

        List<AppSetting> settings = new ArrayList<>();
        String[][] values = {{"pivot", "6.0"}, {"high_slope", "5"}, {"high_offset", "15"}, {"low_slope", "10"},
                {"low_offset", "45"}, {"cap_rate", "80"}, {"max_rate", "95"}, {"bonus", "3.2"},
                {"score_multiplier", "20"}, {"list_single", "2"}, {"list_other", "3"}, {"note_option", "SUPER_RANDOM_PLUS"}};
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

    private static User user(long id) {
        User u = User.create("sub-" + id, "u" + id + "@example.com", "ユーザー" + id);
        ReflectionTestUtils.setField(u, "id", id);
        return u;
    }

    /** 유저 id에 따라 달라지는 후보. 일부 유저는 총점·시각이 같아 동점 처리(먼저 달성한 사람이 위, 그래도 같으면 id)를 탄다. */
    private static List<PublicRatingCandidate> candidatesOf(long userId) {
        String rate = userId % 3 == 0 ? "95.00" : userId % 3 == 1 ? "90.00" : "80.00";
        LocalDateTime at = userId % 2 == 0 ? T1 : T2;
        return List.of(
                pub(userId, 1, PatternType.SINGLE, "6.0", rate, at),
                pub(userId, 2, PatternType.SINGLE, "7.0", "80.00", at),
                pub(userId, 3, PatternType.COMPOUND, "6.5", "88.50", at),
                pub(userId, 4, PatternType.TRIPLE, "5.0", "100.00", T1));
    }

    private static PublicRatingCandidate pub(long userId, long id, PatternType pattern, String tier, String rate, LocalDateTime at) {
        return new PublicRatingCandidate(userId, id, 100 + id, "곡" + id, "GUITAR", "MASTER", new BigDecimal("9.50"),
                new BigDecimal(tier), pattern.getLabel(), new BigDecimal(rate), false, at);
    }

    private List<User> givenPublicUsers(int n) {
        List<User> users = new ArrayList<>();
        List<PublicRatingCandidate> all = new ArrayList<>();
        for (long id = 1; id <= n; id++) {
            users.add(user(id));
            all.addAll(candidatesOf(id));
            // 예전 방식(ratedAll)이 유저마다 부르는 후보 쿼리: 같은 후보에서 유저 id만 떼어 준다
            when(skillMapper.findRatingCandidates(eq(id), any(), any(), any()))
                    .thenReturn(candidatesOf(id).stream().map(PublicRatingCandidate::toCandidate).toList());
        }
        when(userRepository.findByProfilePublicTrueAndStatus(UserStatus.ACTIVE)).thenReturn(users);
        when(skillMapper.findRatingCandidatesForPublicUsers(any(), any(), any(), any())).thenReturn(all);
        return users;
    }

    @Test
    void 공개_유저가_1명이든_200명이든_쿼리_수는_같다() {
        for (int n : new int[] {1, 200}) {
            org.mockito.Mockito.clearInvocations(userRepository, settingRepository, tableRepository, tierRepository, skillMapper);
            givenPublicUsers(n);

            playerService.list(0, 20);

            verify(userRepository, times(1)).findByProfilePublicTrueAndStatus(UserStatus.ACTIVE);
            verify(settingRepository, times(1)).findAll();
            verify(tableRepository, times(1)).findFirstByNoteOptionAndStatusOrderByIdAsc(any(), any());
            verify(tierRepository, times(1)).findAllByOrderBySortOrderAsc();
            verify(skillMapper, times(1)).findRatingCandidatesForPublicUsers(any(), any(), any(), any());
            verify(skillMapper, never()).findRatingCandidates(any(), any(), any(), any()); // 유저마다 도는 후보 쿼리는 없다
        }
    }

    @Test
    void 예전_방식_ratedAll은_후보_쿼리가_유저_수만큼_돈다_측정_대조용() {
        givenPublicUsers(50);

        skillService.ratedAll(java.util.stream.LongStream.rangeClosed(1, 50).boxed().toList());

        verify(skillMapper, times(50)).findRatingCandidates(any(), any(), any(), any());
    }

    @Test
    void ratedBatch로_바꿔도_ratedAll과_같은_점수_티어_목록_동점용_시각을_낸다() {
        givenPublicUsers(40);
        List<Long> ids = java.util.stream.LongStream.rangeClosed(1, 40).boxed().toList();

        var viaAll = skillService.ratedAll(ids);
        var viaBatch = skillService.ratedBatch(ids);

        assertThat(viaBatch.keySet()).containsExactlyElementsOf(viaAll.keySet());
        for (Long id : ids) {
            assertThat(viaBatch.get(id)).as("유저 %d", id).usingRecursiveComparison().isEqualTo(viaAll.get(id));
        }
    }

    @Test
    void 유저_목록의_순서와_순위는_ratedAll_기준_정렬과_같다() {
        givenPublicUsers(40);
        PageResponse<PlayerSummaryResponse> page = playerService.list(0, 50);

        // 예전 방식으로 같은 정렬을 직접 만든다: 총점 내림차순 -> 더 이른 마지막 달성 시각 -> user_id
        var all = skillService.ratedAll(java.util.stream.LongStream.rangeClosed(1, 40).boxed().toList());
        List<Long> expected = all.entrySet().stream()
                .sorted(java.util.Comparator
                        .comparing((java.util.Map.Entry<Long, SkillService.RatedSkill> e) -> e.getValue().skill().totalScore()).reversed()
                        .thenComparing(e -> e.getValue().lastAchievedAt(), java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder()))
                        .thenComparing(java.util.Map.Entry::getKey))
                .map(java.util.Map.Entry::getKey).toList();

        assertThat(page.content()).extracting(PlayerSummaryResponse::userId).containsExactlyElementsOf(expected);
        assertThat(page.content()).extracting(PlayerSummaryResponse::rank).containsExactlyElementsOf(
                java.util.stream.IntStream.rangeClosed(1, 40).boxed().toList());
    }
}
