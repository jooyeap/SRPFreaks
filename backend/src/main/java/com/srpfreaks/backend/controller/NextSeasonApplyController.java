package com.srpfreaks.backend.controller;

import com.srpfreaks.backend.dto.NextSeasonApplyRequest;
import com.srpfreaks.backend.dto.NextSeasonApplyResponse;
import com.srpfreaks.backend.dto.NextSeasonApplyStatusResponse;
import com.srpfreaks.backend.dto.NextSeasonRevertResponse;
import com.srpfreaks.backend.security.AuthenticatedUser;
import com.srpfreaks.backend.service.NextSeasonApplyService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 다음 시즌 변경을 지금 서열표에 적용하고 되돌리기(D135). 모든 유저의 점수가 바뀌므로 ROOT만 부른다. */
@RestController
@RequestMapping("/api/v1/admin/next-season-applies")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ROOT')")
public class NextSeasonApplyController {

    private final NextSeasonApplyService nextSeasonApplyService;

    @GetMapping("/status")
    public NextSeasonApplyStatusResponse status(@AuthenticationPrincipal AuthenticatedUser actor) {
        return nextSeasonApplyService.status(actor.id());
    }

    @PostMapping
    public NextSeasonApplyResponse apply(@AuthenticationPrincipal AuthenticatedUser actor,
                                         @Valid @RequestBody NextSeasonApplyRequest request) {
        return nextSeasonApplyService.apply(actor.id(), request.version());
    }

    @PostMapping("/{applyId}/revert")
    public NextSeasonRevertResponse revert(@AuthenticationPrincipal AuthenticatedUser actor, @PathVariable Long applyId) {
        return nextSeasonApplyService.revert(actor.id(), applyId);
    }
}
