package com.srpfreaks.backend.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Pattern;

import java.math.BigDecimal;

/**
 * 채보 하나의 다음 시즌 값(D135, ADMIN 이상). 검증은 지금 서열표 수정(TableEntryUpdateRequest)과 같다.
 * PUT이라 두 값을 모두 보낸다. 지금 값과 같은 필드는 "바꾸지 않음"이 되고, 둘 다 같으면 그 채보의 변경을 지운다.
 * tierLabel이 null이면 미정, pattern이 null이면 속성 없음이다.
 */
public record NextSeasonChangeRequest(
        @DecimalMin(value = "0.0", message = "기준 난이도는 0.0 이상이어야 합니다.")
        @DecimalMax(value = "99.9", message = "기준 난이도는 99.9 이하여야 합니다.")
        @Digits(integer = 2, fraction = 1, message = "기준 난이도는 소수 첫째 자리까지 입력할 수 있습니다.") BigDecimal tierLabel,
        @Pattern(regexp = "단일|복합|이중|삼중|복합\\(단일\\)|레이팅 제외", message = "속성은 단일, 복합(단일), 복합, 이중, 삼중, 레이팅 제외 중 하나여야 합니다.")
        String pattern) {
}
