package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.dto.NextSeasonApplyResponse;
import com.srpfreaks.backend.dto.NextSeasonApplyStatusResponse;
import com.srpfreaks.backend.dto.NextSeasonApplyStatusResponse.LastApply;
import com.srpfreaks.backend.dto.NextSeasonRevertResponse;
import com.srpfreaks.backend.entity.AuditLog;
import com.srpfreaks.backend.entity.DifficultyTable;
import com.srpfreaks.backend.entity.DifficultyTableEntry;
import com.srpfreaks.backend.entity.NextSeasonApply;
import com.srpfreaks.backend.entity.NextSeasonApplyEntry;
import com.srpfreaks.backend.entity.NextSeasonChange;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.entity.TableStatus;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.repository.AuditLogRepository;
import com.srpfreaks.backend.repository.DifficultyTableEntryRepository;
import com.srpfreaks.backend.repository.DifficultyTableRepository;
import com.srpfreaks.backend.repository.NextSeasonApplyRepository;
import com.srpfreaks.backend.repository.NextSeasonChangeRepository;
import com.srpfreaks.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;

/**
 * 다음 시즌 변경을 지금 서열표에 한 번에 적용하고, 마지막 적용을 되돌린다(D135, ROOT만).
 *
 * 한 번만 적용되게 하는 방법: 서열표 행을 잠근 뒤(입력·취소와 같은 잠금) 대기 목록을 다시 읽고, 화면이 본 내용의 지문(version)과
 * 비교한다. 두 번 눌러 겹친 요청은 앞 요청이 끝난 뒤에 읽으므로 목록이 비어 있어 409가 된다. 잠금을 기다린 뒤에 최신 값을 읽어야 해서
 * READ_COMMITTED로 돈다(MySQL 기본인 REPEATABLE READ는 잠금 전에 찍은 스냅샷을 계속 본다).
 *
 * 채보마다 서열표 값 수정과 같은 감사 로그(TABLE_ENTRY_UPDATE)를 남겨, 변경 탭·곡 상세 이력·알림이 평소 수정과 똑같이 나온다.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class NextSeasonApplyService {

    private final SkillService skillService;
    private final DifficultyTableRepository difficultyTableRepository;
    private final DifficultyTableEntryRepository entryRepository;
    private final NextSeasonChangeRepository changeRepository;
    private final NextSeasonApplyRepository applyRepository;
    private final AuditLogRepository auditLogRepository;
    private final UserRepository userRepository;

    /** 적용하면 값이 실제로 달라지는 채보 하나. */
    private record Pending(DifficultyTableEntry entry, NextSeasonChange change) {

        boolean tierDiffers() {
            return !NextSeasonChange.sameTier(entry.getTierLabel(), change.tierOver(entry.getTierLabel()));
        }

        boolean patternDiffers() {
            return entry.getPatternType() != change.patternOver(entry.getPatternType());
        }

        boolean recommendDiffers() {
            return entry.getRecommend() != change.recommendOver(entry.getRecommend());
        }

        boolean ratingEnabledDiffers() {
            return entry.isRatingEnabled() != change.ratingEnabledOver(entry.isRatingEnabled());
        }

        boolean differs() {
            return tierDiffers() || patternDiffers() || recommendDiffers() || ratingEnabledDiffers();
        }
    }

    public NextSeasonApplyStatusResponse status(Long actorId) {
        requireRoot(actorId);
        Long tableId = skillService.ratingTableId().orElse(null);
        List<Pending> pending = tableId == null ? List.of() : pending(tableId);
        LastApply last = tableId == null ? null : applyRepository.findFirstByDifficultyTableIdOrderByIdDesc(tableId)
                .filter(apply -> apply.getRevertedAt() == null)
                .map(apply -> new LastApply(apply.getId(), apply.getChartCount(), apply.getCreatedAt()))
                .orElse(null);
        return new NextSeasonApplyStatusResponse(pending.size(), count(pending, Pending::tierDiffers),
                count(pending, Pending::patternDiffers), count(pending, Pending::recommendDiffers),
                count(pending, Pending::ratingEnabledDiffers), version(pending), last);
    }

    /** 한 트랜잭션이라 중간에 하나라도 실패하면 모두 없던 일이 된다. 끝나면 대기 목록을 비운다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public NextSeasonApplyResponse apply(Long actorId, String version) {
        requireRoot(actorId);
        DifficultyTable table = lockTable();
        List<Pending> pending = pending(table.getId());
        if (pending.isEmpty() || !version(pending).equals(version)) {
            throw new ApiException(ErrorCode.NEXT_SEASON_CHANGED);
        }

        // 값을 고치기 전에 센다. 고친 뒤에는 모두 "지금과 같음"이 되어 0이 나온다
        Map<String, Object> counts = Map.of("chartCount", pending.size(), "tierCount", count(pending, Pending::tierDiffers),
                "patternCount", count(pending, Pending::patternDiffers), "recommendCount", count(pending, Pending::recommendDiffers),
                "ratingEnabledCount", count(pending, Pending::ratingEnabledDiffers));
        NextSeasonApply apply = NextSeasonApply.create(table);
        for (Pending p : pending) {
            NextSeasonApplyEntry row = NextSeasonApplyEntry.of(apply, p.entry(), p.change());
            apply.add(row);
            change(actorId, p.entry(), row::applyTo);
        }
        applyRepository.save(apply);
        table.bumpRevision();
        // 지금 값과 같아진 변경과 삭제된 채보의 변경까지 모두 비운다(다음 시즌은 새로 시작한다)
        changeRepository.deleteAll(changeRepository.findByDifficultyTableId(table.getId()));
        audit(actorId, "NEXT_SEASON_APPLY", apply, counts);
        return new NextSeasonApplyResponse(pending.size());
    }

    /**
     * 마지막 적용을 되돌린다. 적용한 뒤에 또 고친 채보는 그대로 두고 센다.
     * 되돌린 변경은 대기 목록으로 돌아가고, 그사이 같은 채보에 새로 넣은 변경이 있으면 새 것을 둔다.
     */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public NextSeasonRevertResponse revert(Long actorId, Long applyId) {
        requireRoot(actorId);
        DifficultyTable table = lockTable();
        NextSeasonApply apply = applyRepository.findFirstByDifficultyTableIdOrderByIdDesc(table.getId())
                .filter(last -> last.getId().equals(applyId) && last.getRevertedAt() == null)
                .orElseThrow(() -> new ApiException(ErrorCode.NEXT_SEASON_REVERT_GONE));

        List<Long> chartIds = apply.getEntries().stream().map(row -> row.getSongDifficulty().getId()).toList();
        Map<Long, DifficultyTableEntry> entries = entryRepository
                .findByDifficultyTableIdAndSongDifficultyIdIn(table.getId(), chartIds).stream()
                .collect(Collectors.toMap(e -> e.getSongDifficulty().getId(), Function.identity()));
        Set<Long> waiting = changeRepository.findByDifficultyTableIdAndSongDifficultyIdIn(table.getId(), chartIds).stream()
                .map(change -> change.getSongDifficulty().getId()).collect(Collectors.toSet());
        int restored = 0;
        for (NextSeasonApplyEntry row : apply.getEntries()) {
            Long chartId = row.getSongDifficulty().getId();
            DifficultyTableEntry entry = entries.get(chartId);
            if (entry == null || !row.untouched(entry)) {
                continue;
            }
            change(actorId, entry, row::revertOn);
            restored++;
            if (!waiting.contains(chartId)) {
                changeRepository.save(row.toChange(table));
            }
        }
        apply.markReverted(Instant.now());
        table.bumpRevision();
        int skipped = apply.getEntries().size() - restored;
        audit(actorId, "NEXT_SEASON_REVERT", apply, Map.of("restored", restored, "skipped", skipped));
        return new NextSeasonRevertResponse(restored, skipped);
    }

    /** 값을 고치고(바꾸는 필드만) 서열표 값 수정과 같은 로그를 남긴다. 전 값은 고치기 전에 떠 두어야 한다. */
    private void change(Long actorId, DifficultyTableEntry entry, Consumer<DifficultyTableEntry> edit) {
        Map<String, Object> before = TableEntryAdminService.snapshot(entry);
        edit.accept(entry);
        auditLogRepository.save(TableEntryAdminService.updateLog(userRepository.getReferenceById(actorId), entry, before));
    }

    /** 대기 중이고 지금 값과 실제로 다른 변경(채보 id 순). 삭제된 곡·채보와 서열표에서 빠진 채보는 뺀다. */
    private List<Pending> pending(Long tableId) {
        List<NextSeasonChange> changes = changeRepository.findActiveByTable(tableId);
        if (changes.isEmpty()) {
            return List.of();
        }
        Map<Long, DifficultyTableEntry> entries = entryRepository.findByDifficultyTableIdAndSongDifficultyIdIn(tableId,
                        changes.stream().map(change -> change.getSongDifficulty().getId()).toList()).stream()
                .collect(Collectors.toMap(e -> e.getSongDifficulty().getId(), Function.identity()));
        List<Pending> pending = new ArrayList<>();
        for (NextSeasonChange change : changes) {
            DifficultyTableEntry entry = entries.get(change.getSongDifficulty().getId());
            Pending p = entry == null ? null : new Pending(entry, change);
            if (p != null && p.differs()) {
                pending.add(p);
            }
        }
        pending.sort(Comparator.comparing(p -> p.entry().getSongDifficulty().getId()));
        return pending;
    }

    private static int count(List<Pending> pending, Predicate<Pending> test) {
        return (int) pending.stream().filter(test).count();
    }

    /** 무엇이 무엇으로 바뀌는지를 모두 넣은 지문. 개수가 같아도 값이 하나라도 달라지면 달라진다. */
    private static String version(List<Pending> pending) {
        String text = pending.stream()
                .map(p -> p.entry().getSongDifficulty().getId() + ":" + p.entry().getTierLabel() + ">" + p.change().tierOver(p.entry().getTierLabel())
                        + ":" + p.entry().getPatternType() + ">" + p.change().patternOver(p.entry().getPatternType())
                        + ":" + p.entry().getRecommend() + ">" + p.change().recommendOver(p.entry().getRecommend())
                        + ":" + p.entry().isRatingEnabled() + ">" + p.change().ratingEnabledOver(p.entry().isRatingEnabled()))
                .collect(Collectors.joining("\n"));
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash, 0, 16);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);   // SHA-256은 모든 자바에 있다
        }
    }

    private DifficultyTable lockTable() {
        return difficultyTableRepository
                .findFirstForUpdateByNoteOptionAndStatusOrderByIdAsc(skillService.ratingNoteOption(), TableStatus.ACTIVE)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    private void requireRoot(Long actorId) {
        User actor = actorId == null ? null : userRepository.findById(actorId).orElse(null);
        if (actor == null || !actor.isActive() || actor.getRole() != Role.ROOT) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }

    private void audit(Long actorId, String action, NextSeasonApply apply, Map<String, Object> counts) {
        Map<String, Object> detail = new LinkedHashMap<>(counts);
        detail.put("difficultyTableId", apply.getDifficultyTable().getId());
        auditLogRepository.save(AuditLog.record(userRepository.getReferenceById(actorId), action, "NEXT_SEASON_APPLY",
                String.valueOf(apply.getId()), detail));
    }
}
