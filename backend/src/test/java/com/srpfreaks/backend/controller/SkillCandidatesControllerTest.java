package com.srpfreaks.backend.controller;

import com.srpfreaks.backend.dto.RatingCandidatesResponse;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.security.AuthenticatedUser;
import com.srpfreaks.backend.service.PlayLevelEstimator;
import com.srpfreaks.backend.service.SkillService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.core.MethodParameter;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

import java.math.BigDecimal;
import java.util.List;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 후보곡 API의 요청 처리: 사용자 id는 토큰(principal)에서만 쓰고 요청 값은 받지 않는다(다른 사람 id를 보내도 무시된다).
 * 로그인 없이 부르면 401인지는 EndpointAuthSweepTest(Testcontainers)가 모든 /api/v1 경로에 대해 점검하고,
 * 공개 읽기 경로에 들어 있지 않은 것은 PublicReadPathsTest가 확인한다.
 */
class SkillCandidatesControllerTest {

    private static final long USER = 7L;

    private final SkillService service = Mockito.mock(SkillService.class);
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        HandlerMethodArgumentResolver principal = new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return parameter.hasParameterAnnotation(AuthenticationPrincipal.class);
            }

            @Override
            public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer container,
                                          NativeWebRequest request, WebDataBinderFactory binderFactory) {
                return new AuthenticatedUser(USER, Role.USER);
            }
        };
        mvc = MockMvcBuilders.standaloneSetup(new SkillController(service, Mockito.mock(PlayLevelEstimator.class)))
                .setCustomArgumentResolvers(principal)
                .build();
    }

    @Test
    void 토큰의_본인_id로만_조회하고_응답에_유저_식별_정보가_없다() throws Exception {
        when(service.ratingCandidates(USER)).thenReturn(new RatingCandidatesResponse(
                new RatingCandidatesResponse.Group(new BigDecimal("198.00"), List.of()),
                new RatingCandidatesResponse.Group(null, List.of())));

        mvc.perform(get("/api/v1/skills/me/candidates").param("userId", "99"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.single.entryLine").value(198.00))
                .andExpect(jsonPath("$.single.items").isEmpty())
                .andExpect(jsonPath("$.other.entryLine").isEmpty())
                .andExpect(jsonPath("$.userId").doesNotExist())
                .andExpect(jsonPath("$.nickname").doesNotExist());

        verify(service).ratingCandidates(USER);
    }
}
