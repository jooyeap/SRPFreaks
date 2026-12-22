package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.entity.AchievementStage;

import java.math.BigDecimal;

/**
 * 서열표 분석 곡 상세(D123)의 히스토그램 구간 5개. 경계는 달성 단계 규칙({@link AchievementStage})에서 그대로 가져온다:
 * 80 미만 / S 80~87.49 / S+ 87.50~94.99 / SS 95~99.99 / MAX 100.00. 경계 숫자(80, 87.5, 95, 100)를 이 클래스에 다시 적지 않으므로
 * 단계 규칙이 바뀌면 구간도 같이 바뀐다. 풀콤보(FC)는 달성률로 알 수 없고 이 구간은 달성률만 보므로 fullCombo=false로 단계를 구한다.
 * 요청 값(`bin`)은 {@link #key()}(lt80|s|sp|ss|max)만 받는 화이트리스트이고 밖의 값은 400이다.
 */
public enum RateBin {
    LT80("lt80"), S("s"), SP("sp"), SS("ss"), MAX("max");

    private final String key;

    RateBin(String key) {
        this.key = key;
    }

    public String key() {
        return key;
    }

    /** 달성률이 들어가는 구간. 달성률은 기록이 있어서 null이 아니다. */
    public static RateBin of(BigDecimal rate) {
        return switch (AchievementStage.of(rate, false)) {
            case EXC -> MAX;
            case SS, FC -> SS;   // FC는 fullCombo=false라 나오지 않지만 switch를 빠짐없이 닫아 둔다
            case S_PLUS -> SP;
            case S -> S;
            case A, B, C -> LT80;
        };
    }

    public static RateBin parse(String value) {
        for (RateBin bin : values()) {
            if (bin.key.equals(value)) {
                return bin;
            }
        }
        throw new ApiException(ErrorCode.VALIDATION_ERROR);
    }
}
