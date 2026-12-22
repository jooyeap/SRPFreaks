package com.srpfreaks.backend.security;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.util.UrlPathHelper;

/**
 * 요청 경로를 비교할 때 쓰는 단일 기준.
 *
 * 왜 getRequestURI()를 직접 쓰지 않는가: getRequestURI()는 퍼센트 인코딩을 풀기 전의 원본이다.
 * 반면 스프링 MVC의 컨트롤러 매칭과 시큐리티의 경로 매처는 디코딩된 경로로 판단한다.
 * 필터가 원본으로 비교하면 "필터는 대상이 아니라고 보는데 컨트롤러는 그 경로로 처리하는" 어긋남이 생겨
 * 요청 제한이나 접근 스위치를 건너뛸 수 있다. 그래서 컨텍스트 경로를 뺀 뒤 디코딩·정규화한 값으로 통일한다.
 * (StrictHttpFirewall이 이미 거절하는 형태는 여기까지 오지 않는다. 이 메서드는 그 뒤에 남는 형태를 맞춘다.)
 */
public final class RequestPaths {

    private RequestPaths() {
    }

    /** 컨텍스트 경로를 뺀 디코딩·정규화된 경로. 필터와 접근 규칙의 경로 비교는 모두 이 값을 쓴다. */
    public static String decodedPath(HttpServletRequest request) {
        return UrlPathHelper.defaultInstance.getPathWithinApplication(request);
    }
}
