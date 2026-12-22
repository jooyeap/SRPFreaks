package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.dto.ChartStatsResponse.BandSummary;
import com.srpfreaks.backend.dto.ChartStatsResponse.Bins;
import com.srpfreaks.backend.dto.ChartStatsResponse.ChartBands;
import com.srpfreaks.backend.dto.ChartStatsResponse.ScatterPoint;
import com.srpfreaks.backend.dto.ChartStatsResponse.Chart;
import com.srpfreaks.backend.dto.ChartStatsResponse.ChartDetail;
import com.srpfreaks.backend.dto.ChartStatsResponse.LevelPeers;
import com.srpfreaks.backend.dto.ChartStatsResponse.DeviationRow;
import com.srpfreaks.backend.dto.ChartStatsResponse.DistCell;
import com.srpfreaks.backend.dto.ChartStatsResponse.DistFolder;
import com.srpfreaks.backend.dto.ChartStatsResponse.DistUser;
import com.srpfreaks.backend.dto.ChartStatsResponse.FolderDistributionPage;
import com.srpfreaks.backend.dto.ChartStatsResponse.FolderRecord;
import com.srpfreaks.backend.dto.ChartStatsResponse.FolderRow;
import com.srpfreaks.backend.dto.ChartStatsResponse.FolderUserRecords;
import com.srpfreaks.backend.dto.ChartStatsResponse.Meta;
import com.srpfreaks.backend.dto.ChartStatsResponse.Page;
import com.srpfreaks.backend.dto.ChartStatsResponse.PlayerRow;
import com.srpfreaks.backend.dto.ChartStatsResponse.PopularityRow;
import com.srpfreaks.backend.dto.ChartStatsResponse.Summary;
import com.srpfreaks.backend.dto.ChartStatsResponse.UndecidedRow;
import com.srpfreaks.backend.dto.SkillResponse.PlayerTierResponse;
import com.srpfreaks.backend.entity.AchievementStage;
import com.srpfreaks.backend.entity.DifficultyType;
import com.srpfreaks.backend.entity.InstrumentPart;
import com.srpfreaks.backend.entity.NoteOption;
import com.srpfreaks.backend.entity.PatternType;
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
import com.srpfreaks.backend.service.ChartStatsCalculator.ChartAvg;
import com.srpfreaks.backend.service.ChartStatsCalculator.CompareChart;
import com.srpfreaks.backend.service.ChartStatsCalculator.FolderCompare;
import com.srpfreaks.backend.service.ChartStatsCalculator.LevelPeerStats;
import com.srpfreaks.backend.service.ChartStatsCalculator.Quartiles;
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
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;

