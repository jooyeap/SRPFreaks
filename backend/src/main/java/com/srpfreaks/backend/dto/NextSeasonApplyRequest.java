package com.srpfreaks.backend.dto;

import jakarta.validation.constraints.NotBlank;

/** 적용 요청(D135, ROOT). version은 화면이 상태에서 받은 값 그대로다. */
public record NextSeasonApplyRequest(@NotBlank(message = "확인한 변경의 버전이 필요합니다.") String version) {
}
