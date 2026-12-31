package com.srpfreaks.backend.dto;

/** 다음 시즌 변경의 필터별 개수(D135). all = 바뀌는 채보 수, tier·pattern = 그 필드가 바뀌는 수, mine = 내 기록이 있는 수. */
public record NextSeasonChangeCountsResponse(long all, long tier, long pattern, long mine) {
}