/**
 * 서열표 분석(D77): 관리자가 플레이어 기록을 근거로 서열표를 조정하도록 곡별 숫자를 보여 준다. 읽기 전용이고 아무것도 저장하지 않는다(감사 로그도 쓰지 않는다).
 * "쉬움/어려움 후보", "역전", "적정" 같은 판정은 만들지 않는다. 숫자와 정렬만 있다. 판정은 관리자가 한다.
 *
 * 집계 대상(타협 없음): 공개(profile_public) + ACTIVE 유저의 SRN+ 기록만. 비공개 유저는 어떤 목록·인원·평균에도 읽히지 않는다(ChartStatsMapper의 한 조각).
 * 유저가 한 채보에 여러 번 저장해도 평균에는 그 유저의 최고 달성률 1개만 들어간다. 계산 정의는 {@link ChartStatsCalculator}에 있다.
 *
 * 권한: 컨트롤러의 @PreAuthorize와 주소 규칙(/api/v1/admin/**)에 더해 여기서도 한 번 더 확인한다(토큰의 역할이 아니라 DB의 현재 역할·상태).
 * 그래서 역할이 막 내려갔거나 차단된 계정은 토큰이 남아 있어도 읽을 수 없다.
 *
 * 성능: 채보가 수백 개라서 채보별 집계를 한 번 읽고 폴더 평균·정렬·페이지는 메모리에서 한다. 유저별 총점·티어는 후보 쿼리 한 번(SkillService.ratedBatch)이라
 * 유저 수와 상관없이 쿼리 수가 같다(N+1 없음).
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class ChartStatsService {

    public static final int DEFAULT_PAGE_SIZE = 20;
    public static final int MAX_PAGE_SIZE = 100;
    /** "최근 7일 증가분"의 기간(일). 오늘을 포함한 달력 7일(Asia/Seoul)이다. */
    public static final int RECENT_DAYS = 7;
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    /** 허용하는 정렬 값(화이트리스트). 이 밖의 값은 400이다. */
    public static final Set<String> DEVIATION_SORTS = Set.of("deviation", "avg", "players");
    public static final Set<String> POPULARITY_RANGES = Set.of("all", "7d");
    public static final Set<String> PLAYER_SORTS = Set.of("rate", "score", "plays");
    /** 폴더 기록 상세의 묶음 단위(0.1 = 폴더 하나, 0.5 = 0.5 단위 묶음). 화면의 폴더 단위 칩과 같다. */
    public static final Set<String> FOLDER_UNITS = Set.of("0.1", "0.5");

    private final UserRepository userRepository;
    private final ChartStatsMapper statsMapper;
    private final SkillService skillService;
    private final DifficultyTableRepository difficultyTableRepository;
    private final PlayerTierRepository playerTierRepository;
    private final Clock clock;

    // ---- 목록 --------------------------------------------------------------------------------------

    /**
     * 편차 목록: 레이팅 후보 채보(D121). 편차 = 곡 평균 - 폴더 평균.
     * 곡 평균과 폴더 평균이 같은 모집단이 되도록 findDeviationAggregates(레이팅 후보 조건)만 쓴다. 그래서 속성이 없거나 '레이팅 제외'인 채보, 레이팅 반영이 꺼진 채보는
     * 이 목록에 나오지 않는다(미정·인기 목록은 findChartAggregates 그대로라 영향이 없다).
     * basis = 폴더 평균을 낼 비교 채보를 어떻게 고르나(all/pattern/part, {@link CompareBasis}). 밖의 값은 400.
     * 정렬 deviation = 편차의 절대값이 큰 순(폴더 평균에서 많이 벗어난 순, 부호는 화면에 +/-로 나온다), avg = 평균 높은 순, players = 플레이어 많은 순.
     * 표본 부족(값이 null)은 deviation·avg 정렬에서 맨 아래로 간다. 같으면 플레이어 수 → 채보 id 순이라 순서가 요청마다 바뀌지 않는다.
     */
    public Page<DeviationRow> deviation(Long actorId, String sort, String basis, int page, int size) {
        requireAdmin(actorId);
        String key = sort == null || sort.isBlank() ? "deviation" : sort;
        requireAllowed(key, DEVIATION_SORTS);
        CompareBasis compareBasis = CompareBasis.parse(basis);   // DB를 읽기 전에 화이트리스트로 거른다
        DeviationLoaded loaded = loadDeviation();
        List<DeviationRow> rows = new ArrayList<>();
        for (DeviationAggregateRow row : loaded.rows()) {
            BigDecimal avg = ChartStatsCalculator.average(row.sumRate(), row.players());
            FolderCompare folder = ChartStatsCalculator.folderCompare(row.songDifficultyId(), row.part(), row.pattern(), compareBasis, loaded.folder(row.tier()));
            BigDecimal deviation = ChartStatsCalculator.deviation(avg, folder.avg());
            BigDecimal songSe = ChartStatsCalculator.songSe(row.sumRate(), row.sumSqRate(), row.players());
            rows.add(new DeviationRow(chart(row), row.players(), row.records(), ChartStatsCalculator.display(avg),
                    ChartStatsCalculator.display(folder.avg()), ChartStatsCalculator.display(deviation),
                    folder.avg() == null ? 0 : folder.compareCharts(), folder.compareCharts(), compareBasis.key(),
                    ChartStatsCalculator.display(songSe), ChartStatsCalculator.display(folder.se()),
                    ChartStatsCalculator.display(ChartStatsCalculator.deviationSe(songSe, folder.se()))));
        }
        Comparator<DeviationRow> byPlayers = Comparator.comparingInt(DeviationRow::players).reversed()
                .thenComparing(r -> r.chart().songDifficultyId());
        Comparator<DeviationRow> order = switch (key) {
            case "avg" -> Comparator.comparing(DeviationRow::avgRate, Comparator.nullsLast(Comparator.reverseOrder())).thenComparing(byPlayers);
            case "players" -> Comparator.comparingInt(DeviationRow::players).reversed()
                    .thenComparing(Comparator.comparingLong(DeviationRow::records).reversed())
                    .thenComparing(r -> r.chart().songDifficultyId());
            default -> Comparator.comparing((DeviationRow r) -> r.deviation() == null ? null : r.deviation().abs(),
                    Comparator.nullsLast(Comparator.reverseOrder())).thenComparing(byPlayers);
        };
        rows.sort(order);
        return page(rows, page, size, loaded.meta());
    }

    /**
     * 인기 목록. range=all은 저장 횟수 많은 순, 7d는 최근 7일에 저장된 횟수가 있는 채보만 그 증가분이 많은 순.
     * 기준 난이도가 없는(미정) 채보도 포함한다. 저장 횟수는 기록 건수, 플레이어 수는 사람 수다.
     */
    public Page<PopularityRow> popularity(Long actorId, String range, int page, int size) {
        requireAdmin(actorId);
        String key = range == null || range.isBlank() ? "all" : range;
        requireAllowed(key, POPULARITY_RANGES);
        Loaded loaded = load();
        List<PopularityRow> rows = loaded.rows().stream()
                .filter(r -> key.equals("all") || r.recentRecords() > 0)
                .map(r -> new PopularityRow(chart(r), r.records(), r.players(), r.recentRecords()))
                .sorted(key.equals("all")
                        ? Comparator.comparingLong(PopularityRow::records).reversed()
                                .thenComparing(Comparator.comparingInt(PopularityRow::players).reversed())
                                .thenComparing(r -> r.chart().songDifficultyId())
                        : Comparator.comparingLong(PopularityRow::recentRecords).reversed()
                                .thenComparing(Comparator.comparingLong(PopularityRow::records).reversed())
                                .thenComparing(r -> r.chart().songDifficultyId()))
                .toList();
        return page(rows, page, size, loaded.meta());
    }

    /** 폴더 곡선: 기준 난이도 오름차순. 표본 부족 폴더(평균 null)는 증감 계산에서 건너뛴다. */
    public Page<FolderRow> folders(Long actorId, int page, int size) {
        requireAdmin(actorId);
        Loaded loaded = load();
        Map<BigDecimal, Integer> counts = new TreeMap<>();
        if (loaded.tableId() != null) {
            for (FolderChartCountRow row : statsMapper.findFolderChartCounts(loaded.tableId())) {
                counts.put(row.tier().setScale(1, RoundingMode.HALF_UP), row.chartCount());
            }
        }
        List<ChartAvg> charts = loaded.avgs().stream().filter(c -> c.tier() != null).toList();
        List<FolderRow> rows = ChartStatsCalculator.folderCurve(counts, charts).stream()
                .map(f -> new FolderRow(f.tier(), f.chartCount(), f.sampledCharts(), ChartStatsCalculator.display(f.avg()),
                        ChartStatsCalculator.display(f.delta())))
                .toList();
        return page(rows, page, size, loaded.meta());
    }

    /**
     * 폴더 분포(D88): 기준 난이도 폴더(0.1 단위)마다 공개 유저 한 명당 한 칸(채보 수, 최고 달성률 합). 점 하나 = 한 유저의 한 폴더 평균이다.
     * 레이팅에 계산되는 기록만 센다(기준 난이도·속성이 있고 레이팅 제외가 아닌 채보). 유저 색은 현재 레이팅 티어(후보 쿼리 한 번, ratedBatch)로 정해
     * 유저 수와 상관없이 쿼리 수가 같다. 표본 부족(폴더 유저 minPlayers명 미만) 판단은 화면이 한다: 0.5 단위로 묶으면 칸이 합쳐지므로 묶은 뒤에 세야 한다.
     * 폴더 단위로 페이지를 자른다(폴더 오름차순). 판정은 하지 않는다.
     */
    public FolderDistributionPage folderDistribution(Long actorId, int page, int size) {
        requireAdmin(actorId);
        Loaded loaded = load();
        List<FolderUserRow> rows = loaded.tableId() == null ? List.of()
                : statsMapper.findFolderUserAverages(loaded.noteOption(), loaded.tableId(), PatternType.EXCLUDED.getLabel(), loaded.since());
        Map<BigDecimal, List<DistCell>> byTier = new TreeMap<>();
        for (FolderUserRow row : rows) {
            byTier.computeIfAbsent(row.tier().setScale(1, RoundingMode.HALF_UP), k -> new ArrayList<>())
                    .add(new DistCell(row.userId(), row.chartCount(), row.sumRate(),
                            row.lastRecordedAt() == null ? null : row.lastRecordedAt().toInstant(ZoneOffset.UTC)));
        }
        byTier.values().forEach(cells -> cells.sort(Comparator.comparing(DistCell::userId)));
        List<DistFolder> folders = byTier.entrySet().stream().map(e -> new DistFolder(e.getKey(), List.copyOf(e.getValue()))).toList();

        int pageSize = pageSize(size);
        int pageIndex = Math.max(page, 0);
        int from = (int) Math.min((long) pageIndex * pageSize, folders.size());
        List<DistFolder> content = folders.subList(from, Math.min(from + pageSize, folders.size()));
        List<Long> userIds = content.stream().flatMap(f -> f.cells().stream()).map(DistCell::userId).distinct().sorted().toList();
        Map<Long, String> nicknames = rows.stream().collect(Collectors.toMap(FolderUserRow::userId, FolderUserRow::nickname, (a, b) -> a));
        Map<Long, SkillService.RatedSkill> rated = ratedFor(userIds);
        List<DistUser> users = userIds.stream().map(id -> {
            SkillService.RatedSkill skill = rated.get(id);
            PlayerTierResponse tier = skill == null || skill.skill() == null ? null : skill.skill().tier();
            return new DistUser(id, nicknames.get(id), tier, totalOf(skill));
        }).toList();
        int totalPages = (folders.size() + pageSize - 1) / pageSize;
        return new FolderDistributionPage(List.copyOf(content), pageIndex, pageSize, folders.size(), totalPages, users, loaded.meta());
    }

    /**
     * 폴더 분포 상세(D97): "이 평균에 어떤 곡이 들어갔나". 한 공개 유저가 기준 난이도 폴더(unit 0.1이면 그 폴더 하나, 0.5이면 folder ~ folder+0.4 묶음)에서
     * 기록한 채보와 평균 계산 근거(합계 ÷ 곡 수)를 돌려준다. 화면의 폴더 줄·점과 같은 묶음 규칙이라 평균이 똑같이 나온다.
     * 평균에 들어간 채보(counted)는 findFolderUserAverages와 같은 조건이고, 같은 폴더의 평균에서 빠진 기록(레이팅 제외 등)은 counted=false로 따로 표시한다.
     * 합계·곡 수는 모든 채보로 계산하고 content만 쪽으로 자른다. 정렬: 평균에 든 채보 먼저, 달성률 높은 순, 곡명, 채보 id(요청마다 순서가 바뀌지 않게).
     * 공개(profile_public)·ACTIVE가 아닌 유저는 없는 유저와 똑같이 404다(존재 여부 비노출). 읽기 전용이라 감사 로그는 쓰지 않는다.
     * folder·unit은 화이트리스트/범위 검사 후에만 SQL 바인딩(#{})으로 쓴다.
     */
    public FolderUserRecords folderUserRecords(Long actorId, BigDecimal folder, String unit, Long userId, int page, int size) {
        requireAdmin(actorId);
        String unitKey = unit == null || unit.isBlank() ? "0.1" : unit;
        requireAllowed(unitKey, FOLDER_UNITS);
        BigDecimal from = requireFolder(folder);
        BigDecimal to = unitKey.equals("0.5") ? from.add(new BigDecimal("0.4")) : from;
        String nickname = statsMapper.findPublicNickname(userId);
        if (nickname == null) {
            throw new ApiException(ErrorCode.NOT_FOUND);
        }
        Loaded loaded = load();
        // 정렬하려고 항상 바꿀 수 있는 목록으로 복사한다(mapper가 돌려주는 목록·List.of()는 바꿀 수 없을 수 있다)
        List<FolderRecordRow> rows = new ArrayList<>(loaded.tableId() == null ? List.<FolderRecordRow>of()
                : statsMapper.findFolderUserRecords(loaded.noteOption(), loaded.tableId(), PatternType.EXCLUDED.getLabel(), userId, from, to));
        rows.sort(Comparator.comparing(FolderRecordRow::counted).reversed()
                .thenComparing(FolderRecordRow::bestRate, Comparator.reverseOrder())
                .thenComparing(FolderRecordRow::title)
                .thenComparing(FolderRecordRow::songDifficultyId));
        List<FolderRecordRow> counted = rows.stream().filter(FolderRecordRow::counted).toList();
        BigDecimal sum = counted.stream().map(FolderRecordRow::bestRate).reduce(BigDecimal.ZERO, BigDecimal::add).setScale(2, RoundingMode.HALF_UP);
        BigDecimal avg = counted.isEmpty() ? null : sum.divide(BigDecimal.valueOf(counted.size()), 2, RoundingMode.HALF_UP);

        int pageSize = pageSize(size);
        int pageIndex = Math.max(page, 0);
        int fromIndex = (int) Math.min((long) pageIndex * pageSize, rows.size());
        List<FolderRecord> content = rows.subList(fromIndex, Math.min(fromIndex + pageSize, rows.size())).stream().map(r -> new FolderRecord(
                new Chart(r.songDifficultyId(), r.songId(), r.title(), InstrumentPart.valueOf(r.part()), DifficultyType.valueOf(r.difficulty()), r.level(), r.tier()),
                r.bestRate().setScale(2, RoundingMode.HALF_UP), r.fullCombo(), AchievementStage.of(r.bestRate(), r.fullCombo()),
                r.lastSavedAt() == null ? null : r.lastSavedAt().toInstant(ZoneOffset.UTC), r.counted())).toList();
        int totalPages = (rows.size() + pageSize - 1) / pageSize;
        return new FolderUserRecords(userId, nickname, from, to, counted.size(), sum, avg, rows.size() - counted.size(), content,
                pageIndex, pageSize, rows.size(), totalPages);
    }

    /** 미정 목록: 서열표 기준 난이도가 없는데 공개 유저 기록이 있는 채보. 저장 횟수 많은 순. */
    public Page<UndecidedRow> undecided(Long actorId, int page, int size) {
        requireAdmin(actorId);
        Loaded loaded = load();
        List<UndecidedRow> rows = loaded.rows().stream()
                .filter(r -> r.tier() == null)
                .map(r -> new UndecidedRow(chart(r), r.records(), r.players()))
                .sorted(Comparator.comparingLong(UndecidedRow::records).reversed()
                        .thenComparing(Comparator.comparingInt(UndecidedRow::players).reversed())
                        .thenComparing(r -> r.chart().songDifficultyId()))
                .toList();
        return page(rows, page, size, loaded.meta());
    }

    // ---- 채보 하나 -----------------------------------------------------------------------------------

    /** 채보 요약: 인원·기록 수·평균·중앙값·폴더 평균·편차. 곡 상세의 관리자 카드와 유저별 상세 화면이 같이 쓴다. 없거나 삭제된 채보는 404. */
    public Summary summary(Long actorId, Long songDifficultyId) {
        requireAdmin(actorId);
        // 폴더 평균·편차는 편차 목록과 같은 모집단(레이팅 후보, D121)·같은 기준(basis=all)으로 낸다. 목록과 요약의 숫자가 어긋나지 않게 한 곳의 정의를 쓴다.
        DeviationLoaded loaded = loadDeviation();
        ChartInfoRow info = statsMapper.findChartInfo(songDifficultyId, loaded.tableId());
        if (info == null) {
            throw new ApiException(ErrorCode.NOT_FOUND);
        }
        List<ChartPlayerRow> players = statsMapper.findPlayerRows(loaded.noteOption(), songDifficultyId, loaded.since());
        List<BigDecimal> rates = players.stream().map(ChartPlayerRow::bestRate).toList();
        BigDecimal sum = rates.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal avg = ChartStatsCalculator.average(sum, players.size());
        BigDecimal median = ChartStatsCalculator.median(rates);
        BigDecimal folderAvg = null;
        int sample = 0;
        if (info.tier() != null) {
            FolderCompare folder = ChartStatsCalculator.folderCompare(songDifficultyId, null, null, CompareBasis.ALL, loaded.folder(info.tier()));
            folderAvg = folder.avg();
            sample = folderAvg == null ? 0 : folder.compareCharts();
        }
        // 이 채보 자신이 레이팅 후보(편차 목록에 나오는 채보)일 때만 편차를 낸다: 후보가 아닌 채보의 평균(모든 기록)과 후보 폴더 평균을 빼면 서로 다른 모집단 비교가 된다.
        boolean candidate = loaded.rows().stream().anyMatch(r -> r.songDifficultyId().equals(songDifficultyId));
        BigDecimal deviation = candidate ? ChartStatsCalculator.deviation(avg, folderAvg) : null;
        long records = players.stream().mapToLong(ChartPlayerRow::playCount).sum();
        return new Summary(chart(info), players.size(), records, ChartStatsCalculator.display(avg), ChartStatsCalculator.display(median),
                ChartStatsCalculator.display(folderAvg), ChartStatsCalculator.display(deviation), sample, loaded.meta());
    }

    /**
     * 곡 상세(D123, 시안 ③④⑥): 요약에 사분위·구간 개수·±SE·미정 곡의 같은 레벨 확정 채보 요약을 더한다. 없거나 삭제된 채보는 404.
     * basis(D121) = 폴더 평균을 낼 비교 채보(all/pattern/part), 밖의 값은 400(DB를 읽기 전에 거른다).
     * 폴더 평균·편차는 요약(summary)·편차 목록과 같은 모집단(레이팅 후보)이고, 이 채보 자신이 후보가 아니면 편차는 null이다.
     * 곡 SE는 유저별 최고 달성률의 합·제곱합으로 낸다(목록과 같은 {@link ChartStatsCalculator#songSe}). 개별 유저 값은 응답에 넣지 않고 개수·요약 숫자만 내보낸다.
     * 미정 곡(기준 난이도 없음)은 폴더·편차 대신 levelPeers(같은 레벨 서열표 확정 채보의 개수·최소·중앙·최대)를 낸다. 추천값·평균 환산은 하지 않는다.
     */
    public ChartDetail detail(Long actorId, Long songDifficultyId, String basis) {
        requireAdmin(actorId);
        CompareBasis compareBasis = CompareBasis.parse(basis);
        DeviationLoaded loaded = loadDeviation();
        ChartInfoRow info = statsMapper.findChartInfo(songDifficultyId, loaded.tableId());
        if (info == null) {
            throw new ApiException(ErrorCode.NOT_FOUND);
        }
        List<ChartPlayerRow> players = statsMapper.findPlayerRows(loaded.noteOption(), songDifficultyId, loaded.since());
        List<BigDecimal> rates = players.stream().map(ChartPlayerRow::bestRate).toList();
        BigDecimal sum = rates.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal sumSq = rates.stream().map(r -> r.multiply(r)).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal avg = ChartStatsCalculator.average(sum, players.size());
        BigDecimal median = ChartStatsCalculator.median(rates);
        BigDecimal songSe = ChartStatsCalculator.songSe(sum, sumSq, players.size());
        Quartiles quartiles = ChartStatsCalculator.quartiles(rates);
        int[] counts = ChartStatsCalculator.binCounts(rates);
        Bins bins = counts == null ? null : new Bins(counts[0], counts[1], counts[2], counts[3], counts[4]);

        DeviationAggregateRow self = loaded.rows().stream().filter(r -> r.songDifficultyId().equals(songDifficultyId)).findFirst().orElse(null);
        String pattern = self == null ? null : self.pattern();
        FolderCompare folder = new FolderCompare(0, null, null);
        LevelPeers levelPeers = null;
        if (info.tier() != null) {
            folder = ChartStatsCalculator.folderCompare(songDifficultyId, info.part(), pattern, compareBasis, loaded.folder(info.tier()));
        } else if (loaded.tableId() != null) {
            LevelPeerStats peers = ChartStatsCalculator.levelPeers(statsMapper.findLevelPeerTiers(loaded.tableId(), info.level(), songDifficultyId));
            levelPeers = peers == null ? null : new LevelPeers(peers.count(), peers.min(), peers.median(), peers.max());
        }
        BigDecimal deviation = self != null ? ChartStatsCalculator.deviation(avg, folder.avg()) : null;
        BigDecimal deviationSe = self != null ? ChartStatsCalculator.deviationSe(songSe, folder.se()) : null;
        long records = players.stream().mapToLong(ChartPlayerRow::playCount).sum();
        return new ChartDetail(chart(info), pattern, players.size(), records, ChartStatsCalculator.display(avg), ChartStatsCalculator.display(median),
                quartiles == null ? null : ChartStatsCalculator.display(quartiles.q1()), quartiles == null ? null : ChartStatsCalculator.display(quartiles.q3()),
                ChartStatsCalculator.display(folder.avg()), ChartStatsCalculator.display(deviation), folder.avg() == null ? 0 : folder.compareCharts(),
                folder.compareCharts(), compareBasis.key(), ChartStatsCalculator.display(songSe), ChartStatsCalculator.display(folder.se()),
                ChartStatsCalculator.display(deviationSe), bins, levelPeers, players.size() < ChartStatsListService.LOW_SAMPLE_PLAYERS, loaded.meta());
    }

    /**
     * 채보별 공개 유저 목록. 정렬: rate = 최고 달성률 높은 순(기본), score = 레이팅 총점 높은 순, plays = 이 곡 저장 횟수 많은 순. 같으면 user_id 순.
     * 총점·티어는 후보 쿼리 한 번(ratedBatch)으로 구한다: 총점 정렬이면 이 채보의 공개 유저 전원, 아니면 이번 페이지의 유저만.
     */
    public Page<PlayerRow> players(Long actorId, Long songDifficultyId, String sort, int page, int size) {
        return players(actorId, songDifficultyId, sort, null, page, size);
    }

    /** bin만 주는 호출(D123). band는 비운다. */
    public Page<PlayerRow> players(Long actorId, Long songDifficultyId, String sort, String bin, int page, int size) {
        return players(actorId, songDifficultyId, sort, bin, null, page, size);
    }

    /**
     * 위와 같고, bin(D123) = lt80|s|sp|ss|max 중 하나면 그 달성률 구간(히스토그램 막대)의 플레이어만 낸다. 비우면 전체, 밖의 값은 400이다.
     * band(D124) = low|mid|high 중 하나면 그 레이팅 점수 합계 구간의 플레이어만 낸다(PlayerBand, 비우면 전체, 밖의 값은 400). bin과 band를 같이 주면 교집합이다.
     * 응답의 개인 필드는 구간을 걸러도 그대로(닉네임·티어·총점·최고 달성률·횟수·마지막 플레이)이고 이메일·역할·Google ID는 없다.
     */
    public Page<PlayerRow> players(Long actorId, Long songDifficultyId, String sort, String bin, String band, int page, int size) {
        requireAdmin(actorId);
        String key = sort == null || sort.isBlank() ? "rate" : sort;
        requireAllowed(key, PLAYER_SORTS);
        RateBin binFilter = bin == null || bin.isBlank() ? null : RateBin.parse(bin);
        PlayerBand bandFilter = band == null || band.isBlank() ? null : PlayerBand.parse(band);
        Loaded loaded = load();
        if (statsMapper.findChartInfo(songDifficultyId, loaded.tableId()) == null) {
            throw new ApiException(ErrorCode.NOT_FOUND);
        }
        List<ChartPlayerRow> all = new ArrayList<>(statsMapper.findPlayerRows(loaded.noteOption(), songDifficultyId, loaded.since()));
        if (binFilter != null) {
            all.removeIf(r -> RateBin.of(r.bestRate()) != binFilter);   // 구간은 서버가 같은 규칙(RateBin)으로 거른다: 화면이 경계를 다시 계산하지 않는다
        }
        Map<Long, SkillService.RatedSkill> rated = new HashMap<>();
        if (bandFilter != null) {
            // 총점을 알아야 거를 수 있으므로 (bin으로 줄인) 전원의 총점을 후보 쿼리 한 번(ratedBatch)으로 구해 둔다. 아래 총점 정렬도 같은 맵을 쓴다(쿼리 한 번).
            rated.putAll(ratedFor(all.stream().map(ChartPlayerRow::userId).toList()));
            PlayerBand.Bounds bounds = PlayerBand.boundsOf(playerTierRepository.findAllByOrderBySortOrderAsc());
            all.removeIf(r -> bounds.of(totalOf(rated.get(r.userId()))) != bandFilter);
        }
        int pageSize = pageSize(size);
        int pageIndex = Math.max(page, 0);
        Comparator<ChartPlayerRow> byUser = Comparator.comparing(ChartPlayerRow::userId);
        if (key.equals("score")) {
            if (bandFilter == null) {
                rated.putAll(ratedFor(all.stream().map(ChartPlayerRow::userId).toList()));
            }
            all.sort(Comparator.comparing((ChartPlayerRow r) -> totalOf(rated.get(r.userId()))).reversed().thenComparing(byUser));
        } else if (key.equals("plays")) {
            all.sort(Comparator.comparingLong(ChartPlayerRow::playCount).reversed().thenComparing(byUser));
        } else {
            all.sort(Comparator.comparing(ChartPlayerRow::bestRate).reversed().thenComparing(byUser));
        }
        int from = (int) Math.min((long) pageIndex * pageSize, all.size());
        List<ChartPlayerRow> pageRows = all.subList(from, Math.min(from + pageSize, all.size()));
        if (!key.equals("score") && bandFilter == null) {   // band를 줬으면 전원의 총점을 이미 읽었다
            rated.putAll(ratedFor(pageRows.stream().map(ChartPlayerRow::userId).toList()));
        }
        List<PlayerRow> content = pageRows.stream().map(r -> {
            SkillService.RatedSkill skill = rated.get(r.userId());
            PlayerTierResponse tier = skill == null || skill.skill() == null ? null : skill.skill().tier();
            return new PlayerRow(r.userId(), r.nickname(), tier, totalOf(skill), r.bestRate().setScale(2, RoundingMode.HALF_UP),
                    r.playCount(), r.lastPlayedAt() == null ? null : r.lastPlayedAt().toInstant(ZoneOffset.UTC));
        }).toList();
        int totalPages = (all.size() + pageSize - 1) / pageSize;
        return new Page<>(content, pageIndex, pageSize, all.size(), totalPages, loaded.meta());
    }

    /**
     * 곡 상세의 플레이어 구간별 요약(D124, 시안 ⑨). 구간 = 레이팅 점수 합계(PlayerBand: 저·중·고). 없거나 삭제된 채보는 404.
     * 모집단은 D77과 같다: 공개 + ACTIVE 유저의 SRN+ 기록, 유저별 최고 달성률 1개(findPlayerRows 재사용). 총점은 후보 쿼리 한 번(ratedBatch)으로 구해서
     * 유저 수와 상관없이 쿼리 수가 같다(N+1 없음, 새 점수 계산을 만들지 않는다).
     * 구간 인원이 3명 미만이면 평균·중앙값은 null(신뢰도 기준, 개인 보호가 아니다: 운영자는 이미 채보별 유저 목록으로 개인별 값을 본다).
     * points는 플레이어가 18명 이상일 때만 (총점, 최고 달성률) 쌍을 낸다. 닉네임·유저 id·티어 이름은 넣지 않고, 순서도 유저 id와 무관하게 값으로 정렬해
     * 응답 순서로 누구인지 짐작할 수 없게 한다. 구간을 골라 거른 목록의 평균·SE는 새로 계산해 내보내지 않는다(이 응답은 늘 곡 전체 기준 한 번뿐).
     */
    public ChartBands bands(Long actorId, Long songDifficultyId) {
        requireAdmin(actorId);
        Base base = base();
        if (statsMapper.findChartInfo(songDifficultyId, base.tableId()) == null) {
            throw new ApiException(ErrorCode.NOT_FOUND);
        }
        List<ChartPlayerRow> players = statsMapper.findPlayerRows(base.noteOption(), songDifficultyId, base.since());
        Map<Long, SkillService.RatedSkill> rated = ratedFor(players.stream().map(ChartPlayerRow::userId).toList());
        PlayerBand.Bounds bounds = PlayerBand.boundsOf(playerTierRepository.findAllByOrderBySortOrderAsc());

        Map<PlayerBand, List<BigDecimal>> ratesByBand = new EnumMap<>(PlayerBand.class);
        for (PlayerBand band : PlayerBand.values()) {
            ratesByBand.put(band, new ArrayList<>());
        }
        List<ScatterPoint> points = new ArrayList<>();
        for (ChartPlayerRow row : players) {
            BigDecimal total = totalOf(rated.get(row.userId()));
            ratesByBand.get(bounds.of(total)).add(row.bestRate());
            points.add(new ScatterPoint(total.setScale(2, RoundingMode.HALF_UP), row.bestRate().setScale(2, RoundingMode.HALF_UP)));
        }
        List<BandSummary> summaries = new ArrayList<>();
        for (PlayerBand band : PlayerBand.values()) {
            List<BigDecimal> rates = ratesByBand.get(band);
            BigDecimal sum = rates.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
            // 3명 미만이면 평균·중앙값처럼 최저·최고도 숨긴다(표본이 적어 막대가 한두 사람에게 끌려가는 것을 막는 같은 신뢰도 기준)
            boolean enough = rates.size() >= ChartStatsCalculator.MIN_PLAYERS;
            summaries.add(new BandSummary(band.key(), rates.size(), ChartStatsCalculator.display(ChartStatsCalculator.average(sum, rates.size())),
                    ChartStatsCalculator.display(ChartStatsCalculator.median(rates)),
                    enough ? rates.stream().min(Comparator.naturalOrder()).map(ChartStatsCalculator::display).orElse(null) : null,
                    enough ? rates.stream().max(Comparator.naturalOrder()).map(ChartStatsCalculator::display).orElse(null) : null));
        }
        points.sort(Comparator.comparing(ScatterPoint::score).thenComparing(ScatterPoint::rate));
        return new ChartBands(players.size(), ChartStatsCalculator.MIN_SCATTER_PLAYERS, summaries,
                players.size() >= ChartStatsCalculator.MIN_SCATTER_PLAYERS ? points : null);
    }

    // ---- 내부 ------------------------------------------------------------------------------------

    /** 한 요청 동안 쓰는 읽기 결과 묶음. 채보별 집계 + 폴더별 채보 평균 + 집계 기준. */
    private record Loaded(String noteOption, Long tableId, LocalDateTime since, List<ChartAggregateRow> rows, List<ChartAvg> avgs,
                          Map<BigDecimal, List<ChartAvg>> folders, Meta meta) {

        List<ChartAvg> folder(BigDecimal tier) {
            return folders.getOrDefault(tier.setScale(1, RoundingMode.HALF_UP), List.of());
        }
    }

    private Loaded load() {
        Base base = base();
        List<ChartAggregateRow> rows = statsMapper.findChartAggregates(base.noteOption(), base.tableId(), base.since());
        List<ChartAvg> avgs = rows.stream()
                .map(r -> new ChartAvg(r.songDifficultyId(), r.tier(), ChartStatsCalculator.average(r.sumRate(), r.players())))
                .toList();
        Map<BigDecimal, List<ChartAvg>> folders = avgs.stream()
                .filter(c -> c.tier() != null)
                .collect(Collectors.groupingBy(c -> c.tier().setScale(1, RoundingMode.HALF_UP)));
        return new Loaded(base.noteOption(), base.tableId(), base.since(), rows, avgs, folders, meta());
    }

    /** 기록 옵션·서열표·최근 7일 기준. 읽기 묶음 두 가지(load, loadDeviation)가 같은 기준을 쓰도록 한 곳에서 정한다. */
    private record Base(String noteOption, Long tableId, LocalDateTime since) {
    }

    private Base base() {
        // 기록 옵션과 서열표는 레이팅과 같은 설정(SRN+, D25)을 쓴다. 한 곳에서만 정한다.
        NoteOption option = skillService.ratingConfig().noteOption();
        Long tableId = difficultyTableRepository.findFirstByNoteOptionAndStatusOrderByIdAsc(option, TableStatus.ACTIVE)
                .map(t -> t.getId()).orElse(null);
        return new Base(option.name(), tableId, sinceUtc());
    }

    private Meta meta() {
        return new Meta(statsMapper.countPublicUsers(), ChartStatsCalculator.MIN_PLAYERS, ChartStatsCalculator.MIN_FOLDER_CHARTS, RECENT_DAYS, Instant.now(clock));
    }

    /** 편차(D121) 전용 읽기 묶음: 레이팅 후보 채보의 집계 + 폴더별 비교 채보(파트·속성 포함). 서열표가 없으면 비어 있다. */
    private record DeviationLoaded(String noteOption, Long tableId, LocalDateTime since, List<DeviationAggregateRow> rows,
                                   Map<BigDecimal, List<CompareChart>> folders, Meta meta) {

        List<CompareChart> folder(BigDecimal tier) {
            return folders.getOrDefault(tier.setScale(1, RoundingMode.HALF_UP), List.of());
        }
    }

    private DeviationLoaded loadDeviation() {
        Base base = base();
        List<DeviationAggregateRow> rows = base.tableId() == null ? List.of()
                : statsMapper.findDeviationAggregates(base.noteOption(), base.tableId(), PatternType.EXCLUDED.getLabel(), base.since());
        Map<BigDecimal, List<CompareChart>> folders = rows.stream()
                .map(r -> new CompareChart(r.songDifficultyId(), r.tier(), r.part(), r.pattern(), ChartStatsCalculator.average(r.sumRate(), r.players())))
                .collect(Collectors.groupingBy(c -> c.tier().setScale(1, RoundingMode.HALF_UP)));
        return new DeviationLoaded(base.noteOption(), base.tableId(), base.since(), rows, folders, meta());
    }

    /** 최근 7일의 시작: Asia/Seoul 달력으로 오늘 포함 7일 전(= 6일 전)의 0시를 UTC 시각으로 바꾼 값. created_at은 UTC로 저장돼 있다. */
    LocalDateTime sinceUtc() {
        LocalDate todaySeoul = LocalDate.now(clock.withZone(SEOUL));
        return todaySeoul.minusDays(RECENT_DAYS - 1L).atStartOfDay(SEOUL).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
    }

    /**
     * 유저별 총점·티어를 후보 쿼리 한 번으로 구한다. 유저가 한 명도 없으면(공개 유저가 기록한 적 없는 채보) 아무것도 부르지 않고 빈 결과를 돌려준다.
     * (SkillService.ratedBatch도 빈 목록이면 쿼리 없이 돌려주지만, IN () 같은 빈 목록 SQL이 나갈 길을 여기서도 한 번 더 막는다.)
     */
    private Map<Long, SkillService.RatedSkill> ratedFor(List<Long> userIds) {
        return userIds.isEmpty() ? Map.of() : skillService.ratedBatch(userIds);
    }

    /** DB의 현재 역할·상태로 ADMIN 이상인지 확인한다. 아니면 403. */
    private void requireAdmin(Long actorId) {
        User actor = actorId == null ? null : userRepository.findById(actorId).orElse(null);
        if (actor == null || !actor.isActive() || (actor.getRole() != Role.ADMIN && actor.getRole() != Role.ROOT)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }

    /** 폴더 기준 난이도: 0.1 단위(DECIMAL(3,1))의 0 이상 값만. 소수 둘째 자리 이상이 0이 아니거나 범위 밖이면 400. 같은 값(6.00)은 6.0으로 맞춘다. */
    private static BigDecimal requireFolder(BigDecimal folder) {
        if (folder == null) {
            throw new ApiException(ErrorCode.VALIDATION_ERROR);
        }
        BigDecimal stripped = folder.stripTrailingZeros();
        if (stripped.scale() > 1 || folder.signum() < 0 || folder.compareTo(new BigDecimal("99.9")) > 0) {
            throw new ApiException(ErrorCode.VALIDATION_ERROR);
        }
        return folder.setScale(1, RoundingMode.UNNECESSARY);
    }

    private static void requireAllowed(String value, Set<String> allowed) {
        if (!allowed.contains(value)) {
            throw new ApiException(ErrorCode.VALIDATION_ERROR);
        }
    }

    private static int pageSize(int size) {
        return Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
    }

    private static <T> Page<T> page(List<T> sorted, int page, int size, Meta meta) {
        int pageSize = pageSize(size);
        int pageIndex = Math.max(page, 0);
        int from = (int) Math.min((long) pageIndex * pageSize, sorted.size());
        List<T> content = sorted.subList(from, Math.min(from + pageSize, sorted.size()));
        int totalPages = (sorted.size() + pageSize - 1) / pageSize;
        return new Page<>(List.copyOf(content), pageIndex, pageSize, sorted.size(), totalPages, meta);
    }

    private static BigDecimal totalOf(SkillService.RatedSkill rated) {
        return rated == null || rated.skill() == null ? BigDecimal.ZERO : rated.skill().totalScore();
    }

    private static Chart chart(ChartAggregateRow r) {
        return new Chart(r.songDifficultyId(), r.songId(), r.title(), InstrumentPart.valueOf(r.part()), DifficultyType.valueOf(r.difficulty()),
                r.level(), r.tier());
    }

    private static Chart chart(DeviationAggregateRow r) {
        return new Chart(r.songDifficultyId(), r.songId(), r.title(), InstrumentPart.valueOf(r.part()), DifficultyType.valueOf(r.difficulty()),
                r.level(), r.tier());
    }

    private static Chart chart(ChartInfoRow r) {
        return new Chart(r.songDifficultyId(), r.songId(), r.title(), InstrumentPart.valueOf(r.part()), DifficultyType.valueOf(r.difficulty()),
                r.level(), r.tier());
    }
}
