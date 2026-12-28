package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

/** 시험 기능의 허용 조건(D132): 활성 유저이고 (테스터 또는 ADMIN 이상). */
class TesterAccessPolicyTest {

    private final UserRepository users = Mockito.mock(UserRepository.class);
    private final TesterAccessPolicy policy = new TesterAccessPolicy(users);

    private User stored(Role role) {
        User user = User.create("sub-1", "u1@example.com", null, role);
        when(users.findById(1L)).thenReturn(Optional.of(user));
        return user;
    }

    private void assertForbidden(Long userId) {
        assertThatThrownBy(() -> policy.require(userId))
                .isInstanceOfSatisfying(ApiException.class, e -> org.assertj.core.api.Assertions.assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN));
    }

    @Test
    void 테스터와_ADMIN과_ROOT만_통과한다() {
        User user = stored(Role.USER);
        assertForbidden(1L);
        user.grantTester();
        assertThatCode(() -> policy.require(1L)).doesNotThrowAnyException();
        user.revokeTester();   // 끄면 다음 판단부터 바로 막힌다
        assertForbidden(1L);

        for (Role role : new Role[] {Role.ADMIN, Role.ROOT}) {
            stored(role);
            assertThatCode(() -> policy.require(1L)).doesNotThrowAnyException();
        }
    }

    @Test
    void 차단됐거나_없는_유저는_테스터여도_막힌다() {
        User user = stored(Role.USER);
        user.grantTester();
        user.block();
        assertForbidden(1L);

        when(users.findById(2L)).thenReturn(Optional.empty());
        assertForbidden(2L);
        assertForbidden(null);
    }
}
