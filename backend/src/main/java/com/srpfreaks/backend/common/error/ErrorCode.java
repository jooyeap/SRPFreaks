package com.srpfreaks.backend.common.error;

import org.springframework.http.HttpStatus;

/**
 * API 오류 종류. 사용자에게 보이는 메시지는 여기 고정된 문구만 쓴다.
 * 내부 예외 메시지, 스택트레이스, SQL은 응답에 절대 넣지 않는다.
 */
public enum ErrorCode {

    /** 구글 토큰 검증 실패, 차단된 계정, 만료·재사용된 refresh 토큰 등을 모두 이 하나로 응답한다 (이유를 알려 주지 않는다). */
    AUTH_FAILED(HttpStatus.UNAUTHORIZED, "로그인할 수 없습니다. 다시 로그인해 주세요."),
    UNAUTHORIZED(HttpStatus.UNAUTHORIZED, "로그인이 필요합니다."),
    FORBIDDEN(HttpStatus.FORBIDDEN, "권한이 없습니다."),
    ORIGIN_NOT_ALLOWED(HttpStatus.FORBIDDEN, "허용되지 않은 요청입니다."),
    VALIDATION_ERROR(HttpStatus.BAD_REQUEST, "요청 값을 확인해 주세요."),
    BAD_REQUEST(HttpStatus.BAD_REQUEST, "잘못된 요청입니다."),
    NOT_FOUND(HttpStatus.NOT_FOUND, "찾을 수 없습니다."),
    CONFLICT(HttpStatus.CONFLICT, "이미 등록되어 있습니다."),
    /** 곡 등록 때 같은 이름의 곡이 이미 있을 때. 이름이 같은 곡이 둘이면 가져오기가 어느 곡인지 몰라 제외하므로 등록 단계에서 막는다. */
    SONG_TITLE_DUPLICATE(HttpStatus.CONFLICT, "같은 이름의 곡이 이미 등록되어 있습니다. 곡 목록에서 확인해 주세요."),
    SNAPSHOT_ALREADY_TODAY(HttpStatus.CONFLICT, "방금 기록했습니다. 잠시 후 다시 시도해 주세요."),
    SNAPSHOT_NO_CHANGE(HttpStatus.CONFLICT, "마지막 기록과 점수가 같아 기록할 수 없습니다."),
    SNAPSHOT_NO_RECORDS(HttpStatus.CONFLICT, "레이팅에 들어간 기록이 없어 기록할 수 없습니다."),
    SUGGESTION_LIMIT(HttpStatus.TOO_MANY_REQUESTS, "오늘은 건의를 더 보낼 수 없습니다. 내일 다시 보내 주세요."),
    RIVAL_LIMIT(HttpStatus.CONFLICT, "라이벌은 5명까지 등록할 수 있습니다."),
    SETLIST_FULL(HttpStatus.CONFLICT, "세트리스트에는 30곡까지 담을 수 있습니다."),
    /** 내 리스트(D76): 이름이 비었거나(공백만) 20자를 넘을 때. */
    LIST_NAME_INVALID(HttpStatus.BAD_REQUEST, "리스트 이름은 1자 이상 20자 이하로 입력해 주세요."),
    /** 내 리스트(D76): 같은 이름(대소문자 구분 없이)의 리스트가 이미 있을 때. */
    LIST_NAME_DUPLICATE(HttpStatus.BAD_REQUEST, "같은 이름의 리스트가 이미 있습니다. 다른 이름을 입력해 주세요."),
    /** 내 리스트(D76): 리스트 수 상한(설정 list.max_lists)에 도달했을 때. */
    LIST_LIMIT(HttpStatus.BAD_REQUEST, "더 이상 리스트를 만들 수 없습니다. 쓰지 않는 리스트를 지운 뒤 다시 시도해 주세요."),
    /** 내 리스트(D76): 리스트 하나에 담을 수 있는 곡 수 상한(설정 list.max_items)에 도달했을 때. */
    LIST_ITEMS_LIMIT(HttpStatus.BAD_REQUEST, "이 리스트에는 더 이상 곡을 담을 수 없습니다. 담긴 곡을 뺀 뒤 다시 시도해 주세요."),
    /** 다음 시즌 변경 적용(D135): 화면이 본 뒤에 변경이 달라졌거나 이미 적용됐을 때. */
    NEXT_SEASON_CHANGED(HttpStatus.CONFLICT, "변경 목록이 달라졌습니다. 개수를 다시 확인한 뒤 적용해 주세요."),
    /** 다음 시즌 변경 되돌리기(D135): 마지막 적용이 아니거나 이미 되돌렸을 때. */
    NEXT_SEASON_REVERT_GONE(HttpStatus.CONFLICT, "되돌릴 수 있는 적용이 없습니다. 화면을 새로 고쳐 확인해 주세요."),
    RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS, "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요."),
    /** 사진 입력(D55): 이번 주(최근 7일) 한도 또는 오늘 전체 한도를 다 썼을 때. 상태 API가 언제 풀리는지 알려 준다. */
    RECOGNIZE_LIMIT(HttpStatus.TOO_MANY_REQUESTS, "사진 인식 한도를 모두 사용했습니다. 나중에 다시 시도해 주세요."),
    /** 사진 입력(D55): 꺼져 있거나 외부 인식 서비스를 쓸 수 없을 때(키 없음, 응답 실패). 이 경우 한도는 쓰지 않거나 이미 쓴 것으로 센다. */
    RECOGNIZE_UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE, "지금은 사진을 인식할 수 없습니다. 직접 입력해 주세요."),
    /** 사진 입력(D55): 사진 형식이 아니거나 너무 큰 파일. */
    RECOGNIZE_BAD_IMAGE(HttpStatus.BAD_REQUEST, "사진 파일(JPEG·PNG·WebP, 1MB 이하)을 올려 주세요."),
    /** 재킷 가져오기(D54): WebP가 아니거나, 50KB·256px를 넘거나, 곡 id와 이미지 개수가 맞지 않을 때. */
    JACKET_BAD_IMAGE(HttpStatus.BAD_REQUEST, "재킷 이미지(WebP, 50KB·256px 이하)를 올려 주세요."),
    INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "서버에 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.");

    private final HttpStatus status;
    private final String message;

    ErrorCode(HttpStatus status, String message) {
        this.status = status;
        this.message = message;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getMessage() {
        return message;
    }

    /** 스프링 MVC가 던지는 표준 예외(404, 405, 415 등)를 우리 형식으로 바꿀 때 상태 코드로 종류를 정한다. */
    public static ErrorCode fromStatus(int status) {
        if (status == 404) {
            return NOT_FOUND;
        }
        if (status >= 400 && status < 500) {
            return BAD_REQUEST;
        }
        return INTERNAL_ERROR;
    }
}
