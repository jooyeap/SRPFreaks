package com.srpfreaks.backend.controller;

import com.srpfreaks.backend.dto.NextSeasonCandidatesResponse;
import com.srpfreaks.backend.dto.NextSeasonChartsResponse;
import com.srpfreaks.backend.dto.NextSeasonPreviewResponse;
import com.srpfreaks.backend.dto.NextSeasonRatingResponse;
import com.srpfreaks.backend.dto.NextSeasonTesterDetailResponse;
import com.srpfreaks.backend.dto.NextSeasonTesterResponse;
import com.srpfreaks.backend.dto.PageResponse;
import com.srpfreaks.backend.security.AuthenticatedUser;
import com.srpfreaks.backend.service.NextSeasonRatingService;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;

/**
 * 다음 시즌 레이팅 미리보기 API(D131, D132로 테스터에게도 연다). 읽기 전용이라 감사 로그를 남기지 않는다.
 *
 * 본인용(`GET /`)은 유저 id를 받지 않는다. 다른 사람의 것은 `/testers`로만 보고, 보는 사람과 대상이 모두 정책을 통과해야 한다.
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

    /** 목록 바로 다음 순위의 후보곡(D133). 그룹당 최대 10곡 고정이라 페이지네이션이 없다. */
    @GetMapping("/candidates")
    public NextSeasonCandidatesResponse candidates(@AuthenticationPrincipal AuthenticatedUser actor) {
        return nextSeasonRatingService.candidates(actor.id());
    }

    /** 기준 난이도 하나에 속한 내 채보의 점수(D133). */
    @GetMapping("/charts")
    public NextSeasonChartsResponse charts(@AuthenticationPrincipal AuthenticatedUser actor, @RequestParam BigDecimal tier) {
        return nextSeasonRatingService.charts(actor.id(), tier);
    }

    /** 입력 중인 기록의 예상(D133). 저장하지 않는다. */
    @GetMapping("/preview")
    public NextSeasonPreviewResponse previewRecord(
            @AuthenticationPrincipal AuthenticatedUser actor,
            @RequestParam Long songDifficultyId,
            @RequestParam
            @DecimalMin(value = "0.00", message = "달성률은 0.00 이상이어야 합니다.")
            @DecimalMax(value = "100.00", message = "달성률은 100.00 이하여야 합니다.")
            @Digits(integer = 3, fraction = 2, message = "달성률은 소수 둘째 자리까지만 입력할 수 있습니다.") BigDecimal achievement,
            @RequestParam(defaultValue = "false") boolean fullCombo) {
        return nextSeasonRatingService.previewRecord(actor.id(), songDifficultyId, achievement, fullCombo);
    }

    /** 서로 볼 수 있는 사람들의 순위 목록. 정책 밖의 사람이 부르면 403. */
    @GetMapping("/testers")
    public PageResponse<NextSeasonTesterResponse> testers(@AuthenticationPrincipal AuthenticatedUser actor,
                                                          @RequestParam(defaultValue = "0") int page,
                                                          @RequestParam(defaultValue = "" + NextSeasonRatingService.DEFAULT_PAGE_SIZE) int size) {
        return nextSeasonRatingService.testers(actor.id(), page, size);
    }

    /** 한 사람의 점수와 목록. 대상이 정책 밖이면(표시 꺼짐·차단·없음) 404. */
    @GetMapping("/testers/{userId}")
    public NextSeasonTesterDetailResponse tester(@AuthenticationPrincipal AuthenticatedUser actor, @PathVariable Long userId) {
        return nextSeasonRatingService.tester(actor.id(), userId);
    }
}
