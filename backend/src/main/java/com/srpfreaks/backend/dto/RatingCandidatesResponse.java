package com.srpfreaks.backend.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * 레이팅 목록에 들어가지 못한 후보곡(마이페이지 `후보곡` 탭). 그룹마다 목록 바로 다음 순위부터 고정 10곡이다.
 * 단일 그룹은 16~25위, 그 외 그룹은 26~35위(목록 크기 = 설정 rating.list_single / rating.list_other 다음).
 * 점수는 레이팅 목록과 같이 반올림하지 않고 계산한 뒤 표시할 때만 소수 둘째 자리로 반올림한다(D20).
 */
public record RatingCandidatesResponse(Group single, Group other) {

    /**
     * 한 그룹. entryLine = 그 그룹 레이팅 목록의 마지막(15위 또는 25위) 곡 점수 = "진입선".
     * 그룹의 레이팅 대상 채보가 목록 크기(15/25)에 못 미치면 아직 목록이 다 차지 않았으므로 진입선이 없고(null) items는 빈 목록이다.
     */
    public record Group(BigDecimal entryLine, List<Candidate> items) {
    }

    /**
     * 후보 한 곡. entry = 레이팅 목록 항목과 같은 필드(rank는 그룹 안 전체 순위: 16~25 또는 26~35).
     * gapToEntry = 진입선 점수 - 이 곡 점수(0 이상, 같은 점수면 0.00). 반올림 전 점수로 뺀 뒤 표시용으로 반올림한다.
     */
    public record Candidate(SkillEntryResponse entry, BigDecimal gapToEntry) {
    }
}
