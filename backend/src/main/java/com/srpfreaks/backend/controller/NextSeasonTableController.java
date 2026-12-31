package com.srpfreaks.backend.controller;

import com.srpfreaks.backend.dto.NextSeasonTierGroupResponse;
import com.srpfreaks.backend.dto.PageResponse;
import com.srpfreaks.backend.security.AuthenticatedUser;
import com.srpfreaks.backend.service.DifficultyTableViewService;
import com.srpfreaks.backend.service.NextSeasonTableService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 다음 시즌 모드의 서열표(D135). 공개 경로가 아니고, 테스터인지는 서비스가 TesterAccessPolicy로 판단한다(아니면 403). */
@RestController
@RequestMapping("/api/v1/next-season-table")
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class NextSeasonTableController {

    private final NextSeasonTableService nextSeasonTableService;

    @GetMapping("/entries")
    public PageResponse<NextSeasonTierGroupResponse> entries(
            @AuthenticationPrincipal AuthenticatedUser actor,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "" + DifficultyTableViewService.DEFAULT_PAGE_SIZE) int size) {
        return nextSeasonTableService.entries(actor.id(), page, size);
    }
}
