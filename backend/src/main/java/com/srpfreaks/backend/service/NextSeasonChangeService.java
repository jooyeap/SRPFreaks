package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.dto.NextSeasonChangeCountsResponse;
import com.srpfreaks.backend.dto.NextSeasonChangeRequest;
import com.srpfreaks.backend.dto.NextSeasonChangeResponse;
import com.srpfreaks.backend.dto.NextSeasonChartResponse;
import com.srpfreaks.backend.dto.NextSeasonSongResponse;
import com.srpfreaks.backend.dto.PageResponse;
import com.srpfreaks.backend.entity.AuditLog;
import com.srpfreaks.backend.entity.DifficultyTable;
import com.srpfreaks.backend.entity.DifficultyTableEntry;
import com.srpfreaks.backend.entity.LabeledEnum;
import com.srpfreaks.backend.entity.NextSeasonChange;
import com.srpfreaks.backend.entity.PatternType;
import com.srpfreaks.backend.entity.Recommend;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.entity.SongDifficulty;
import com.srpfreaks.backend.entity.SongTitle;
import com.srpfreaks.backend.entity.TableStatus;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.mapper.NextSeasonChangeCountRow;
import com.srpfreaks.backend.mapper.NextSeasonChangeMapper;
import com.srpfreaks.backend.repository.AuditLogRepository;
import com.srpfreaks.backend.repository.DifficultyTableEntryRepository;
import com.srpfreaks.backend.repository.DifficultyTableRepository;
import com.srpfreaks.backend.repository.NextSeasonChangeRepository;
import com.srpfreaks.backend.repository.SongDifficultyRepository;
import com.srpfreaks.backend.repository.SongRepository;
import com.srpfreaks.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 다음 시즌에 바꿀 난이도·속성·추천도·레이팅 반영을 미리 넣어 두기(D135). 조회는 TesterAccessPolicy, 입력과 취소는 ADMIN 이상이다.
 *
 * 새지 않게 하는 방법: 지금 서열표를 고치지 않고(표의 revision도 올리지 않는다), 감사 로그도 공개 이력·알림이 읽는
 * TABLE_ENTRY_* 와 다른 종류로 남긴다. 누가 바꿨는지는 응답에 넣지 않는다.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class NextSeasonChangeService {

    public static final int DEFAULT_PAGE_SIZE = 30;
    public static final int MAX_PAGE_SIZE = 100;
    public static final int DEFAULT_SONG_SIZE = 10;
    public static final int MAX_SONG_SIZE = 30;

    static final String ACTION_SAVE = "NEXT_SEASON_CHANGE_SAVE";
    static final String ACTION_CANCEL = "NEXT_SEASON_CHANGE_CANCEL";

    /** 목록 필터. 그 밖의 값은 스프링이 400으로 막는다. */
    public enum Filter { ALL, TIER, PATTERN, MINE }

    private final TesterAccessPolicy testerAccessPolicy;
    private final SkillService skillService;
    private final NextSeasonChangeMapper mapper;
    private final NextSeasonChangeRepository changeRepository;
    private final DifficultyTableRepository difficultyTableRepository;
    private final DifficultyTableEntryRepository entryRepository;
    private final SongDifficultyRepository songDifficultyRepository;
    private final SongRepository songRepository;
    private final AuditLogRepository auditLogRepository;
    private final UserRepository userRepository;

    /** 바뀔 예정인 채보. 최근에 고친 것이 먼저다. songId를 주면 그 곡의 채보만(곡 상세 카드). */
    public PageResponse<NextSeasonChangeResponse> changes(Long actorId, Filter filter, Long songId, int page, int size) {
        testerAccessPolicy.require(actorId);
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
        Long tableId = skillService.ratingTableId().orElse(null);
        if (tableId == null) {
            return new PageResponse<>(List.of(), safePage, safeSize, 0, 0);
        }
        String noteOption = skillService.ratingNoteOption().name();
        long total = mapper.countAll(tableId, actorId, noteOption, filter.name(), songId);
        List<NextSeasonChangeResponse> content = mapper
                .findAll(tableId, actorId, noteOption, filter.name(), songId, safeSize, (long) safePage * safeSize).stream()
                .map(NextSeasonChangeResponse::of)
                .toList();
        return new PageResponse<>(content, safePage, safeSize, total, (int) ((total + safeSize - 1) / safeSize));
    }

    /** 필터 칩과 탭에 붙는 개수. */
    public NextSeasonChangeCountsResponse counts(Long actorId) {
        testerAccessPolicy.require(actorId);
        return skillService.ratingTableId()
                .map(tableId -> mapper.count(tableId, actorId, skillService.ratingNoteOption().name()))
                .map(NextSeasonChangeService::toCounts)
                .orElseGet(() -> new NextSeasonChangeCountsResponse(0, 0, 0, 0));
    }

    private static NextSeasonChangeCountsResponse toCounts(NextSeasonChangeCountRow row) {
        return new NextSeasonChangeCountsResponse(row.total(), row.tier(), row.pattern(), row.mine());
    }

    /**
     * 바꿀 채보 찾기(ADMIN 이상). 검색 조건은 곡 검색과 같고(곡명·아티스트·표기·별칭), 채보마다 지금 값과 다음 시즌 값을 함께 준다.
     * 검색어가 비어 있으면 빈 목록이다. 서열표에 없는 채보도 보여 주되 inTable이 false다(화면이 이유를 말하고 고를 수 없게 한다).
     */
    public PageResponse<NextSeasonSongResponse> searchCharts(Long actorId, String q, int page, int size) {
        requireAdmin(actorId);
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), MAX_SONG_SIZE);
        String keyword = q == null ? "" : q.strip();
        if (keyword.length() > SongQueryService.MAX_KEYWORD_LENGTH) {
            throw new ApiException(ErrorCode.BAD_REQUEST);
        }
        if (keyword.isEmpty()) {
            return new PageResponse<>(List.of(), safePage, safeSize, 0, 0);
        }
        Set<Long> songIds = new HashSet<>(songRepository.searchIds(SongQueryService.likePattern(keyword),
                SongQueryService.likePattern(SongTitle.normalize(keyword))));
        // 채보가 하나도 없는 곡은 바꿀 것이 없어 빠진다. 채보는 수백 개라 전부 읽어 묶는다(곡 목록 화면과 같은 방식)
        Map<Long, List<SongDifficulty>> bySong = songDifficultyRepository.findAllActiveWithSong().stream()
                .filter(d -> songIds.contains(d.getSong().getId()))
                .sorted(Comparator.comparing((SongDifficulty d) -> d.getSong().getTitle())
                        .thenComparing(d -> d.getSong().getId())
                        .thenComparing(SongDifficulty::getInstrumentPart)
                        .thenComparing(SongDifficulty::getDifficultyType, Comparator.reverseOrder()))
                .collect(Collectors.groupingBy(d -> d.getSong().getId(), LinkedHashMap::new, Collectors.toList()));
        List<List<SongDifficulty>> songs = new ArrayList<>(bySong.values());
        int from = (int) Math.min((long) safePage * safeSize, songs.size());
        List<List<SongDifficulty>> shown = songs.subList(from, Math.min(from + safeSize, songs.size()));

        List<Long> chartIds = shown.stream().flatMap(List::stream).map(SongDifficulty::getId).toList();
        Long tableId = skillService.ratingTableId().orElse(null);
        Map<Long, DifficultyTableEntry> entries = tableId == null || chartIds.isEmpty() ? Map.of()
                : entryRepository.findByDifficultyTableIdAndSongDifficultyIdIn(tableId, chartIds).stream()
                        .collect(Collectors.toMap(e -> e.getSongDifficulty().getId(), Function.identity()));
        Map<Long, NextSeasonChange> changes = tableId == null || chartIds.isEmpty() ? Map.of()
                : changeRepository.findByDifficultyTableIdAndSongDifficultyIdIn(tableId, chartIds).stream()
                        .collect(Collectors.toMap(c -> c.getSongDifficulty().getId(), Function.identity()));
        List<NextSeasonSongResponse> content = shown.stream()
                .map(charts -> new NextSeasonSongResponse(charts.get(0).getSong().getId(), charts.get(0).getSong().getTitle(),
                        charts.stream().map(d -> NextSeasonChartResponse.of(d, entries.get(d.getId()), changes.get(d.getId()))).toList()))
                .toList();
        return new PageResponse<>(content, safePage, safeSize, songs.size(), (songs.size() + safeSize - 1) / safeSize);
    }

    /**
     * 채보 하나의 다음 시즌 값을 넣거나 고친다(ADMIN 이상). 지금 값과 같은 필드는 "바꾸지 않음"으로 두고, 네 필드가 모두 같으면 변경을 지운다.
     * 요청에 추천도나 레이팅 반영이 없으면(옛 화면) 그 필드는 넣어 둔 변경을 그대로 둔다.
     * 서열표에 없는 채보는 400이다(1차 범위 밖). 값이 그대로면 고친 시각도 로그도 남기지 않는다.
     */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public NextSeasonChartResponse save(Long actorId, Long songDifficultyId, NextSeasonChangeRequest request) {
        requireAdmin(actorId);
        DifficultyTable table = lockTable();
        SongDifficulty chart = songDifficultyRepository.findByIdAndDeletedFalse(songDifficultyId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        DifficultyTableEntry entry = entryRepository.findByDifficultyTableIdAndSongDifficultyId(table.getId(), songDifficultyId)
                .orElseThrow(() -> new ApiException(ErrorCode.BAD_REQUEST));
        NextSeasonChange change = changeRepository
                .findByDifficultyTableIdAndSongDifficultyId(table.getId(), songDifficultyId).orElse(null);

        PatternType pattern = request.getPattern() == null ? null : LabeledEnum.fromLabel(PatternType.class, request.getPattern());
        Recommend recommend = nextRecommend(request, entry, change);
        boolean ratingEnabled = nextRatingEnabled(request, entry, change);
        boolean tierChanged = !NextSeasonChange.sameTier(request.getTierLabel(), entry.getTierLabel());
        boolean patternChanged = pattern != entry.getPatternType();
        boolean recommendChanged = recommend != entry.getRecommend();
        boolean ratingEnabledChanged = ratingEnabled != entry.isRatingEnabled();
        if (!tierChanged && !patternChanged && !recommendChanged && !ratingEnabledChanged) {
            if (change != null) {
                remove(actorId, table, change);
            }
            return NextSeasonChartResponse.of(chart, entry, null);
        }

        Map<String, Object> before = change == null ? null : snapshot(change);
        if (change == null) {
            change = NextSeasonChange.create(table, chart);
        }
        if (tierChanged) {
            change.changeTier(request.getTierLabel());
        } else {
            change.keepTier();
        }
        if (patternChanged) {
            change.changePattern(pattern);
        } else {
            change.keepPattern();
        }
        if (recommendChanged) {
            change.changeRecommend(recommend);
        } else {
            change.keepRecommend();
        }
        if (ratingEnabledChanged) {
            change.changeRatingEnabled(ratingEnabled);
        } else {
            change.keepRatingEnabled();
        }
        Map<String, Object> after = snapshot(change);
        if (!Objects.equals(before, after)) {
            change = changeRepository.save(change);
            audit(actorId, ACTION_SAVE, table, songDifficultyId, before, after);
        }
        return NextSeasonChartResponse.of(chart, entry, change);
    }

    /** 다음 시즌의 추천도. 요청에 없으면 지금 정해져 있는 다음 시즌 값(넣어 둔 변경, 없으면 지금 값)을 그대로 쓴다. */
    private static Recommend nextRecommend(NextSeasonChangeRequest request, DifficultyTableEntry entry, NextSeasonChange change) {
        if (request.isRecommendSent()) {
            return request.getRecommend() == null ? null : LabeledEnum.fromLabel(Recommend.class, request.getRecommend());
        }
        return change == null ? entry.getRecommend() : change.recommendOver(entry.getRecommend());
    }

    /** 다음 시즌의 레이팅 반영. 요청에 없을 때의 처리는 추천도와 같다. */
    private static boolean nextRatingEnabled(NextSeasonChangeRequest request, DifficultyTableEntry entry, NextSeasonChange change) {
        if (request.getRatingEnabled() != null) {
            return request.getRatingEnabled();
        }
        return change == null ? entry.isRatingEnabled() : change.ratingEnabledOver(entry.isRatingEnabled());
    }

    /** 넣어 둔 변경을 지운다(화면의 `지금 값으로`). 없으면 아무 일도 하지 않는다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void cancel(Long actorId, Long songDifficultyId) {
        requireAdmin(actorId);
        DifficultyTable table = lockTable();
        changeRepository.findByDifficultyTableIdAndSongDifficultyId(table.getId(), songDifficultyId)
                .ifPresent(change -> remove(actorId, table, change));
    }

    private void remove(Long actorId, DifficultyTable table, NextSeasonChange change) {
        Map<String, Object> before = snapshot(change);
        changeRepository.delete(change);
        audit(actorId, ACTION_CANCEL, table, change.getSongDifficulty().getId(), before, null);
    }

    /** 입력·취소·적용이 서로 엇갈리지 않게 표를 잠근다. 지금 서열표의 값은 바꾸지 않는다. */
    private DifficultyTable lockTable() {
        return difficultyTableRepository
                .findFirstForUpdateByNoteOptionAndStatusOrderByIdAsc(skillService.ratingNoteOption(), TableStatus.ACTIVE)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    private void requireAdmin(Long actorId) {
        User actor = actorId == null ? null : userRepository.findById(actorId).orElse(null);
        if (actor == null || !actor.isActive() || (actor.getRole() != Role.ADMIN && actor.getRole() != Role.ROOT)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }

    private void audit(Long actorId, String action, DifficultyTable table, Long songDifficultyId,
                       Map<String, Object> before, Map<String, Object> after) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("difficultyTableId", table.getId());
        detail.put("songDifficultyId", songDifficultyId);
        if (after != null) {
            detail.put("after", after);
        }
        if (before != null) {
            detail.put("before", before);
        }
        auditLogRepository.save(AuditLog.record(userRepository.getReferenceById(actorId), action, "NEXT_SEASON_CHANGE",
                String.valueOf(songDifficultyId), detail));
    }

    /** 바꾸는 필드만 남긴다. 값이 null이면 "미정으로 바꿈"이다. */
    private static Map<String, Object> snapshot(NextSeasonChange change) {
        Map<String, Object> values = new LinkedHashMap<>();
        if (change.isTierChanged()) {
            BigDecimal tier = change.getTierLabel();
            values.put("tier", tier == null ? null : tier.toPlainString());
        }
        if (change.isPatternChanged()) {
            values.put("pattern", change.getPatternType() == null ? null : change.getPatternType().getLabel());
        }
        if (change.isRecommendChanged()) {
            values.put("recommend", change.getRecommend() == null ? null : change.getRecommend().getLabel());
        }
        if (change.isRatingEnabledChanged()) {
            values.put("ratingEnabled", change.getRatingEnabled());
        }
        return values;
    }
}
