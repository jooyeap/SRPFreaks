package com.srpfreaks.backend.dto;

/** 되돌리기 결과(D135). skipped = 적용한 뒤에 또 고쳐서 건드리지 않은 채보 수. */
public record NextSeasonRevertResponse(int restored, int skipped) {
}
