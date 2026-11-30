package com.srpfreaks.backend.controller;

import com.srpfreaks.backend.dto.PlayLevelResponse;
import com.srpfreaks.backend.dto.RatingCandidatesResponse;
import com.srpfreaks.backend.dto.SkillResponse;
import com.srpfreaks.backend.security.AuthenticatedUser;
import com.srpfreaks.backend.service.PlayLevelEstimator;
import com.srpfreaks.backend.service.SkillService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 내 레이팅 API. 로그인한 사용자가 "본인" 목록만 본다(경로가 /me이고 사용자 id를 요청에서 받지 않는다).
 * 다른 사용자의 레이팅을 보는 기능(랭킹·비교)은 보류 상태라 만들지 않는다 (D15).
 */
@RestController
@RequestMapping("/api/v1/skills")
@RequiredArgsConstructor
public class SkillController {

    private final SkillService skillService;
    private final PlayLevelEstimator playLevelEstimator;

    @GetMapping("/me")
    public SkillResponse me(@AuthenticationPrincipal AuthenticatedUser user) {
        return skillService.mySkill(user.id());
    }

    /** 내 평소 난이도(레이팅 목록 평균). 본인 값만 돌려주고 사용자 id를 요청에서 받지 않는다. */
    @GetMapping("/me/play-level")
    public PlayLevelResponse myPlayLevel(@AuthenticationPrincipal AuthenticatedUser user) {
        return PlayLevelResponse.from(playLevelEstimator.estimate(user.id()));
    }

    /**
     * 레이팅 목록에 들어가지 못한 후보곡(단일 16~25위, 그 외 26~35위). 읽기 전용, 요청 값 없음, 사용자 id는 토큰에서만.
     * 그룹당 최대 10곡 고정이라 페이지네이션이 필요 없다(내 레이팅 목록 /me와 같은 고정 크기 응답). 공개 읽기 경로에 넣지 않았다.
     */
    @GetMapping("/me/candidates")
    public RatingCandidatesResponse myCandidates(@AuthenticationPrincipal AuthenticatedUser user) {
        return skillService.ratingCandidates(user.id());
    }
}
