package com.srpfreaks.backend.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * 다음 시즌 서열표(D135)의 묶음 하나. group은 지금 서열표의 묶음과 같은 모양이고 값만 다음 시즌 것이다.
 * incoming = 다른 묶음에서 들어온 채보 수, outgoing = 지금은 이 묶음이지만 나가는 채보 수(난이도가 그대로인 채보는 어느 쪽도 아니다).
 * changes = 이 묶음 안에서 바뀐 채보와 그 지금 값(미정·속성 없음·추천도 없음은 null). 바뀌지 않은 필드도 지금 값을 준다.
 */
public record NextSeasonTierGroupResponse(TierGroupResponse group, int incoming, int outgoing, List<NowValue> changes) {

    public record NowValue(Long songDifficultyId, BigDecimal nowTier, String nowPattern, String nowRecommend, boolean nowRatingEnabled) {
    }
}
