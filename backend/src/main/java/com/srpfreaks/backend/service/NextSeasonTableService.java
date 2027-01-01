package com.srpfreaks.backend.service;

import com.srpfreaks.backend.dto.NextSeasonTierGroupResponse;
import com.srpfreaks.backend.dto.NextSeasonTierGroupResponse.NowValue;
import com.srpfreaks.backend.dto.PageResponse;
import com.srpfreaks.backend.dto.TableEntryResponse;
import com.srpfreaks.backend.entity.DifficultyTableEntry;
import com.srpfreaks.backend.entity.NextSeasonChange;
import com.srpfreaks.backend.mapper.NextSeasonChangeMapper;
import com.srpfreaks.backend.mapper.NextSeasonValueRow;
import com.srpfreaks.backend.repository.DifficultyTableEntryRepository;
import com.srpfreaks.backend.repository.OptionRecordRepository;
import com.srpfreaks.backend.repository.RecordBest;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * 다음 시즌 모드의 서열표(D135): 지금 서열표를 바뀔 난이도와 속성으로 다시 묶고, 추천도와 레이팅 반영도 바뀔 값으로 준다. 읽기 전용이고 테스터와 ADMIN 이상만 본다.
 *
 * 지금 서열표(DifficultyTableViewService)와 다른 서비스·다른 주소로 두는 이유: 공개 읽기 주소가 다음 시즌 값을 알 길이 없게 하려는 것이다.
 * 묶음의 개수·평균 계산만 그쪽 것을 같이 쓴다. 엔티티의 값은 고치지 않고 응답 줄에만 다음 시즌 값을 쓴다.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class NextSeasonTableService {

    /** 높은 난이도가 먼저, 미정(null)은 맨 뒤. 지금 서열표와 같은 순서다. */
    private static final Comparator<BigDecimal> TIER_ORDER = Comparator.nullsLast(Comparator.<BigDecimal>naturalOrder().reversed());
    /** 묶음 안: 레벨 높은 순 → 곡명 → 서열표 줄 id. 지금 서열표와 같은 순서다. */
    private static final Comparator<TableEntryResponse> ROW_ORDER = Comparator.comparing(TableEntryResponse::level).reversed()
            .thenComparing(TableEntryResponse::title)
            .thenComparing(TableEntryResponse::entryId);

    private final TesterAccessPolicy testerAccessPolicy;
    private final SkillService skillService;
    private final NextSeasonChangeMapper nextSeasonChangeMapper;
    private final DifficultyTableEntryRepository entryRepository;
    private final OptionRecordRepository optionRecordRepository;

    /** 묶음 단위로 쪽을 나눈다(크기와 상한은 지금 서열표와 같다). 미정 묶음도 넣고, 내 기록을 함께 준다. */
    public PageResponse<NextSeasonTierGroupResponse> entries(Long actorId, int page, int size) {
        testerAccessPolicy.require(actorId);
        List<NextSeasonTierGroupResponse> groups = skillService.ratingTableId()
                .map(tableId -> groups(actorId, tableId))
                .orElseGet(List::of);
        int pageSize = Math.min(Math.max(size, 1), DifficultyTableViewService.MAX_PAGE_SIZE);
        int pageIndex = Math.max(page, 0);
        int from = (int) Math.min((long) pageIndex * pageSize, groups.size());
        int to = Math.min(from + pageSize, groups.size());
        return new PageResponse<>(groups.subList(from, to), pageIndex, pageSize, groups.size(),
                (groups.size() + pageSize - 1) / pageSize);
    }

    private List<NextSeasonTierGroupResponse> groups(Long userId, Long tableId) {
        Map<Long, NextSeasonValueRow> next = new HashMap<>();
        nextSeasonChangeMapper.findNextValues(tableId, null).forEach(row -> next.put(row.songDifficultyId(), row));
        Map<Long, RecordBest> bests = new HashMap<>();
        optionRecordRepository.findBestByTable(userId, skillService.ratingNoteOption(), tableId)
                .forEach(best -> bests.put(best.songDifficultyId(), best));

        Map<BigDecimal, Folder> folders = new TreeMap<>(TIER_ORDER);
        for (DifficultyTableEntry entry : entryRepository.findAllForView(tableId)) {
            Long chartId = entry.getSongDifficulty().getId();
            TableEntryResponse row = TableEntryResponse.of(entry, DifficultyTableViewService.mine(bests.get(chartId)));
            BigDecimal nowTier = entry.getTierLabel();
            NextSeasonValueRow change = next.get(chartId);
            BigDecimal tier = change == null ? nowTier : change.tier();
            Folder folder = folders.computeIfAbsent(tier, key -> new Folder());
            folder.rows.add(change == null ? row : row.withNextSeason(change.pattern(), change.recommend(), change.ratingEnabled()));
            if (change != null) {
                folder.changes.add(new NowValue(chartId, nowTier, row.pattern(), row.recommend(), row.ratingEnabled()));
                if (!NextSeasonChange.sameTier(nowTier, tier)) {
                    folder.incoming++;
                    folders.computeIfAbsent(nowTier, key -> new Folder()).outgoing++;
                }
            }
        }
        return folders.entrySet().stream()
                .filter(folder -> !folder.getValue().rows.isEmpty())   // 채보가 모두 나간 난이도는 서열표에서 사라진다
                .map(folder -> folder.getValue().toResponse(folder.getKey()))
                .toList();
    }

    /** 묶는 동안만 쓰는 값. */
    private static final class Folder {
        private final List<TableEntryResponse> rows = new ArrayList<>();
        private final List<NowValue> changes = new ArrayList<>();
        private int incoming;
        private int outgoing;

        private NextSeasonTierGroupResponse toResponse(BigDecimal tier) {
            return new NextSeasonTierGroupResponse(DifficultyTableViewService.summarize(tier, rows.stream().sorted(ROW_ORDER).toList()),
                    incoming, outgoing, changes);
        }
    }
}
