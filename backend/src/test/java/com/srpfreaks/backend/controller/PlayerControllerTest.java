package com.srpfreaks.backend.controller;

import com.srpfreaks.backend.common.error.GlobalExceptionHandler;
import com.srpfreaks.backend.dto.MyPlayerRankResponse;
import com.srpfreaks.backend.dto.PlayerSummaryResponse;
import com.srpfreaks.backend.dto.SkillResponse.PlayerTierResponse;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.security.AuthenticatedUser;
import com.srpfreaks.backend.service.PlayerService;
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
import java.time.Clock;

import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 내 순위(`/players/me`)의 요청 처리: 사용자 id는 토큰에서만 쓰고, `/players/{userId}`(상세)와 섞이지 않는다.
 * 비로그인 401은 EndpointAuthSweepTest가 모든 비공개 경로에 대해 점검한다.
 * 이 경로가 공개 읽기 경로가 아니라는 것은 PublicReadPathsTest가 확인한다.
 */
class PlayerControllerTest {

    private static final long USER = 7L;

    private final PlayerService service = Mockito.mock(PlayerService.class);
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
        mvc = MockMvcBuilders.standaloneSetup(new PlayerController(service))
                .setCustomArgumentResolvers(principal)
                .setControllerAdvice(new GlobalExceptionHandler(Clock.systemUTC()))
                .build();
    }

    @Test
    void 토큰의_본인_id로만_조회하고_다른_id를_보내도_무시한다() throws Exception {
        when(service.myRank(USER)).thenReturn(new MyPlayerRankResponse(new PlayerSummaryResponse(USER, 27, "예시닉",
                new PlayerTierResponse("WHITE", "White", 0, "Gray", 500), new BigDecimal("4122.40"))));

        mvc.perform(get("/api/v1/players/me").param("userId", "99"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.player.userId").value(USER))
                .andExpect(jsonPath("$.player.rank").value(27));

        verify(service).myRank(USER);
        verify(service, never()).detail(anyLong());
    }

    @Test
    void 비공개면_200이고_값이_없다() throws Exception {
        when(service.myRank(USER)).thenReturn(MyPlayerRankResponse.notListed());

        mvc.perform(get("/api/v1/players/me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.player.rank").doesNotExist());
    }
}
