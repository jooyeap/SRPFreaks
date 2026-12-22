package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;

/**
 * 편차(D121)에서 폴더 평균을 낼 때 "어떤 채보끼리 비교하나". 모두 같은 기준 난이도(0.1 단위) 폴더 안에서 고른다.
 * 요청 값(문자열)은 이 enum의 이름(소문자)만 받는 화이트리스트이고, 밖의 값은 400이다. 비우면 ALL이다.
 */
public enum CompareBasis {
    /** 같은 폴더의 다른 채보 전부(D77의 원래 의미). */
    ALL,
    /** 같은 폴더 + 같은 속성(단일·복합·이중·삼중). */
    PATTERN,
    /** 같은 폴더 + 같은 파트(Guitar/Bass). */
    PART;

    public String key() {
        return name().toLowerCase(java.util.Locale.ROOT);
    }

    public static CompareBasis parse(String value) {
        if (value == null || value.isBlank()) {
            return ALL;
        }
        for (CompareBasis b : values()) {
            if (b.key().equals(value)) {
                return b;
            }
        }
        throw new ApiException(ErrorCode.VALIDATION_ERROR);
    }
}
