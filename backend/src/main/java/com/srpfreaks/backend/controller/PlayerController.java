package com.srpfreaks.backend.controller;

import com.srpfreaks.backend.dto.MyPlayerRankResponse;
import com.srpfreaks.backend.dto.PageResponse;
import com.srpfreaks.backend.dto.PlayerDetailResponse;
import com.srpfreaks.backend.dto.PlayerSummaryResponse;
import com.srpfreaks.backend.security.AuthenticatedUser;
import com.srpfreaks.backend.service.PlayerService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 유저 목록·상세 API (D26). 로그인 없이도 부를 수 있고(D43, PublicReadPaths) 읽기 전용이다.
 * 공개를 켠 유저만 나오고, 응답에는 이메일·역할·Google ID가 없다.
 * 예외로 `/players/me`(내 순위)는 로그인이 필요하다: PublicReadPaths는 숫자 id만 열어서 이 경로는 공개가 아니다.
 */
@RestController
@RequestMapping("/api/v1/players")
@RequiredArgsConstructor
public class PlayerController {

    private final PlayerService playerService;

    @GetMapping
    public PageResponse<PlayerSummaryResponse> list(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "" + PlayerService.DEFAULT_PAGE_SIZE) int size) {
        return playerService.list(page, size);
    }

    /** 공개 목록에서의 내 줄. 누구인지는 토큰에서만 정하고, 비공개면 player가 null이다. */
    @GetMapping("/me")
    public MyPlayerRankResponse myRank(@AuthenticationPrincipal AuthenticatedUser user) {
        return playerService.myRank(user.id());
    }

    @GetMapping("/{userId}")
    public PlayerDetailResponse detail(@PathVariable Long userId) {
        return playerService.detail(userId);
    }
}
