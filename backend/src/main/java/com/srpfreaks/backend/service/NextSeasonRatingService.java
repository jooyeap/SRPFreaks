package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse.GroupResult;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse.Item;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse.RewardLine;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse.Rules;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse.Summary;
import com.srpfreaks.backend.dto.SkillEntryResponse;
import com.srpfreaks.backend.dto.SkillResponse;
import com.srpfreaks.backend.entity.AchievementStage;
import com.srpfreaks.backend.entity.DifficultyType;
import com.srpfreaks.backend.entity.InstrumentPart;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.mapper.RatingCandidate;
import com.srpfreaks.backend.repository.UserRepository;
import com.srpfreaks.backend.service.NextSeasonRatingRules.Breakdown;
import com.srpfreaks.backend.service.NextSeasonRatingRules.Group;
import com.srpfreaks.backend.service.SkillService.RatingBasis;
import com.srpfreaks.backend.service.SkillService.ScoredChart;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * 다음 시즌 레이팅 미리보기(D131). 읽기 전용이고 아무것도 저장하지 않는다.
 *
 * 흐름: 지금 레이팅과 후보 채보를 한 번 읽음(SkillService.ratingBasis) -> 채보마다 새 규칙으로 계산
 *       -> 그룹 3개로 나눠 상위만 뽑음 -> 합계 -> 지금과 같은 티어 구간표에 대입.
 *
 * 모자란 칸은 0점이다(다른 그룹의 곡으로 채우지 않는다).
 * 정원을 넘친 복합(단일)은 그 외로 옮기지 않고 뺀다.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class NextSeasonRatingService {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private final SkillService skillService;
    private final UserRepository userRepository;

    /** actorId는 토큰의 본인이다. 다른 유저를 지정할 방법은 없다. */
    public NextSeasonRatingResponse preview(Long actorId) {
        requireAdmin(actorId);
        RatingBasis basis = skillService.ratingBasis(actorId);
        SkillResponse skill = basis.skill();
        Set<Long> currentIds = Stream.concat(skill.single().stream(), skill.other().stream())
                .map(SkillEntryResponse::songDifficultyId)
                .collect(Collectors.toSet());

        List<Rated> rated = new ArrayList<>();
        // 지금 총점은 목록에 든 채보의 반올림 전 점수로 다시 더한다(차이를 반올림한 값끼리 빼지 않으려고)
        BigDecimal currentTotal = BigDecimal.ZERO;
        for (ScoredChart chart : basis.charts()) {
            RatingCandidate c = chart.candidate();
            if (currentIds.contains(c.songDifficultyId())) {
                currentTotal = currentTotal.add(chart.score());
            }
            Group group = NextSeasonRatingRules.groupOf(chart.pattern());
            if (group != null) {
                BigDecimal constant = basis.calculator().constant(c.tier());
                rated.add(new Rated(chart, group, constant,
                        NextSeasonRatingRules.calculate(constant, c.bestRate(), c.fullCombo())));
            }
        }

        List<GroupResult> groups = new ArrayList<>();
        BigDecimal nextTotal = BigDecimal.ZERO;
        int nextCount = 0;
        for (Group group : Group.values()) {
            List<Rated> top = top(rated, group);
            BigDecimal sum = top.stream().map(r -> r.result().score()).reduce(BigDecimal.ZERO, BigDecimal::add);
            nextTotal = nextTotal.add(sum);
            nextCount += top.size();
            groups.add(new GroupResult(group, group.limit(), top.size(), RatingCalculator.display(sum),
                    items(top, currentIds)));
        }

        return new NextSeasonRatingResponse(
                new Summary(skill.totalScore(), skill.tier(), currentIds.size(), skill.singleLimit() + skill.otherLimit()),
                new Summary(RatingCalculator.display(nextTotal), basis.tierOf(nextTotal), nextCount,
                        NextSeasonRatingRules.totalLimit()),
                RatingCalculator.display(nextTotal.subtract(currentTotal)),
                new Rules(NextSeasonRatingRules.BASE_MULTIPLIER, NextSeasonRatingRules.CAP_RATE,
                        NextSeasonRatingRules.OVER_MULTIPLIER, NextSeasonRatingRules.COMPARE_RATIO.multiply(HUNDRED)),
                groups);
    }

    /** 새 점수 높은 순, 같으면 채보 id가 작은 쪽이 먼저다(지금 목록과 같은 고정 기준). */
    private static List<Rated> top(List<Rated> rated, Group group) {
        return rated.stream()
                .filter(r -> r.group() == group)
                .sorted(Comparator.comparing((Rated r) -> r.result().score()).reversed()
                        .thenComparing(r -> r.chart().candidate().songDifficultyId()))
                .limit(group.limit())
                .toList();
    }

    private static List<Item> items(List<Rated> top, Set<Long> currentIds) {
        List<Item> items = new ArrayList<>();
        for (int i = 0; i < top.size(); i++) {
            items.add(item(i + 1, top.get(i), currentIds));
        }
        return items;
    }

    private static Item item(int rank, Rated r, Set<Long> currentIds) {
        RatingCandidate c = r.chart().candidate();
        Breakdown b = r.result();
        BigDecimal current = r.chart().score();
        BigDecimal scaled = current.multiply(NextSeasonRatingRules.COMPARE_RATIO);
        return new Item(rank, c.songDifficultyId(), c.songId(), c.title(),
                InstrumentPart.valueOf(c.part()), DifficultyType.valueOf(c.difficulty()), c.level(), c.tier(),
                r.chart().pattern().getLabel(), c.bestRate(), c.fullCombo(),
                AchievementStage.of(c.bestRate(), c.fullCombo()), r.constant(),
                b.baseRate(), RatingCalculator.display(b.base()), b.overRate(), RatingCalculator.display(b.over()),
                b.rewards().stream().map(w -> new RewardLine(w.kind(), w.points())).toList(), b.reward(),
                b.floored(), RatingCalculator.display(b.score()), RatingCalculator.display(current),
                RatingCalculator.display(scaled), RatingCalculator.display(b.score().subtract(scaled)),
                currentIds.contains(c.songDifficultyId()));
    }

    /** DB의 현재 역할·상태로 ADMIN 이상인지 다시 본다(토큰을 받은 뒤 역할이 내려갔을 수 있다). 아니면 403. */
    private void requireAdmin(Long actorId) {
        User actor = actorId == null ? null : userRepository.findById(actorId).orElse(null);
        if (actor == null || !actor.isActive() || (actor.getRole() != Role.ADMIN && actor.getRole() != Role.ROOT)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }

    /** 계산을 마친 후보 한 줄(내부용). */
    private record Rated(ScoredChart chart, Group group, BigDecimal constant, Breakdown result) {
    }
}
