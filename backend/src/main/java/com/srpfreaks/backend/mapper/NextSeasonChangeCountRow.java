package com.srpfreaks.backend.mapper;

/** 다음 시즌 변경의 개수(D135): 전체 / 난이도가 바뀜 / 속성이 바뀜 / 내 기록이 있음. */
public record NextSeasonChangeCountRow(long total, long tier, long pattern, long mine) {
}
