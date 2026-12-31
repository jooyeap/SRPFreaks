package com.srpfreaks.backend.dto;

import java.util.List;

/** 다음 시즌에 바꿀 채보 찾기(D135)의 곡 하나와 그 채보들. */
public record NextSeasonSongResponse(Long songId, String title, List<NextSeasonChartResponse> charts) {
}
