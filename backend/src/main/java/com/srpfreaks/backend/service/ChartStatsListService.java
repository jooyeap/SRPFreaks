package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.dto.ChartStatsResponse.Chart;
import com.srpfreaks.backend.dto.ChartStatsResponse.ChartListPage;
import com.srpfreaks.backend.dto.ChartStatsResponse.ChartListRow;
import com.srpfreaks.backend.dto.ChartStatsResponse.Meta;
import com.srpfreaks.backend.entity.DifficultyType;
import com.srpfreaks.backend.entity.InstrumentPart;
import com.srpfreaks.backend.entity.NoteOption;
import com.srpfreaks.backend.entity.PatternType;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.entity.SongTitle;
import com.srpfreaks.backend.entity.TableStatus;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.mapper.ChartListAggregateRow;
import com.srpfreaks.backend.mapper.ChartStatsMapper;
import com.srpfreaks.backend.repository.DifficultyTableRepository;
import com.srpfreaks.backend.repository.SongRepository;
import com.srpfreaks.backend.repository.UserRepository;
import com.srpfreaks.backend.service.ChartStatsCalculator.CompareChart;
import com.srpfreaks.backend.service.ChartStatsCalculator.FolderCompare;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 서열표 분석 곡 목록(D122, ROOT·ADMIN). 편차·인기·미정 세 목록이 따로 하던 일을 "필터 + 정렬" 하나로 합친 읽기 전용 목록이다.
 * 아무것도 저장하지 않고 감사 로그도 쓰지 않는다. 판정(쉬움/어려움 후보 등)은 만들지 않는다: 숫자와 순서만 있다.
 *
 * 모집단: 레이팅 후보 채보(D121 편차 목록과 같은 조건) + 미정 채보(기준 난이도 없음, 기록 있음). 쿼리 한 번(findChartListAggregates)으로 읽는다.
 * 편차·SE의 정의는 D121 그대로 {@link ChartStatsCalculator}가 한 곳에서 낸다.
 *
 * 중요한 순서: "비교 풀(폴더 평균을 낼 채보들)"은 필터를 걸기 전에 만든다. 필터(minPlayers, 파트, 속성 …)는 어떤 줄을 보여 줄지만 정하고,
 * 폴더 평균에 어떤 채보가 들어가는지는 바꾸지 않는다. 그래야 필터를 바꿔도 같은 채보의 편차 숫자가 변하지 않는다(편차 목록과 같은 숫자).
 * 비교 기준(basis)만 폴더 평균의 모집단을 바꾼다(D121).
 *
 * 권한은 컨트롤러의 @PreAuthorize·주소 규칙(/api/v1/admin/**)에 더해 여기서 DB의 현재 역할·상태로 한 번 더 확인한다(ChartStatsService와 같다).
 * 정렬·필터 값은 모두 화이트리스트로 먼저 검사하고(밖의 값은 400) DB를 읽는다. SQL에는 정렬·필터를 넣지 않는다(메모리에서 한다: 채보가 수백 개).
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class ChartStatsListService {

    public static final int DEFAULT_PAGE_SIZE = 50;
    public static final int MAX_PAGE_SIZE = 50;
    /** 플레이어 수 필터의 기본값(D77의 표본 기준과 같다). 0이면 소표본도 포함한다. */
    public static final int DEFAULT_MIN_PLAYERS = ChartStatsCalculator.MIN_PLAYERS;
    public static final int MAX_MIN_PLAYERS = 100;
    /** 플레이어가 이 수 미만이면 lowSample(값이 쉽게 흔들림). 화면이 점선·옅은 글자로 약하게 보인다. */
    public static final int LOW_SAMPLE_PLAYERS = 5;

    /** 허용하는 값(화이트리스트). 이 밖의 값은 400이다. */
    public static final Set<String> SORTS = Set.of("deviation", "avg", "players", "records", "recent7");
    public static final Set<String> DIRS = Set.of("desc", "asc");
    public static final Set<String> TIERS = Set.of("all", "set", "undecided");
    public static final Map<String, InstrumentPart> PARTS = Map.of("guitar", InstrumentPart.GUITAR, "bass", InstrumentPart.BASS);
    public static final Map<String, DifficultyType> DIFFICULTIES = Map.of(
            "BAS", DifficultyType.BASIC, "ADV", DifficultyType.ADVANCED, "EXT", DifficultyType.EXTREME, "MAS", DifficultyType.MASTER);
    public static final Set<String> PATTERNS = Set.of(PatternType.SINGLE.getLabel(), PatternType.COMPOSITE_SINGLE.getLabel(),
            PatternType.COMPOUND.getLabel(), PatternType.DOUBLE.getLabel(), PatternType.TRIPLE.getLabel());
    private static final BigDecimal MAX_TIER = new BigDecimal("99.9");
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    private final UserRepository userRepository;
    private final ChartStatsMapper statsMapper;
    private final SkillService skillService;
    private final DifficultyTableRepository difficultyTableRepository;
    private final SongRepository songRepository;
    private final Clock clock;

    /** 컨트롤러가 받은 요청 값 그대로(검사 전). 숫자도 문자열로 받아 이 클래스가 400으로 바꾼다. */
    public record Query(String q, String part, List<String> difficulty, List<String> pattern, String tier, String tierMin, String tierMax,
                        String minPlayers, String basis, String sort, String dir, int page, int size) {
    }

    /** 검사를 끝낸 요청 값. */
    private record Parsed(String keyword, InstrumentPart part, Set<DifficultyType> difficulties, Set<String> patterns, String tier,
                          BigDecimal tierMin, BigDecimal tierMax, int minPlayers, CompareBasis basis, String sort, boolean desc,
                          int page, int size) {
    }

    public ChartListPage list(Long actorId, Query query) {
        requireAdmin(actorId);
        Parsed p = parse(query);   // DB를 읽기 전에 화이트리스트로 거른다

        NoteOption option = skillService.ratingConfig().noteOption();
        Long tableId = difficultyTableRepository.findFirstByNoteOptionAndStatusOrderByIdAsc(option, TableStatus.ACTIVE)
                .map(t -> t.getId()).orElse(null);
        List<ChartListAggregateRow> aggregates = statsMapper.findChartListAggregates(
                option.name(), tableId, PatternType.EXCLUDED.getLabel(), sinceUtc());

        // 비교 풀: 레이팅 후보(tier가 있는 줄)만, 필터 전에 만든다. 표본 부족 채보는 avg가 null이라 비교에서 알아서 빠진다.
        Map<BigDecimal, List<CompareChart>> folders = aggregates.stream()
                .filter(r -> r.tier() != null)
                .map(r -> new CompareChart(r.songDifficultyId(), r.tier(), r.part(), r.pattern(), ChartStatsCalculator.average(r.sumRate(), r.players())))
                .collect(Collectors.groupingBy(c -> c.tier().setScale(1, RoundingMode.HALF_UP)));

        Set<Long> songIds = p.keyword().isEmpty() ? null : new HashSet<>(songRepository.searchIds(
                SongQueryService.likePattern(p.keyword()), SongQueryService.likePattern(SongTitle.normalize(p.keyword()))));

        List<ChartListRow> rows = new ArrayList<>();
        for (ChartListAggregateRow r : aggregates) {
            if (!matches(r, p, songIds)) {
                continue;
            }
            rows.add(toRow(r, p.basis(), folders));
        }

        // 미정만 고르면 편차를 낼 수 없어서(기준 난이도가 없다) 편차 정렬을 기록순으로 바꾸고, 바꿨다는 사실을 응답(sortApplied)으로 알린다.
        String sortApplied = p.tier().equals("undecided") && p.sort().equals("deviation") ? "records" : p.sort();
        rows.sort(comparator(sortApplied, p.desc()));

        int pageIndex = p.page();
        int from = (int) Math.min((long) pageIndex * p.size(), rows.size());
        List<ChartListRow> content = List.copyOf(rows.subList(from, Math.min(from + p.size(), rows.size())));
        int totalPages = (rows.size() + p.size() - 1) / p.size();
        Meta meta = new Meta(statsMapper.countPublicUsers(), ChartStatsCalculator.MIN_PLAYERS, ChartStatsCalculator.MIN_FOLDER_CHARTS,
                ChartStatsService.RECENT_DAYS, Instant.now(clock));
        return new ChartListPage(content, pageIndex, p.size(), rows.size(), totalPages, meta, sortApplied, p.desc() ? "desc" : "asc",
                p.basis().key(), p.minPlayers());
    }

    // ---- 필터 ------------------------------------------------------------------------------------

    private static boolean matches(ChartListAggregateRow r, Parsed p, Set<Long> songIds) {
        if (songIds != null && !songIds.contains(r.songId())) {
            return false;
        }
        if (r.players() < p.minPlayers()) {
            return false;
        }
        if (p.part() != null && !p.part().name().equals(r.part())) {
            return false;
        }
        if (!p.difficulties().isEmpty() && !p.difficulties().contains(DifficultyType.valueOf(r.difficulty()))) {
            return false;
        }
        // 속성 필터가 있으면 속성이 없는(미정 중 일부) 채보는 빠진다.
        if (!p.patterns().isEmpty() && (r.pattern() == null || !p.patterns().contains(r.pattern()))) {
            return false;
        }
        boolean decided = r.tier() != null;
        if (p.tier().equals("set") && !decided) {
            return false;
        }
        if (p.tier().equals("undecided") && decided) {
            return false;
        }
        // 구간은 기준 난이도가 있는 채보만 통과한다(미정은 값이 없어서 구간에 들 수 없다).
        if (p.tierMin() != null && (!decided || r.tier().compareTo(p.tierMin()) < 0)) {
            return false;
        }
        return p.tierMax() == null || (decided && r.tier().compareTo(p.tierMax()) <= 0);
    }

    // ---- 줄 만들기 ---------------------------------------------------------------------------------

    private static ChartListRow toRow(ChartListAggregateRow r, CompareBasis basis, Map<BigDecimal, List<CompareChart>> folders) {
        Chart chart = new Chart(r.songDifficultyId(), r.songId(), r.title(), InstrumentPart.valueOf(r.part()),
                DifficultyType.valueOf(r.difficulty()), r.level(), r.tier());
        BigDecimal avg = ChartStatsCalculator.average(r.sumRate(), r.players());
        BigDecimal songSe = ChartStatsCalculator.songSe(r.sumRate(), r.sumSqRate(), r.players());
        boolean lowSample = r.players() < LOW_SAMPLE_PLAYERS;
        if (r.tier() == null) {
            // 미정: 기준 난이도가 없어 폴더 비교·편차를 내지 않는다(편차 관련 값은 모두 null).
            return new ChartListRow(chart, r.pattern(), r.players(), r.records(), r.recentRecords(), ChartStatsCalculator.display(avg),
                    null, null, null, ChartStatsCalculator.display(songSe), null, null, lowSample);
        }
        FolderCompare folder = ChartStatsCalculator.folderCompare(r.songDifficultyId(), r.part(), r.pattern(), basis,
                folders.getOrDefault(r.tier().setScale(1, RoundingMode.HALF_UP), List.of()));
        BigDecimal deviation = ChartStatsCalculator.deviation(avg, folder.avg());
        return new ChartListRow(chart, r.pattern(), r.players(), r.records(), r.recentRecords(), ChartStatsCalculator.display(avg),
                ChartStatsCalculator.display(folder.avg()), ChartStatsCalculator.display(deviation), folder.compareCharts(),
                ChartStatsCalculator.display(songSe), ChartStatsCalculator.display(folder.se()),
                ChartStatsCalculator.display(ChartStatsCalculator.deviationSe(songSe, folder.se())), lowSample);
    }

    // ---- 정렬 ------------------------------------------------------------------------------------

    /**
     * 정렬. 값이 없는 줄(표본 부족·미정의 편차)은 방향과 상관없이 맨 아래로 간다. 값이 같으면 채보 id 오름차순이라 요청마다 순서가 바뀌지 않는다.
     * deviation은 편차의 "절대값" 기준이다: desc = 폴더 평균에서 많이 벗어난 순(부호는 화면에 +/−로 나온다), asc = 가까운 순.
     */
    static Comparator<ChartListRow> comparator(String sort, boolean desc) {
        Function<ChartListRow, BigDecimal> key = switch (sort) {
            case "deviation" -> r -> r.deviation() == null ? null : r.deviation().abs();
            case "avg" -> ChartListRow::avgRate;
            case "players" -> r -> BigDecimal.valueOf(r.players());
            case "records" -> r -> BigDecimal.valueOf(r.records());
            case "recent7" -> r -> BigDecimal.valueOf(r.recent7());
            default -> throw new ApiException(ErrorCode.VALIDATION_ERROR);
        };
        Comparator<ChartListRow> byKey = (a, b) -> {
            BigDecimal x = key.apply(a);
            BigDecimal y = key.apply(b);
            if (x == null || y == null) {
                return x == y ? 0 : (x == null ? 1 : -1);
            }
            return desc ? y.compareTo(x) : x.compareTo(y);
        };
        return byKey.thenComparing(r -> r.chart().songDifficultyId());
    }

    // ---- 요청 값 검사 -------------------------------------------------------------------------------

    private static Parsed parse(Query q) {
        String keyword = q.q() == null ? "" : q.q().strip();
        if (keyword.length() > SongQueryService.MAX_KEYWORD_LENGTH) {
            throw new ApiException(ErrorCode.VALIDATION_ERROR);
        }
        InstrumentPart part = null;
        if (q.part() != null && !q.part().isBlank()) {
            part = PARTS.get(q.part());
            if (part == null) {
                throw new ApiException(ErrorCode.VALIDATION_ERROR);
            }
        }
        Set<DifficultyType> difficulties = new LinkedHashSet<>();
        for (String value : nonBlank(q.difficulty())) {
            DifficultyType type = DIFFICULTIES.get(value);
            if (type == null) {
                throw new ApiException(ErrorCode.VALIDATION_ERROR);
            }
            difficulties.add(type);
        }
        Set<String> patterns = new LinkedHashSet<>();
        for (String value : nonBlank(q.pattern())) {
            if (!PATTERNS.contains(value)) {
                throw new ApiException(ErrorCode.VALIDATION_ERROR);
            }
            patterns.add(value);
        }
        String tier = q.tier() == null || q.tier().isBlank() ? "all" : q.tier();
        requireAllowed(tier, TIERS);
        BigDecimal tierMin = tierBound(q.tierMin());
        BigDecimal tierMax = tierBound(q.tierMax());
        if (tierMin != null && tierMax != null && tierMin.compareTo(tierMax) > 0) {
            throw new ApiException(ErrorCode.VALIDATION_ERROR);
        }
        int minPlayers = DEFAULT_MIN_PLAYERS;
        if (q.minPlayers() != null && !q.minPlayers().isBlank()) {
            try {
                minPlayers = Integer.parseInt(q.minPlayers().strip());
            } catch (NumberFormatException e) {
                throw new ApiException(ErrorCode.VALIDATION_ERROR);
            }
            if (minPlayers < 0 || minPlayers > MAX_MIN_PLAYERS) {
                throw new ApiException(ErrorCode.VALIDATION_ERROR);
            }
        }
        CompareBasis basis = CompareBasis.parse(q.basis());
        String sort = q.sort() == null || q.sort().isBlank() ? "deviation" : q.sort();
        requireAllowed(sort, SORTS);
        String dir = q.dir() == null || q.dir().isBlank() ? "desc" : q.dir();
        requireAllowed(dir, DIRS);
        int size = Math.min(Math.max(q.size(), 1), MAX_PAGE_SIZE);
        return new Parsed(keyword, part, difficulties, patterns, tier, tierMin, tierMax, minPlayers, basis, sort, dir.equals("desc"),
                Math.max(q.page(), 0), size);
    }

    /** 기준 난이도 구간 값: 0.1 단위(소수 첫째 자리까지)의 0~99.9. 비어 있으면 null(제한 없음). 밖이면 400. */
    private static BigDecimal tierBound(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        BigDecimal parsed;
        try {
            parsed = new BigDecimal(value.strip());
        } catch (NumberFormatException e) {
            throw new ApiException(ErrorCode.VALIDATION_ERROR);
        }
        if (parsed.signum() < 0 || parsed.compareTo(MAX_TIER) > 0 || parsed.stripTrailingZeros().scale() > 1) {
            throw new ApiException(ErrorCode.VALIDATION_ERROR);
        }
        return parsed.setScale(1, RoundingMode.UNNECESSARY);
    }

    private static List<String> nonBlank(Collection<String> values) {
        return values == null ? List.of() : values.stream().filter(v -> v != null && !v.isBlank()).map(String::strip).toList();
    }

    private static void requireAllowed(String value, Set<String> allowed) {
        if (!allowed.contains(value)) {
            throw new ApiException(ErrorCode.VALIDATION_ERROR);
        }
    }

    // ---- 권한·기준 시각 (ChartStatsService와 같은 정의) ----------------------------------------------

    /** DB의 현재 역할·상태로 ADMIN 이상인지 확인한다. 아니면 403. */
    private void requireAdmin(Long actorId) {
        User actor = actorId == null ? null : userRepository.findById(actorId).orElse(null);
        if (actor == null || !actor.isActive() || (actor.getRole() != Role.ADMIN && actor.getRole() != Role.ROOT)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }

    /** 최근 7일의 시작: ChartStatsService.sinceUtc와 같은 정의(Asia/Seoul 달력으로 오늘 포함 7일 전의 0시를 UTC로). 테스트가 두 값이 같은지 본다. */
    LocalDateTime sinceUtc() {
        LocalDate todaySeoul = LocalDate.now(clock.withZone(SEOUL));
        return todaySeoul.minusDays(ChartStatsService.RECENT_DAYS - 1L).atStartOfDay(SEOUL).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
    }
}
