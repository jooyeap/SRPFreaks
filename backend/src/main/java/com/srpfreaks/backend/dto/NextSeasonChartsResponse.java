package com.srpfreaks.backend.dto;

import com.srpfreaks.backend.service.NextSeasonRatingRules.Group;

import java.math.BigDecimal;
import java.util.List;

/** 기준 난이도 하나에 속한 내 채보들의 다음 시즌 점수(D133, 서열표·곡 상세·저장 결과용). 기록이 있고 레이팅 대상인 채보만 있다. */
public record NextSeasonChartsResponse(int chartCount, List<ChartScore> charts) {

    /**
     * rank = 그룹 안 전체 순위(목록 밖이어도 이어서 센다), inList = 정원 안인지.
     * entryLine = 그 그룹 목록의 마지막 점수(덜 찼으면 null), gapToEntry = 목록 밖일 때 보더까지 남은 점수(목록 안이면 null).
     */
    public record ChartScore(Long songDifficultyId, BigDecimal score, Group group, int limit, int rank, boolean inList,
                             BigDecimal entryLine, BigDecimal gapToEntry) {
    }
}
