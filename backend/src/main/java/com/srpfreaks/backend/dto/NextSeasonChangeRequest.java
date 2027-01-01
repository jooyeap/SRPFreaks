package com.srpfreaks.backend.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Pattern;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;

/**
 * 채보 하나의 다음 시즌 값(D135, ADMIN 이상). 검증은 지금 서열표 수정(TableEntryUpdateRequest)과 같다.
 * 지금 값과 같은 필드는 "바꾸지 않음"이 되고, 네 필드가 모두 지금과 같으면 그 채보의 변경을 지운다.
 * tierLabel이 null이면 미정, pattern이 null이면 속성 없음, recommend가 null이면 추천도 없음이다.
 *
 * 추천도와 레이팅 반영은 나중에(V26) 더한 필드라, 배포하는 동안 열려 있던 옛 화면은 이 두 필드를 보내지 않는다.
 * 빠진 필드는 "비움/끔"이 아니라 "건드리지 않음"이다(넣어 둔 변경이 있으면 그대로 둔다).
 * 레이팅 반영은 null이 될 수 없는 값이라 null이면 빠진 것으로 본다. 추천도는 null도 뜻이 있어(추천도 없음) 둘을 구분해야 하는데,
 * record는 빠진 필드와 null을 똑같이 null로 받는다. 그래서 이 요청만 클래스로 두고, JSON에 그 필드가 있을 때만 불리는
 * setter에서 "보냈다"를 적는다.
 */
@Getter
@Setter
@NoArgsConstructor
public class NextSeasonChangeRequest {

    @DecimalMin(value = "0.0", message = "기준 난이도는 0.0 이상이어야 합니다.")
    @DecimalMax(value = "99.9", message = "기준 난이도는 99.9 이하여야 합니다.")
    @Digits(integer = 2, fraction = 1, message = "기준 난이도는 소수 첫째 자리까지 입력할 수 있습니다.")
    private BigDecimal tierLabel;

    @Pattern(regexp = "단일|복합|이중|삼중|복합\\(단일\\)|레이팅 제외", message = "속성은 단일, 복합(단일), 복합, 이중, 삼중, 레이팅 제외 중 하나여야 합니다.")
    private String pattern;

    @Pattern(regexp = "상|중|하", message = "추천도는 상, 중, 하 중 하나여야 합니다.")
    private String recommend;

    private Boolean ratingEnabled;

    /** 요청에 recommend가 있었는지. JSON으로 받거나 내보내는 값이 아니다. */
    @JsonIgnore
    @Setter(lombok.AccessLevel.NONE)
    private boolean recommendSent;

    public void setRecommend(String recommend) {
        this.recommend = recommend;
        this.recommendSent = true;
    }
}
