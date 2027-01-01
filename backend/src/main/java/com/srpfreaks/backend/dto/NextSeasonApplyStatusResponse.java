package com.srpfreaks.backend.dto;

import java.time.Instant;

/**
 * 설정 화면(ROOT)의 적용 카드(D135). all = 적용하면 바뀌는 채보 수, tier·pattern·recommend·ratingEnabled = 그 필드가 바뀌는 수.
 * version은 화면이 본 변경 내용의 지문이다. 적용할 때 그대로 돌려보내고, 그사이 내용이 달라졌으면 서버가 409로 거절한다.
 * lastApply는 되돌릴 수 있는 마지막 적용이고, 없거나 이미 되돌렸으면 null이다.
 */
public record NextSeasonApplyStatusResponse(int all, int tier, int pattern, int recommend, int ratingEnabled, String version, LastApply lastApply) {

    public record LastApply(Long id, int chartCount, Instant appliedAt) {
    }
}
