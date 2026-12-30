package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.VersionOrder;
import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.dto.ChartFolderListResponse;
import com.srpfreaks.backend.dto.ChartFolderResponse;
import com.srpfreaks.backend.dto.ChartRowResponse;
import com.srpfreaks.backend.dto.ChartSort;
import com.srpfreaks.backend.dto.PageResponse;
import com.srpfreaks.backend.dto.TableEntryResponse.MyRecord;
import com.srpfreaks.backend.entity.AchievementStage;
import com.srpfreaks.backend.entity.DifficultyType;
import com.srpfreaks.backend.entity.InstrumentPart;
import com.srpfreaks.backend.entity.NoteOption;
import com.srpfreaks.backend.entity.PatternType;
import com.srpfreaks.backend.entity.TableStatus;
import com.srpfreaks.backend.entity.RateBucket;
import com.srpfreaks.backend.entity.SongDifficulty;
import com.srpfreaks.backend.entity.SongTitle;
import com.srpfreaks.backend.repository.ChartPattern;
import com.srpfreaks.backend.repository.DifficultyTableEntryRepository;
import com.srpfreaks.backend.repository.DifficultyTableRepository;
import com.srpfreaks.backend.repository.OptionRecordRepository;
import com.srpfreaks.backend.repository.RecordBest;
import com.srpfreaks.backend.repository.SongDifficultyRepository;
import com.srpfreaks.backend.repository.SongRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;

