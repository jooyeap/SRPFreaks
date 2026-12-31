package com.srpfreaks.backend.dto;

import com.srpfreaks.backend.dto.SkillResponse.PlayerTierResponse;
import com.srpfreaks.backend.entity.AchievementStage;
import com.srpfreaks.backend.entity.DifficultyType;
import com.srpfreaks.backend.entity.InstrumentPart;
import com.srpfreaks.backend.service.NextSeasonRatingRules.Group;
import com.srpfreaks.backend.service.NextSeasonRatingRules.RewardKind;

import java.math.BigDecimal;
import java.util.List;

/**
 * 다음 시즌 레이팅 미리보기(D131, 테스터와 ADMIN 이상이 본인 기록으로만).
 *
 * 점수는 반올림하지 않고 계산한 뒤 내보낼 때만 소수 둘째 자리로 반올림한다(D20).
 * 그래서 보이는 값끼리 더하거나 빼면 마지막 자리가 0.01 어긋날 수 있다.
 * totalDiff = 다음 시즌 총점 − 지금 총점(80%를 곱하지 않은 그대로의 차이).
 */
public record NextSeasonRatingResponse(Summary current, Summary next, BigDecimal totalDiff, Rules rules,
                                       List<GroupResult> groups) {

    /** 총점·티어·목록에 든 채보 수·정원. 티어는 구간표가 비어 있으면 null. */
    public record Summary(BigDecimal totalScore, PlayerTierResponse tier, int chartCount, int limit) {
    }

    /** 화면의 계산 내역 문구에 쓰는 숫자. 화면이 숫자를 따로 적지 않게 규칙 한 곳에서 내려 준다. */
    public record Rules(BigDecimal baseMultiplier, BigDecimal capRate, BigDecimal overMultiplier,
                        BigDecimal comparePercent) {
    }

    public record GroupResult(Group key, int limit, int chartCount, BigDecimal score, List<Item> items) {
    }

    /**
     * 목록의 한 채보. 앞쪽 필드 이름은 레이팅 목록 항목(SkillEntryResponse)과 같다.
     * rank = 다음 시즌 그룹 안의 순위(1부터), score = 다음 시즌 점수, currentScore = 지금 점수.
     * currentScaled = 지금 점수의 80%, diff = score − currentScaled.
     * tier·pattern은 다음 시즌 값이다(D135). 지금은 레이팅 대상이 아닌 채보면 currentScore·currentScaled·diff가 null이다.
     * inCurrentList = 지금 레이팅 목록에 있는지(false면 화면에 `새로 포함`), floored = 0점으로 올렸는지.
     */
    public record Item(int rank, Long songDifficultyId, Long songId, String title, InstrumentPart part,
                       DifficultyType difficulty, BigDecimal level, BigDecimal tier, String pattern,
                       BigDecimal achievementRate, boolean fullCombo, AchievementStage stage,
                       BigDecimal ratingConstant, BigDecimal baseRate, BigDecimal base,
                       BigDecimal overRate, BigDecimal over, List<RewardLine> rewards, BigDecimal reward,
                       boolean floored, BigDecimal score, BigDecimal currentScore, BigDecimal currentScaled,
                       BigDecimal diff, boolean inCurrentList) {
    }

    public record RewardLine(RewardKind kind, BigDecimal points) {
    }
}
