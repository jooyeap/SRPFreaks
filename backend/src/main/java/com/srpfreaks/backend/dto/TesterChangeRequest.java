package com.srpfreaks.backend.dto;

import jakarta.validation.constraints.NotNull;

/** 테스터 표시 변경 요청(true = 지정, false = 해제). 값이 없으면 조용히 해제로 읽히지 않게 Boolean으로 받아 검사한다. */
public record TesterChangeRequest(@NotNull(message = "테스터 여부는 필수입니다.") Boolean tester) {
}
