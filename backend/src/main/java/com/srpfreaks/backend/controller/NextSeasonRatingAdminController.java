package com.srpfreaks.backend.controller;

import com.srpfreaks.backend.dto.NextSeasonRatingResponse;
import com.srpfreaks.backend.security.AuthenticatedUser;
import com.srpfreaks.backend.service.NextSeasonRatingService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 다음 시즌 레이팅 미리보기 API(D131, ROOT·ADMIN). 읽기 전용이라 감사 로그를 남기지 않는다.
 *
 * 대상은 토큰의 본인뿐이다. 유저 id를 받는 파라미터를 두지 않아 다른 사람의 기록을 볼 길이 없다.
 * 권한은 세 겹이다: 주소 규칙(/api/v1/admin/**), 이 클래스의 @PreAuthorize, 서비스의 DB 역할 확인.
 */
@RestController
@RequestMapping("/api/v1/admin/next-season-rating")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class NextSeasonRatingAdminController {

    private final NextSeasonRatingService nextSeasonRatingService;

    /** 목록은 최대 50채보로 고정이라(늘어나지 않는다) 내 레이팅 목록처럼 페이지네이션을 두지 않는다. */
    @GetMapping
    public NextSeasonRatingResponse preview(@AuthenticationPrincipal AuthenticatedUser actor) {
        return nextSeasonRatingService.preview(actor.id());
    }
}
