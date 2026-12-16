package com.srpfreaks.backend.config;

import org.junit.jupiter.api.Test;
import org.springframework.security.access.hierarchicalroles.RoleHierarchy;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SecurityConfigTest {

    private List<String> reachable(String role) {
        RoleHierarchy hierarchy = SecurityConfig.roleHierarchy();
        return hierarchy.getReachableGrantedAuthorities(List.of(new SimpleGrantedAuthority(role))).stream()
                .map(GrantedAuthority::getAuthority).toList();
    }

    @Test
    void ROOT는_ADMIN과_USER_권한을_포함한다() {
        assertThat(reachable("ROLE_ROOT")).contains("ROLE_ROOT", "ROLE_ADMIN", "ROLE_USER");
    }

    @Test
    void ADMIN은_USER를_포함하지만_ROOT는_아니다() {
        assertThat(reachable("ROLE_ADMIN")).contains("ROLE_ADMIN", "ROLE_USER").doesNotContain("ROLE_ROOT");
    }

    @Test
    void USER는_자기_권한만_갖는다() {
        assertThat(reachable("ROLE_USER")).containsExactly("ROLE_USER");
    }

    @Test
    void CORS_허용_Origin에_와일드카드가_있으면_시작하지_못한다() {
        AppProperties props = new AppProperties();
        props.getCors().setAllowedOrigins(List.of("*"));

        assertThatThrownBy(() -> new SecurityConfig().corsConfigurationSource(props))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void 가져오기_기능을_닫아_둘_때_ROOT만_부를_수_있는_경로는_사이트_화면용_API뿐이다() {
        assertThat(SecurityConfig.isImportRootGatedPath("/api/v1/record-imports/preview")).isTrue();
        assertThat(SecurityConfig.isImportRootGatedPath("/api/v1/record-imports/commit")).isTrue();
        assertThat(SecurityConfig.isImportRootGatedPath("/api/v1/users/me")).isFalse();
        assertThat(SecurityConfig.isImportRootGatedPath("/api/v1/record-imports")).isFalse();
        // 제거된 옛 토큰 경로는 더 이상 특별 취급하지 않는다(없는 경로라 일반 규칙대로 인증이 필요하다)
        assertThat(SecurityConfig.isImportRootGatedPath("/api/v1/import-token")).isFalse();
        assertThat(SecurityConfig.isImportRootGatedPath("/api/v1/imports/recent-plays")).isFalse();
    }

    @Test
    void 가져오기_차단_스위치는_인코딩된_글자가_섞인_경로도_같은_경로로_본다() {
        org.springframework.mock.web.MockHttpServletRequest encoded =
                new org.springframework.mock.web.MockHttpServletRequest("POST", "/api/v1/record-imports/%70review");
        org.springframework.mock.web.MockHttpServletRequest encodedPrefix =
                new org.springframework.mock.web.MockHttpServletRequest("POST", "/api/v1/%72ecord-imports/preview");
        org.springframework.mock.web.MockHttpServletRequest other =
                new org.springframework.mock.web.MockHttpServletRequest("POST", "/api/v1/users/%6de");

        assertThat(SecurityConfig.isImportRootGatedRequest(encoded)).isTrue();
        assertThat(SecurityConfig.isImportRootGatedRequest(encodedPrefix)).isTrue();
        assertThat(SecurityConfig.isImportRootGatedRequest(other)).isFalse();
    }

    @Test
    void 클래스_기본값은_닫힘이고_운영_설정이_연다() {
        assertThat(new AppProperties().getImportApi().isEnabled()).isFalse();
    }

    @Test
    void 요청_제한은_로그인은_엄격하게_재발급은_넉넉하게_둔다() {
        AppProperties.RateLimit limits = new AppProperties().getRateLimit();
        // 로그인은 무차별 대입 대상이라 작게, 재발급은 화면을 열 때마다 불리고 공용 IP(오락실)를 고려해 크게
        assertThat(limits.getAuthPerMinute()).isEqualTo(10);
        assertThat(limits.getRefreshPerMinute()).isEqualTo(60);
        assertThat(limits.getRefreshPerMinute()).isGreaterThan(limits.getAuthPerMinute());
    }
}
