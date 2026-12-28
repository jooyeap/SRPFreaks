package com.srpfreaks.backend.security;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 비로그인 공개 읽기 목록(D43): 읽기 GET만 정확히 열리고, 쓰기·관리·개인 경로는 열리지 않는다. */
class PublicReadPathsTest {

    @Test
    void 공지_곡_서열표_유저_목록의_GET은_열린다() {
        for (String uri : new String[] {
                "/api/v1/notices", "/api/v1/notices/12",
                "/api/v1/songs", "/api/v1/songs/5", "/api/v1/songs/suggest", "/api/v1/songs/chart-folders", "/api/v1/songs/charts",
                "/api/v1/songs/5/tier-history", "/api/v1/songs/jackets", "/api/v1/songs/tier-changes",
                "/api/v1/players", "/api/v1/players/3",
                "/api/v1/difficulty-tables", "/api/v1/difficulty-tables/1/entries"}) {
            assertThat(PublicReadPaths.matches("GET", uri)).as(uri).isTrue();
        }
    }

    @Test
    void GET이_아니면_열리지_않는다() {
        for (String method : new String[] {"POST", "PUT", "PATCH", "DELETE"}) {
            assertThat(PublicReadPaths.matches(method, "/api/v1/songs")).as(method).isFalse();
            assertThat(PublicReadPaths.matches(method, "/api/v1/notices/1")).as(method).isFalse();
        }
    }

    @Test
    void 관리자_개인_경로와_비슷한_이름은_열리지_않는다() {
        for (String uri : new String[] {
                "/api/v1/songs/title-check",          // 관리자 전용
                "/api/v1/songs/5/difficulties", "/api/v1/songs/abc/tier-history", "/api/v1/songs/5/tier-history/1", "/api/v1/songs/tier-changes/1",
                "/api/v1/admin/notices", "/api/v1/admin/songs",
                "/api/v1/users/me", "/api/v1/records", "/api/v1/skill", "/api/v1/setlist", "/api/v1/suggestions",
                "/api/v1/notices/abc", "/api/v1/players/me", "/api/v1/songs/", "/api/v1/songs/5/",
                "/api/v1/difficulty-tables/1", "/api/v1/difficulty-tables/1/entries/9",
                "/api/v1/noticesX", "/api/v1/peer-stats",
                "/api/v1/players/2/compare/summary", "/api/v1/players/2/compare/summary/TRIPLE",   // 라이벌 대시보드 집계(D67)는 로그인 필요
                "/api/v1/skills/me", "/api/v1/skills/me/simulate",                                  // 내 레이팅·시뮬레이션(D71)은 로그인 필요
                "/api/v1/skills/me/weakness", "/api/v1/skills/me/candidates",                       // 약점 분석(D72)·후보곡(D110)도 로그인 필요
                "/api/v1/difficulties/12/ranking", "/api/v1/difficulties/12", "/api/v1/difficulties/abc/ranking",   // 곡별 순위(D74)는 로그인 전용(새 공개 경로 없음)
                "/api/v1/me/lists", "/api/v1/me/lists/3", "/api/v1/me/lists/3/items", "/api/v1/me/lists/abc",   // 내 리스트(D76)는 로그인 전용(공유 링크·공개 경로 없음)
                "/api/v1/admin/chart-stats/deviation", "/api/v1/admin/chart-stats/popularity", "/api/v1/admin/chart-stats/folders",      // 서열표 분석(D77)은 ADMIN 이상만(새 공개 경로 없음)
                "/api/v1/admin/chart-stats/undecided", "/api/v1/admin/chart-stats/folder-distribution", "/api/v1/admin/chart-stats/charts/12/summary", "/api/v1/admin/chart-stats/charts/12/detail", "/api/v1/admin/chart-stats/charts/12/players?bin=ss", "/api/v1/admin/chart-stats/folders/6.4/users/3/records", "/api/v1/admin/chart-stats/charts/12/players",
                "/api/v1/admin/dashboard", "/api/v1/admin/dashboard?days=30",                                                              // 관리자 대시보드(D80)는 ROOT만(새 공개 경로 없음)
                "/api/v1/next-season-rating", "/api/v1/next-season-rating/testers", "/api/v1/next-season-rating/testers/3", "/api/v1/admin/next-season-rating",   // 다음 시즌 미리보기(D131·D132)는 테스터와 ADMIN 이상, 본인 기록만
                "/actuator/health", "/error"}) {
            assertThat(PublicReadPaths.matches("GET", uri)).as(uri).isFalse();
        }
    }

    @Test
    void 요청_객체로_판단할_때는_디코딩된_경로를_쓴다() {
        org.springframework.mock.web.MockHttpServletRequest encoded =
                new org.springframework.mock.web.MockHttpServletRequest("GET", "/api/v1/%73ongs/charts");
        org.springframework.mock.web.MockHttpServletRequest notPublic =
                new org.springframework.mock.web.MockHttpServletRequest("GET", "/api/v1/%73kills/me");

        assertThat(PublicReadPaths.matches(encoded)).isTrue();
        assertThat(PublicReadPaths.matches(notPublic)).isFalse();
    }
}
