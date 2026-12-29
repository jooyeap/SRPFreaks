package com.srpfreaks.backend.dto;

import com.srpfreaks.backend.service.NextSeasonRatingRules.Group;

import java.math.BigDecimal;
import java.util.List;

/**
 * 다음 시즌 목록 바로 다음 순위의 후보곡(D133). 그룹마다 최대 10곡이다.
 * chartCount = 다음 시즌 레이팅 곡 수(점수 색의 기준), entryLine = 그 그룹 목록의 마지막 점수. 목록이 덜 찼으면 null이고 곡도 없다.
 */
public record NextSeasonCandidatesResponse(int chartCount, List<GroupCandidates> groups) {

    public record GroupCandidates(Group key, int limit, BigDecimal entryLine, List<Candidate> items) {
    }

    /** entry.rank는 그룹 안 전체 순위, gapToEntry = 보더 − 이 곡 점수(0 이상). */
    public record Candidate(NextSeasonRatingResponse.Item entry, BigDecimal gapToEntry) {
    }
}
