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
 * 다음 시즌 레이팅 미리보기 API(D131, D132로 테스터에게도 연다). 읽기 전용이라 감사 로그를 남기지 않는다.
 *
 * 대상은 토큰의 본인뿐이다. 유저 id를 받는 파라미터를 두지 않아 다른 사람의 기록을 볼 길이 없다.
 * 여기서는 로그인만 확인한다. 테스터인지는 역할로 알 수 없어서 서비스가 TesterAccessPolicy로 판단한다(아니면 403).
 */
@RestController
@RequestMapping("/api/v1/next-season-rating")
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class NextSeasonRatingController {

    private final NextSeasonRatingService nextSeasonRatingService;

    /** 목록은 최대 50채보로 고정이라(늘어나지 않는다) 내 레이팅 목록처럼 페이지네이션을 두지 않는다. */
    @GetMapping
    public NextSeasonRatingResponse preview(@AuthenticationPrincipal AuthenticatedUser actor) {
        return nextSeasonRatingService.preview(actor.id());
    }
}
