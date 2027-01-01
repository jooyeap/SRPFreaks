package com.srpfreaks.backend.controller;

import com.srpfreaks.backend.dto.NextSeasonChangeRequest;
import com.srpfreaks.backend.dto.NextSeasonChartResponse;
import com.srpfreaks.backend.dto.NextSeasonSongResponse;
import com.srpfreaks.backend.dto.PageResponse;
import com.srpfreaks.backend.security.AuthenticatedUser;
import com.srpfreaks.backend.service.NextSeasonChangeService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 다음 시즌에 바꿀 난이도·속성·추천도·레이팅 반영 입력(D135, ADMIN 이상). 지금 서열표는 바뀌지 않는다. */
@RestController
@RequestMapping("/api/v1/admin/next-season-changes")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class NextSeasonChangeAdminController {

    private final NextSeasonChangeService nextSeasonChangeService;

    /** 바꿀 채보 찾기. 채보마다 지금 값과 다음 시즌 값을 함께 준다. */
    @GetMapping("/charts")
    public PageResponse<NextSeasonSongResponse> charts(
            @AuthenticationPrincipal AuthenticatedUser actor,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "" + NextSeasonChangeService.DEFAULT_SONG_SIZE) int size) {
        return nextSeasonChangeService.searchCharts(actor.id(), q, page, size);
    }

    @PutMapping("/{songDifficultyId}")
    public NextSeasonChartResponse save(@AuthenticationPrincipal AuthenticatedUser actor, @PathVariable Long songDifficultyId,
                                        @Valid @RequestBody NextSeasonChangeRequest request) {
        return nextSeasonChangeService.save(actor.id(), songDifficultyId, request);
    }

    @DeleteMapping("/{songDifficultyId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancel(@AuthenticationPrincipal AuthenticatedUser actor, @PathVariable Long songDifficultyId) {
        nextSeasonChangeService.cancel(actor.id(), songDifficultyId);
    }
}
