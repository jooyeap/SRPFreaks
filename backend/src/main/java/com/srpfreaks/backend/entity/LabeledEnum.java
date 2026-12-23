package com.srpfreaks.backend.entity;

/**
 * DB에 한글 값 그대로 저장하는 enum용 인터페이스.
 * 서열표 시트의 값(상/중/하, 단일/복합/...)을 그대로 쓰기 위해 영문 상수 대신 label을 저장한다.
 */
public interface LabeledEnum {

    String getLabel();

    static <E extends Enum<E> & LabeledEnum> E fromLabel(Class<E> type, String label) {
        for (E constant : type.getEnumConstants()) {
            if (constant.getLabel().equals(label)) {
                return constant;
            }
        }
        // 메시지에 입력 원문(label)을 넣지 않는다. 이 예외는 요청 값에서 올 수 있고 메시지가 로그에 남기 때문이다. 어떤 종류인지만 적는다.
        throw new IllegalArgumentException("알 수 없는 값입니다: " + type.getSimpleName());
    }
}
