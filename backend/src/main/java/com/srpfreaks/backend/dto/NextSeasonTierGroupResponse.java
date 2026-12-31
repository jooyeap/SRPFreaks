package com.srpfreaks.backend.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * 다음 시즌 서열표(D135)의 묶음 하나. group은 지금 서열표의 묶음과 같은 모양이고 값만 다음 시즌 것이다.
 * incoming = 다른 묶음에서 들어온 채보 수, outgoing = 지금은 이 묶음이지만 나가는 채보 수(속성만 바뀐 채보는 어느 쪽도 아니다).
 * changes = 이 묶음 안에서 난이도나 속성이 바뀐 채보와 그 지금 값(미정·속성 없음은 null).
 */
public record NextSeasonTierGroupResponse(TierGroupResponse group, int incoming, int outgoing, List<NowValue> changes) {

    public record NowValue(Long songDifficultyId, BigDecimal nowTier, String nowPattern) {
    }
}