/**
 * 전체 곡 목록 화면(DESIGN-UI 9장): 레벨 폴더(0.5 단위, 그 안에 0.05 단위 하위 폴더) 통계, 폴더 안 채보, 검색·필터 결과.
 * 내 기록은 SRN+ 최고 기록만 연결한다(기록은 SRN+ 하나, D25). 곡 목록은 채보 단위다(한 곡의 MAS와 EXT는 각자 폴더에 들어간다).
 *
 * 왜 서비스(Java)에서 묶는가: 채보는 수백 개(시드 669개) 규모라 전부 읽어도 가볍고(서열표 화면과 같은 판단),
 * 폴더 묶기·통계·필터를 SQL로 쓰면 오히려 읽기 어렵다. 쿼리는 채보(곡 fetch join) 1번 + 내 최고 기록 1번 + (검색할 때만) 곡 id 1번이다.
 * userId는 토큰에서만 온다. 다른 사용자의 기록은 섞이지 않는다.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class SongChartListService {

    public static final int DEFAULT_PAGE_SIZE = 20;
    public static final int MAX_PAGE_SIZE = 50;
    static final int MAX_VERSION_LENGTH = 30;   // songs.added_version 컬럼 길이

    /** 곡 목록이 보여 주는 기록의 노트 옵션. 기록은 SRN+ 하나만 받는다(D25). */
    static final NoteOption RECORD_OPTION = NoteOption.SUPER_RANDOM_PLUS;

    /** 폴더 단위. 큰 폴더는 0.50, 그 안의 하위 폴더는 0.05다. 끝값은 시작 + (단위 - 0.01)이다(9.50 ~ 9.99, 9.05 ~ 9.09). */
    static final BigDecimal FOLDER_STEP = new BigDecimal("0.50");
    static final BigDecimal SUB_FOLDER_STEP = new BigDecimal("0.05");
    private static final BigDecimal LEVEL_UNIT = new BigDecimal("0.01");   // 레벨은 소수 둘째 자리까지

    private final SongDifficultyRepository songDifficultyRepository;
    private final OptionRecordRepository optionRecordRepository;
    private final SongRepository songRepository;
    private final DifficultyTableRepository difficultyTableRepository;
    private final DifficultyTableEntryRepository difficultyTableEntryRepository;
    /** 레이팅상수는 설정(rating.*)을 읽는 계산기로만 구한다. 수식을 여기서 다시 쓰지 않는다. */
    private final SkillService skillService;

    /** 레벨 폴더 목록(필터 없음). */
    public ChartFolderListResponse folders(Long userId) {
        return folders(userId, null, null, null, null, null);
    }

    /** 속성 필터 없는 버전(곡 목록 화면). */
    public ChartFolderListResponse folders(Long userId, String q, InstrumentPart part,
                                           Collection<DifficultyType> difficulties, String version) {
        return folders(userId, q, part, difficulties, version, null);
    }

    /**
     * 레벨 폴더 목록. 검색어·파트·난이도·버전 필터가 있으면 조건에 맞는 채보만으로 폴더를 만든다
     * (폴더별 개수·칩·평균이 모두 필터 기준이고, 맞는 채보가 없는 폴더는 나오지 않는다).
     * 필터 해석은 charts()와 같은 규칙이라 폴더를 펼쳐 받는 목록(같은 필터 + folder)과 개수가 항상 맞는다.
     * 버전 목록(versions)은 선택지이므로 필터와 상관없이 전체 채보 기준이다.
     */
    public ChartFolderListResponse folders(Long userId, String q, InstrumentPart part,
                                           Collection<DifficultyType> difficulties, String version, String pattern) {
        List<SongDifficulty> all = songDifficultyRepository.findAllActiveWithSong();
        String keyword = validKeyword(q);
        String versionFilter = validVersion(version);
        PatternType patternFilter = validPattern(pattern);
        Set<Long> matchingSongIds = matchingSongIds(keyword);
        List<SongDifficulty> matched = all.stream()
                .filter(d -> matchesFilters(d, matchingSongIds, part, difficulties, versionFilter))
                .toList();
        // 속성은 서열표(SRN+ 활성 표)의 항목에 있다. 서열표에 없거나 속성이 비어 있는 채보는 속성 필터를 걸면 빠지고 전체에만 남는다.
        // 칩 개수는 속성 필터를 걸기 전(matched) 기준이라 칩을 눌러도 숫자가 바뀌지 않는다.
        Map<Long, PatternType> patterns = patternsOf();
        Map<String, Integer> patternCounts = patternCounts(matched, patterns);
        List<SongDifficulty> charts = patternFilter == null
                ? matched
                : matched.stream().filter(d -> patterns.get(d.getId()) == patternFilter).toList();
        Map<Long, RecordBest> bests = bestsOf(userId);

        // 레벨이 높은 폴더가 위
        Map<BigDecimal, List<SongDifficulty>> byFolder = new TreeMap<>(Comparator.<BigDecimal>naturalOrder().reversed());
        for (SongDifficulty d : charts) {
            byFolder.computeIfAbsent(folderLow(d.getLevel()), k -> new ArrayList<>()).add(d);
        }
        List<ChartFolderResponse> folders = byFolder.entrySet().stream()
                .map(e -> toFolderWithSubFolders(e.getKey(), e.getValue(), bests))
                .toList();

        Set<Long> songIds = new HashSet<>();
        charts.forEach(d -> songIds.add(d.getSong().getId()));
        // 출시일 최신순(표에 없는 이름은 맨 아래 이름 순). 프론트는 받은 순서 그대로 보여 준다.
        List<String> versions = VersionOrder.sorted(all.stream()
                .map(d -> d.getSong().getAddedVersion())
                .toList());
        return new ChartFolderListResponse(songIds.size(), charts.size(), versions, folders, patternCounts);
    }

    /**
     * 채보 목록(페이지). 폴더 안 펼치기(folder 지정)와 검색·필터 결과(나머지)가 같은 API다.
     * 정렬은 레벨 높은 순 -> 곡명 -> id (순서가 요청마다 바뀌지 않게 고정).
     *
     * @param q            곡명·아티스트·표기/별칭 검색어(없으면 전체)
     * @param folder       폴더 시작 레벨(예: 9.50, 하위 폴더면 9.05). folderStep의 배수가 아니면 400
     * @param folderStep   folder를 읽는 단위. null이면 0.50(큰 폴더), 0.05만 더 허용한다. 9.50이 큰 폴더인지
     *                     하위 폴더(9.50 ~ 9.54)인지 구분하려고 따로 받는다. 그 밖의 값은 400
     * @param difficulties 비어 있으면 전체
     * @param version      null/빈 값이면 전체
     */
    public PageResponse<ChartRowResponse> charts(Long userId, String q, BigDecimal folder, BigDecimal folderStep,
                                                 InstrumentPart part, Collection<DifficultyType> difficulties,
                                                 String version, int page, int size) {
        return charts(userId, q, folder, folderStep, part, difficulties, version, null, null, page, size);
    }

    /**
     * 위 목록에 달성률 구간과 정렬을 더한 버전(마이페이지 통계: 레벨 폴더 안에서 구간을 골랐을 때).
     *
     * @param rateBucket null이면 구간 필터 없음. 내 대표 기록(최고 달성률)이 속한 구간의 채보만 남긴다(UNPLAYED는 기록 없는 채보)
     * @param sort       null이면 LEVEL(기존 순서)
     */
    public PageResponse<ChartRowResponse> charts(Long userId, String q, BigDecimal folder, BigDecimal folderStep,
                                                 InstrumentPart part, Collection<DifficultyType> difficulties,
                                                 String version, RateBucket rateBucket, ChartSort sort,
                                                 int page, int size) {
        String keyword = validKeyword(q);
        String versionFilter = validVersion(version);
        // 단위는 화이트리스트(0.50 / 0.05)로만 받는다. 아무 값이나 받으면 0으로 나누기 같은 오류가 날 수 있다.
        BigDecimal step = folderStep == null ? FOLDER_STEP : folderStep;
        if (step.compareTo(FOLDER_STEP) != 0 && step.compareTo(SUB_FOLDER_STEP) != 0) {
            throw new ApiException(ErrorCode.BAD_REQUEST);
        }
        if (folder != null && (folder.signum() < 0 || folder.remainder(step).signum() != 0)) {
            throw new ApiException(ErrorCode.BAD_REQUEST);
        }

        Set<Long> matchingSongIds = matchingSongIds(keyword);

        // 내 최고 기록은 구간 필터·달성률 정렬에도 필요해서 필터 전에 한 번의 group by 쿼리로 가져온다(채보마다 쿼리하면 N+1)
        Map<Long, RecordBest> bests = bestsOf(userId);
        Comparator<SongDifficulty> byLevel = Comparator.<SongDifficulty, BigDecimal>comparing(SongDifficulty::getLevel).reversed()
                .thenComparing(d -> d.getSong().getTitle())
                .thenComparing(SongDifficulty::getId);
        Comparator<SongDifficulty> order = byLevel;
        if (sort == ChartSort.RATE_DESC || sort == ChartSort.RATE_ASC) {
            // 기록 없는 채보(null)는 오름/내림 모두 맨 뒤. 같은 달성률이면 기존 순서
            Comparator<BigDecimal> rateOrder = sort == ChartSort.RATE_DESC
                    ? Comparator.nullsLast(Comparator.<BigDecimal>reverseOrder())
                    : Comparator.nullsLast(Comparator.<BigDecimal>naturalOrder());
            order = Comparator.<SongDifficulty, BigDecimal>comparing(d -> rateOf(bests, d), rateOrder).thenComparing(byLevel);
        }

        List<SongDifficulty> filtered = songDifficultyRepository.findAllActiveWithSong().stream()
                .filter(d -> matchesFilters(d, matchingSongIds, part, difficulties, versionFilter))
                .filter(d -> folder == null || folderLow(d.getLevel(), step).compareTo(folder) == 0)
                .filter(d -> rateBucket == null || RateBucket.of(rateOf(bests, d)) == rateBucket)
                .sorted(order)
                .toList();

        int pageSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
        int pageIndex = Math.max(page, 0);
        int from = (int) Math.min((long) pageIndex * pageSize, filtered.size());
        int to = Math.min(from + pageSize, filtered.size());
        int totalPages = (filtered.size() + pageSize - 1) / pageSize;

        // 서열표 값(기준 난이도·속성)은 이 페이지의 줄에만 필요하지만 표 전체를 한 번 읽는 쿼리 1개라 N+1이 아니다.
        // 서열표가 없으면(빈 맵) 세 값이 모두 null이다.
        Map<Long, ChartPattern> info = chartInfoOf();
        RatingCalculator calculator = info.values().stream().anyMatch(c -> c.tier() != null)
                ? skillService.calculator() : null;
        List<ChartRowResponse> rows = filtered.subList(from, to).stream()
                .map(d -> {
                    ChartPattern c = info.get(d.getId());
                    BigDecimal tier = c == null ? null : c.tier();
                    BigDecimal constant = tier == null || calculator == null ? null : calculator.constant(tier);
                    return ChartRowResponse.of(d, myRecord(bests.get(d.getId())), tier, constant, c == null ? null : c.patternType());
                })
                .toList();
        return new PageResponse<>(rows, pageIndex, pageSize, filtered.size(), totalPages);
    }

    /**
     * 속성 필터 값 검증(화이트리스트). 홈 진행도 칩과 같은 다섯 가지(CHIP_PATTERNS, D134)만 받고, 그 밖의 값은
     * `레이팅 제외`라도 400이다. 비어 있으면 필터 없음(전체).
     */
    static PatternType validPattern(String pattern) {
        if (pattern == null || pattern.isBlank()) {
            return null;
        }
        for (PatternType type : CHIP_PATTERNS) {
            if (type.getLabel().equals(pattern.strip())) {
                return type;
            }
        }
        throw new ApiException(ErrorCode.BAD_REQUEST);
    }

    /** 홈 진행도 속성 칩에 쓰는 속성(표시 순서). */
    private static final List<PatternType> CHIP_PATTERNS = List.of(PatternType.SINGLE, PatternType.COMPOSITE_SINGLE,
            PatternType.COMPOUND, PatternType.DOUBLE, PatternType.TRIPLE);

    /** 레이팅이 쓰는 서열표(SRN+ 활성 표 중 id가 가장 작은 것)의 채보별 속성. 표가 없으면 빈 맵. */
    private Map<Long, PatternType> patternsOf() {
        Map<Long, PatternType> result = new HashMap<>();
        chartInfoOf().values().stream()
                .filter(row -> row.patternType() != null)
                .forEach(row -> result.put(row.songDifficultyId(), row.patternType()));
        return result;
    }

    /** 같은 서열표의 채보별 속성·기준 난이도(행 그대로). 표가 없으면 빈 맵. 속성 필터와 검색 결과 줄이 한 쿼리를 같이 쓴다. */
    private Map<Long, ChartPattern> chartInfoOf() {
        Map<Long, ChartPattern> result = new HashMap<>();
        difficultyTableRepository.findFirstByNoteOptionAndStatusOrderByIdAsc(RECORD_OPTION, TableStatus.ACTIVE)
                .ifPresent(table -> difficultyTableEntryRepository.findChartPatterns(table.getId())
                        .forEach(row -> result.put(row.songDifficultyId(), row)));
        return result;
    }

    private static Map<String, Integer> patternCounts(List<SongDifficulty> charts, Map<Long, PatternType> patterns) {
        Map<String, Integer> counts = new LinkedHashMap<>();
        CHIP_PATTERNS.forEach(type -> counts.put(type.getLabel(), 0));
        for (SongDifficulty d : charts) {
            PatternType type = patterns.get(d.getId());
            if (type != null && CHIP_PATTERNS.contains(type)) {
                counts.merge(type.getLabel(), 1, Integer::sum);
            }
        }
        return counts;
    }

    private static String validKeyword(String q) {
        String keyword = q == null ? "" : q.strip();
        if (keyword.length() > SongQueryService.MAX_KEYWORD_LENGTH) {
            throw new ApiException(ErrorCode.BAD_REQUEST);
        }
        return keyword;
    }

    private static String validVersion(String version) {
        String versionFilter = version == null || version.isBlank() ? null : version.strip();
        if (versionFilter != null && versionFilter.length() > MAX_VERSION_LENGTH) {
            throw new ApiException(ErrorCode.BAD_REQUEST);
        }
        return versionFilter;
    }

    /** 검색어에 맞는 곡 id. 검색어가 없으면 null(전체). */
    private Set<Long> matchingSongIds(String keyword) {
        return keyword.isEmpty() ? null : new HashSet<>(songRepository.searchIds(
                SongQueryService.likePattern(keyword), SongQueryService.likePattern(SongTitle.normalize(keyword))));
    }

    /** 검색어·파트·난이도·버전 필터. 폴더 목록과 채보 목록이 같은 규칙을 쓰도록 한 곳에 둔다. */
    private static boolean matchesFilters(SongDifficulty d, Set<Long> matchingSongIds, InstrumentPart part,
                                          Collection<DifficultyType> difficulties, String versionFilter) {
        return (matchingSongIds == null || matchingSongIds.contains(d.getSong().getId()))
                && (part == null || d.getInstrumentPart() == part)
                && (difficulties == null || difficulties.isEmpty() || difficulties.contains(d.getDifficultyType()))
                && (versionFilter == null || versionFilter.equals(d.getSong().getAddedVersion()));
    }

    /** 레벨이 속한 0.5 단위 폴더의 시작값. 9.49 -> 9.00, 9.50 -> 9.50, 9.99 -> 9.50. */
    static BigDecimal folderLow(BigDecimal level) {
        return folderLow(level, FOLDER_STEP);
    }

    /** 레벨이 속한 step 단위 폴더의 시작값. step 0.05면 9.07 -> 9.05, 9.10 -> 9.10. */
    static BigDecimal folderLow(BigDecimal level, BigDecimal step) {
        return level.divide(step, 0, RoundingMode.DOWN).multiply(step).setScale(2, RoundingMode.UNNECESSARY);
    }

    /** 채보의 내 대표 달성률. 기록이 없으면 null. */
    private static BigDecimal rateOf(Map<Long, RecordBest> bests, SongDifficulty d) {
        RecordBest best = bests.get(d.getId());
        return best == null ? null : best.bestRate();
    }

    private Map<Long, RecordBest> bestsOf(Long userId) {
        Map<Long, RecordBest> bests = new HashMap<>();
        if (userId == null) {
            return bests; // 비로그인(D43): 내 기록 없이 곡 정보만
        }
        optionRecordRepository.findBestByUser(userId, RECORD_OPTION).forEach(b -> bests.put(b.songDifficultyId(), b));
        return bests;
    }

    private static MyRecord myRecord(RecordBest best) {
        return best == null ? null
                : new MyRecord(best.bestRate(), best.fullCombo(), AchievementStage.of(best.bestRate(), best.fullCombo()));
    }

    /**
     * 큰 폴더(0.5)와 그 안의 하위 폴더(0.05)를 함께 만든다. 하위 폴더는 같은 채보를 0.05 단위로 다시 묶은 것이라
     * 개수를 합치면 큰 폴더와 같다. 채보가 없는 하위 폴더는 만들지 않는다. 하위 폴더도 레벨 높은 쪽이 위다.
     */
    private static ChartFolderResponse toFolderWithSubFolders(BigDecimal lo, List<SongDifficulty> list,
                                                              Map<Long, RecordBest> bests) {
        Map<BigDecimal, List<SongDifficulty>> bySub = new TreeMap<>(Comparator.<BigDecimal>naturalOrder().reversed());
        for (SongDifficulty d : list) {
            bySub.computeIfAbsent(folderLow(d.getLevel(), SUB_FOLDER_STEP), k -> new ArrayList<>()).add(d);
        }
        List<ChartFolderResponse> subs = bySub.entrySet().stream()
                .map(e -> toFolder(e.getKey(), SUB_FOLDER_STEP, e.getValue(), bests, List.of()))
                .toList();
        return toFolder(lo, FOLDER_STEP, list, bests, subs);
    }

    private static ChartFolderResponse toFolder(BigDecimal lo, BigDecimal step, List<SongDifficulty> list,
                                                Map<Long, RecordBest> bests, List<ChartFolderResponse> subFolders) {
        int exc = 0, fc = 0, ss = 0, sPlus = 0, s = 0, belowS = 0, recorded = 0;
        BigDecimal sum = BigDecimal.ZERO;
        for (SongDifficulty d : list) {
            RecordBest best = bests.get(d.getId());
            if (best == null) {
                continue;   // 기록 없는 채보는 어느 칩에도 세지 않는다 (D24)
            }
            AchievementStage stage = AchievementStage.of(best.bestRate(), best.fullCombo());
            recorded++;
            sum = sum.add(best.bestRate());
            // 단계는 가장 높은 하나만 센다. S에 못 미친 A/B/C는 "S 미만" 하나로 합친다 (서열표 묶음과 같은 규칙)
            switch (stage) {
                case EXC -> exc++;
                case FC -> fc++;
                case SS -> ss++;
                case S_PLUS -> sPlus++;
                case S -> s++;
                case A, B, C -> belowS++;
            }
        }
        int total = list.size();
        BigDecimal avgRecorded = recorded == 0 ? null : sum.divide(BigDecimal.valueOf(recorded), 2, RoundingMode.HALF_UP);
        BigDecimal avgWithZero = sum.divide(BigDecimal.valueOf(total), 2, RoundingMode.HALF_UP);
        return new ChartFolderResponse(lo, lo.add(step).subtract(LEVEL_UNIT), total, recorded, exc, fc, ss, sPlus, s, belowS,
                avgRecorded, avgWithZero, subFolders);
    }
}
