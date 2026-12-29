package com.srpfreaks.backend.dto;

import com.srpfreaks.backend.service.NextSeasonRatingRules.Group;

import java.math.BigDecimal;

/**
 * 입력 중인 달성률을 저장하면 다음 시즌 레이팅이 어떻게 되는지(D133). 저장하지 않는 계산이다.
 * 레이팅 대상이 아니면 notRatedReason만 있고 나머지는 null·0이다.
 * score = 입력한 값 그대로의 곡 점수. 합계와 순위는 내 최고 기록과 견줘 높은 쪽으로 낸다(낮은 기록을 넣어도 내려가지 않는다).
 * currentRate = 지금 이 채보의 내 최고 달성률(없으면 null). 화면이 "최고 기록을 고치는 중"인지 가리는 데 쓴다.
 */
public record NextSeasonPreviewResponse(NotRatedReason notRatedReason, int chartCount, BigDecimal score, Group group,
                                        int limit, int rank, boolean inList, boolean entered, BigDecimal totalBefore,
                                        BigDecimal totalAfter, BigDecimal change, BigDecimal currentRate) {

    public static NextSeasonPreviewResponse notRated(NotRatedReason reason, int chartCount) {
        return new NextSeasonPreviewResponse(reason, chartCount, null, null, 0, 0, false, false, null, null, null, null);
    }
}
