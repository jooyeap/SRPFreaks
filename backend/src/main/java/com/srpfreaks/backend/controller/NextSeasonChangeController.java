package com.srpfreaks.backend.controller;

import com.srpfreaks.backend.dto.NextSeasonChangeCountsResponse;
import com.srpfreaks.backend.dto.NextSeasonChangeResponse;
import com.srpfreaks.backend.dto.PageResponse;
import com.srpfreaks.backend.security.AuthenticatedUser;
import com.srpfreaks.backend.service.NextSeasonChangeService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 다음 시즌에 바뀔 예정인 난이도·속성·추천도·레이팅 반영 조회(D135). 공개 경로가 아니다.
 * 여기서는 로그인만 확인하고, 테스터인지는 서비스가 TesterAccessPolicy로 판단한다(아니면 403).
 */
@RestController
@RequestMapping("/api/v1/next-season-changes")
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class NextSeasonChangeController {

    private final NextSeasonChangeService nextSeasonChangeService;

    @GetMapping
    public PageResponse<NextSeasonChangeResponse> changes(
            @AuthenticationPrincipal AuthenticatedUser actor,
            @RequestParam(defaultValue = "ALL") NextSeasonChangeService.Filter filter,
            @RequestParam(required = false) Long songId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "" + NextSeasonChangeService.DEFAULT_PAGE_SIZE) int size) {
        return nextSeasonChangeService.changes(actor.id(), filter, songId, page, size);
    }

    @GetMapping("/counts")
    public NextSeasonChangeCountsResponse counts(@AuthenticationPrincipal AuthenticatedUser actor) {
        return nextSeasonChangeService.counts(actor.id());
    }
}
