package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.dto.NextSeasonCandidatesResponse;
import com.srpfreaks.backend.dto.NextSeasonCandidatesResponse.Candidate;
import com.srpfreaks.backend.dto.NextSeasonCandidatesResponse.GroupCandidates;
import com.srpfreaks.backend.dto.NextSeasonChartsResponse;
import com.srpfreaks.backend.dto.NextSeasonChartsResponse.ChartScore;
import com.srpfreaks.backend.dto.NextSeasonPreviewResponse;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse.GroupResult;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse.Item;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse.RewardLine;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse.Rules;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse.Summary;
import com.srpfreaks.backend.dto.NextSeasonTesterDetailResponse;
import com.srpfreaks.backend.dto.NextSeasonTesterResponse;
import com.srpfreaks.backend.dto.NotRatedReason;
import com.srpfreaks.backend.dto.PageResponse;
import com.srpfreaks.backend.dto.SkillEntryResponse;
import com.srpfreaks.backend.dto.SkillResponse;
import com.srpfreaks.backend.entity.AchievementStage;
import com.srpfreaks.backend.entity.DifficultyType;
import com.srpfreaks.backend.entity.InstrumentPart;
import com.srpfreaks.backend.entity.LabeledEnum;
import com.srpfreaks.backend.entity.PatternType;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.mapper.ChartRatingRow;
import com.srpfreaks.backend.mapper.NextSeasonCandidateRow;
import com.srpfreaks.backend.mapper.NextSeasonChangeMapper;
import com.srpfreaks.backend.mapper.RatingCandidate;
import com.srpfreaks.backend.repository.SongDifficultyRepository;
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
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * 다음 시즌 레이팅 미리보기(D131). 읽기 전용이고 아무것도 저장하지 않는다.
 *
 * 흐름: 지금 레이팅과 후보 채보를 한 번 읽음(SkillService.ratingBasis) -> 채보마다 새 규칙으로 계산
 *       -> 그룹 3개로 나눠 상위만 뽑음 -> 합계 -> 지금과 같은 티어 구간표에 대입.
 *
 * 다음 시즌에 난이도·속성·레이팅 반영이 바뀔 채보(D135)는 바뀐 값으로 계산한다({@link #nextCharts}). 비교용 "지금 점수"와 지금 총점은
 * 언제나 지금 값이다. 바뀌는 채보가 없으면 두 후보가 같다.
 *
 * 모자란 칸은 0점이다(다른 그룹의 곡으로 채우지 않는다).
 * 정원을 넘친 복합(단일)은 그 외로 옮기지 않고 뺀다.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class NextSeasonRatingService {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    public static final int DEFAULT_PAGE_SIZE = 20;
    public static final int MAX_PAGE_SIZE = 100;

    private final SkillService skillService;
    private final TesterAccessPolicy testerAccessPolicy;
    private final SongDifficultyRepository songDifficultyRepository;
    private final NextSeasonChangeMapper nextSeasonChangeMapper;

    /** actorId는 토큰의 본인이다. 다른 유저를 지정할 방법은 없다. */
    public NextSeasonRatingResponse preview(Long actorId) {
        testerAccessPolicy.require(actorId);
        return calculate(actorId, skillService.ratingBasis(actorId));
    }

    /**
     * 서로 볼 수 있는 사람들의 순위 목록(D132 개정). 보는 사람도 정책을 통과해야 한다(아니면 403).
     * 다음 시즌 총점 높은 순, 같으면 유저 id가 작은 쪽이 먼저다.
     * 정렬하려면 모두 계산해야 해서 쪽을 나눠도 후보 쿼리는 사람 수만큼 돈다. 테스터는 ROOT가 직접 정하는 소수다.
     */
    public PageResponse<NextSeasonTesterResponse> testers(Long actorId, int page, int size) {
        testerAccessPolicy.require(actorId);
        List<User> users = testerAccessPolicy.allowedUsers();
        Map<Long, RatingBasis> basis = skillService.ratingBasisAll(users.stream().map(User::getId).toList());
        List<Ranked> ranked = users.stream()
                .map(user -> new Ranked(user, calculate(user.getId(), basis.get(user.getId()))))
                .sorted(Comparator.comparing((Ranked r) -> r.rating().next().totalScore()).reversed()
                        .thenComparing(r -> r.user().getId()))
                .toList();

        int pageSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
        int pageIndex = Math.max(page, 0);
        int from = (int) Math.min((long) pageIndex * pageSize, ranked.size());
        int to = Math.min(from + pageSize, ranked.size());
        List<NextSeasonTesterResponse> content = new ArrayList<>();
        for (int i = from; i < to; i++) {
            Ranked r = ranked.get(i);
            Summary next = r.rating().next();
            content.add(new NextSeasonTesterResponse(i + 1, r.user().getId(), r.user().getNickname(),
                    r.rating().current().totalScore(), next.totalScore(), next.tier(), next.chartCount(), next.limit(),
                    next.limit() - next.chartCount(), r.rating().totalDiff(), r.user().getId().equals(actorId)));
        }
        return new PageResponse<>(content, pageIndex, pageSize, ranked.size(), (ranked.size() + pageSize - 1) / pageSize);
    }

    /** 한 사람의 점수와 목록. 대상이 정책 밖이면 이유를 구분하지 않고 404다(존재 여부를 알려 주지 않는다). */
    public NextSeasonTesterDetailResponse tester(Long actorId, Long userId) {
        testerAccessPolicy.require(actorId);
        User user = testerAccessPolicy.findAllowed(userId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        return new NextSeasonTesterDetailResponse(user.getId(), user.getNickname(),
                calculate(user.getId(), skillService.ratingBasis(user.getId())));
    }

    /** 목록 바로 다음 순위의 후보곡(D133). 곡 수는 지금 시즌 후보곡과 같다. 정원을 넘친 복합(단일)도 자기 그룹의 후보다. */
    public NextSeasonCandidatesResponse candidates(Long actorId) {
        testerAccessPolicy.require(actorId);
        RatingBasis basis = skillService.ratingBasis(actorId);
        List<Rated> rated = rate(actorId, basis);
        Set<Long> currentIds = currentIds(basis);
        List<GroupCandidates> groups = new ArrayList<>();
        for (Group group : Group.values()) {
            List<Rated> ranked = ranked(rated, group);
            BigDecimal line = entryLine(ranked, group);
            List<Candidate> items = new ArrayList<>();
            int end = Math.min(ranked.size(), group.limit() + SkillService.CANDIDATE_SIZE);
            for (int i = group.limit(); i < end; i++) {
                items.add(new Candidate(item(i + 1, ranked.get(i), currentIds), gap(line, ranked.get(i))));
            }
            groups.add(new GroupCandidates(group, group.limit(), display(line), items));
        }
        return new NextSeasonCandidatesResponse(NextSeasonRatingRules.totalLimit(), groups);
    }

    /**
     * 다음 시즌의 기준 난이도 하나에 속한 내 채보의 점수(D133·D135). 서열표 폴더 한 화면이 한 번에 쓰는 양이라 페이지를 나누지 않는다.
     * 순위와 보더는 그 난이도 안이 아니라 그룹 전체로 센다.
     */
    public NextSeasonChartsResponse charts(Long actorId, BigDecimal tier) {
        testerAccessPolicy.require(actorId);
        List<Rated> rated = rate(actorId, skillService.ratingBasis(actorId));
        List<ChartScore> charts = new ArrayList<>();
        for (Group group : Group.values()) {
            List<Rated> ranked = ranked(rated, group);
            BigDecimal line = entryLine(ranked, group);
            for (int i = 0; i < ranked.size(); i++) {
                Rated r = ranked.get(i);
                if (r.chart().candidate().tier().compareTo(tier) == 0) {
                    boolean inList = i < group.limit();
                    charts.add(new ChartScore(r.id(), display(r.result().score()), group, group.limit(), i + 1, inList,
                            display(line), inList ? null : gap(line, r)));
                }
            }
        }
        return new NextSeasonChartsResponse(NextSeasonRatingRules.totalLimit(), charts);
    }

    /**
     * 달성률과 풀콤보를 넣어 본 결과(D133). 아무것도 저장하지 않는다.
     * 서버는 최고 달성률과 "한 번이라도 풀콤보"로 점수를 내므로, 합계도 저장한 뒤와 같은 방식으로 합쳐서 낸다.
     */
    public NextSeasonPreviewResponse previewRecord(Long actorId, Long chartId, BigDecimal rate, boolean fullCombo) {
        testerAccessPolicy.require(actorId);
        songDifficultyRepository.findByIdAndDeletedFalse(chartId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        ChartRatingRow row = nextRow(skillService.chartRatingRow(actorId, chartId, skillService.ratingConfig()));
        NotRatedReason reason = row == null ? NotRatedReason.NOT_RATED : SkillService.notRatedReason(row);
        if (reason != null) {
            return NextSeasonPreviewResponse.notRated(reason, NextSeasonRatingRules.totalLimit());
        }
        RatingBasis basis = skillService.ratingBasis(actorId);
        List<Rated> before = rate(actorId, basis);
        Rated mine = before.stream().filter(r -> r.id().equals(chartId)).findFirst().orElse(null);
        PatternType pattern = LabeledEnum.fromLabel(PatternType.class, row.pattern());
        Group group = NextSeasonRatingRules.groupOf(pattern);
        BigDecimal constant = basis.calculator().constant(row.tier());

        BigDecimal bestRate = mine == null ? rate : rate.max(mine.chart().candidate().bestRate());
        boolean bestFullCombo = fullCombo || (mine != null && mine.chart().candidate().fullCombo());
        // 순위와 합계만 내는 자리라 곡 이름 같은 화면용 값은 비워 둔다
        RatingCandidate candidate = new RatingCandidate(chartId, null, null, null, null, null, row.tier(), row.pattern(),
                bestRate, bestFullCombo, null);
        Rated entered = new Rated(new ScoredChart(candidate, pattern, null), group, constant,
                NextSeasonRatingRules.calculate(constant, bestRate, bestFullCombo));
        List<Rated> after = new ArrayList<>(before.stream().filter(r -> r != mine).toList());
        after.add(entered);

        int rank = ranked(after, group).indexOf(entered) + 1;
        boolean inList = rank <= group.limit();
        boolean wasInList = mine != null && top(before, group).contains(mine);
        BigDecimal totalBefore = total(before);
        BigDecimal totalAfter = total(after);
        return new NextSeasonPreviewResponse(null, NextSeasonRatingRules.totalLimit(),
                display(NextSeasonRatingRules.calculate(constant, rate, fullCombo).score()), group, group.limit(), rank,
                inList, inList && !wasInList, display(totalBefore), display(totalAfter),
                display(totalAfter.subtract(totalBefore)), mine == null ? null : mine.chart().candidate().bestRate());
    }

    private static BigDecimal total(List<Rated> rated) {
        BigDecimal sum = BigDecimal.ZERO;
        for (Group group : Group.values()) {
            sum = sum.add(sum(top(rated, group)));
        }
        return sum;
    }

    private static BigDecimal sum(List<Rated> top) {
        return top.stream().map(r -> r.result().score()).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** 레이팅 보더: 정원의 마지막 자리 점수(반올림 전). 목록이 덜 찼으면 null. */
    private static BigDecimal entryLine(List<Rated> ranked, Group group) {
        return ranked.size() < group.limit() ? null : ranked.get(group.limit() - 1).result().score();
    }

    private static BigDecimal gap(BigDecimal line, Rated r) {
        return display(line.subtract(r.result().score()));
    }

    private static BigDecimal display(BigDecimal value) {
        return value == null ? null : RatingCalculator.display(value);
    }

    private static Set<Long> currentIds(RatingBasis basis) {
        return Stream.concat(basis.skill().single().stream(), basis.skill().other().stream())
                .map(SkillEntryResponse::songDifficultyId)
                .collect(Collectors.toSet());
    }

    /**
     * 다음 시즌의 후보 채보(D135): 지금 후보에서 바뀌는 채보를 빼고, 바뀐 값으로 다시 넣는다.
     * 빼고 넣는 두 단계로 하는 이유: 지금은 미정·속성 없음이라 후보에 없던 채보가 들어와야 하고, 반대로 미정·레이팅 제외가 되는
     * 채보는 나가야 해서 값만 덮어써서는 맞지 않는다. 레이팅 반영도 같다: 다음 시즌의 스위치가 꺼진 채보는 빼기만 하고 다시 넣지 않는다. score는 비교용 지금 점수라 지금 후보가 아니던 채보는 null이다.
     */
    private List<ScoredChart> nextCharts(Long userId, RatingBasis basis) {
        List<NextSeasonCandidateRow> changed = basis.tableId() == null ? List.of()
                : nextSeasonChangeMapper.findMyChangedCharts(basis.tableId(), userId, basis.noteOption().name());
        if (changed.isEmpty()) {
            return basis.charts();
        }
        Map<Long, ScoredChart> now = basis.charts().stream()
                .collect(Collectors.toMap(c -> c.candidate().songDifficultyId(), c -> c));
        Set<Long> changedIds = changed.stream().map(NextSeasonCandidateRow::songDifficultyId).collect(Collectors.toSet());
        List<ScoredChart> charts = new ArrayList<>(basis.charts().stream()
                .filter(c -> !changedIds.contains(c.candidate().songDifficultyId())).toList());
        for (NextSeasonCandidateRow c : changed) {
            if (c.ratingEnabled() && c.tier() != null && c.pattern() != null) {   // 레이팅 제외는 rate()의 그룹 판정이 뺀다
                ScoredChart before = now.get(c.songDifficultyId());
                charts.add(new ScoredChart(c.toCandidate(), LabeledEnum.fromLabel(PatternType.class, c.pattern()),
                        before == null ? null : before.score()));
            }
        }
        return charts;
    }

    /** 채보 한 줄의 서열표 값을 다음 시즌 값으로 바꾼다. 바뀌지 않는 채보와 서열표에 없는 채보는 그대로다. */
    private ChartRatingRow nextRow(ChartRatingRow row) {
        if (row == null || row.entryId() == null) {
            return row;
        }
        return skillService.ratingTableId()
                .flatMap(tableId -> nextSeasonChangeMapper.findNextValues(tableId, row.chartId()).stream().findFirst())
                .map(next -> new ChartRatingRow(row.chartId(), row.entryId(), next.tier(), next.pattern(), next.ratingEnabled(),
                        row.bestRate()))
                .orElse(row);
    }

    /** 후보 채보마다 새 규칙의 점수를 낸다. 어느 그룹에도 들지 않는 채보는 뺀다. */
    private List<Rated> rate(Long userId, RatingBasis basis) {
        List<Rated> rated = new ArrayList<>();
        for (ScoredChart chart : nextCharts(userId, basis)) {
            RatingCandidate c = chart.candidate();
            Group group = NextSeasonRatingRules.groupOf(chart.pattern());
            if (group != null) {
                BigDecimal constant = basis.calculator().constant(c.tier());
                rated.add(new Rated(chart, group, constant,
                        NextSeasonRatingRules.calculate(constant, c.bestRate(), c.fullCombo())));
            }
        }
        return rated;
    }

    private NextSeasonRatingResponse calculate(Long userId, RatingBasis basis) {
        SkillResponse skill = basis.skill();
        Set<Long> currentIds = currentIds(basis);
        List<Rated> rated = rate(userId, basis);

        // 지금 총점은 목록에 든 채보의 반올림 전 점수로 다시 더한다(차이를 반올림한 값끼리 빼지 않으려고)
        BigDecimal currentTotal = BigDecimal.ZERO;
        for (ScoredChart chart : basis.charts()) {
            if (currentIds.contains(chart.candidate().songDifficultyId())) {
                currentTotal = currentTotal.add(chart.score());
            }
        }

        List<GroupResult> groups = new ArrayList<>();
        BigDecimal nextTotal = BigDecimal.ZERO;
        int nextCount = 0;
        for (Group group : Group.values()) {
            List<Rated> top = top(rated, group);
            BigDecimal sum = sum(top);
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

    private static List<Rated> top(List<Rated> rated, Group group) {
        return ranked(rated, group).stream().limit(group.limit()).toList();
    }

    /** 한 그룹 전체. 새 점수 높은 순, 같으면 채보 id가 작은 쪽이 먼저다(지금 목록과 같은 고정 기준). */
    private static List<Rated> ranked(List<Rated> rated, Group group) {
        return rated.stream()
                .filter(r -> r.group() == group)
                .sorted(Comparator.comparing((Rated r) -> r.result().score()).reversed()
                        .thenComparing(Rated::id))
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
        BigDecimal current = r.chart().score();   // 지금 레이팅 대상이 아니면 null이고, 견줄 점수가 없어 차이도 null이다
        BigDecimal scaled = current == null ? null : current.multiply(NextSeasonRatingRules.COMPARE_RATIO);
        return new Item(rank, c.songDifficultyId(), c.songId(), c.title(),
                InstrumentPart.valueOf(c.part()), DifficultyType.valueOf(c.difficulty()), c.level(), c.tier(),
                r.chart().pattern().getLabel(), c.bestRate(), c.fullCombo(),
                AchievementStage.of(c.bestRate(), c.fullCombo()), r.constant(),
                b.baseRate(), RatingCalculator.display(b.base()), b.overRate(), RatingCalculator.display(b.over()),
                b.rewards().stream().map(w -> new RewardLine(w.kind(), w.points())).toList(), b.reward(),
                b.floored(), RatingCalculator.display(b.score()), display(current),
                display(scaled), scaled == null ? null : display(b.score().subtract(scaled)),
                currentIds.contains(c.songDifficultyId()));
    }

    /** 정렬하는 동안 유저와 계산 결과를 묶어 두는 내부용 값. */
    private record Ranked(User user, NextSeasonRatingResponse rating) {
    }

    /** 계산을 마친 후보 한 줄(내부용). */
    private record Rated(ScoredChart chart, Group group, BigDecimal constant, Breakdown result) {

        Long id() {
            return chart.candidate().songDifficultyId();
        }
    }
}
