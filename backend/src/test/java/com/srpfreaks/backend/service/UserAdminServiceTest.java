package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.dto.AdminUserResponse;
import com.srpfreaks.backend.entity.AuditLog;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.entity.UserStatus;
import com.srpfreaks.backend.repository.AuditLogRepository;
import com.srpfreaks.backend.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class UserAdminServiceTest {

    @Mock UserRepository userRepository;
    @Mock AuditLogRepository auditLogRepository;

    UserAdminService service;
    User root;
    User member;

    private User user(long id, String nickname, Role role) {
        User user = User.create("sub-" + id, "u" + id + "@example.com", nickname, role);
        ReflectionTestUtils.setField(user, "id", id);
        return user;
    }

    @BeforeEach
    void setUp() {
        service = new UserAdminService(userRepository, auditLogRepository);
        root = user(1, "ルート", Role.ROOT);
        member = user(2, "メンバー", Role.USER);
        lenient().when(userRepository.findById(1L)).thenReturn(Optional.of(root));
        lenient().when(userRepository.findById(2L)).thenReturn(Optional.of(member));
        lenient().when(userRepository.getReferenceById(1L)).thenReturn(root);
    }

    private void assertRejected(Long userId, Role role, ErrorCode expected) {
        assertThatThrownBy(() -> service.changeRole(1L, userId, role))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getErrorCode()).isEqualTo(expected));
        verify(auditLogRepository, never()).save(any(AuditLog.class));
    }

    @Test
    void 목록은_이메일을_포함하고_google_sub는_내보내지_않는다() {
        when(userRepository.findAllByOrderByIdAsc(any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(root, member), PageRequest.of(0, 30), 2));

        var page = service.list(0, 30, null);

        assertThat(page.content()).extracting(AdminUserResponse::email).containsExactly("u1@example.com", "u2@example.com");
        assertThat(page.content().get(1).role()).isEqualTo(Role.USER);
        assertThat(AdminUserResponse.class.getRecordComponents())
                .extracting(c -> c.getName()).doesNotContain("googleSub");
    }

    @Test
    void 검색어가_있으면_닉네임_이메일_검색_쿼리를_쓰고_앞뒤_공백은_뗀다() {
        when(userRepository.findByNicknameContainingIgnoreCaseOrEmailContainingIgnoreCaseOrderByIdAsc(
                eq("メンバー"), eq("メンバー"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(member), PageRequest.of(0, 10), 1));

        var page = service.list(0, 10, "  メンバー  ");

        assertThat(page.content()).extracting(AdminUserResponse::nickname).containsExactly("メンバー");
        verify(userRepository, never()).findAllByOrderByIdAsc(any(Pageable.class));
    }

    @Test
    void 검색어가_비었거나_공백뿐이면_전체_목록을_준다() {
        when(userRepository.findAllByOrderByIdAsc(any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(root, member), PageRequest.of(0, 10), 2));

        assertThat(service.list(0, 10, "   ").content()).hasSize(2);
        assertThat(service.list(0, 10, "").content()).hasSize(2);
        assertThat(service.list(0, 10, null).content()).hasSize(2);
    }

    @Test
    void 너무_긴_검색어는_최대_길이로_자른다() {
        String longKeyword = "a".repeat(UserAdminService.MAX_KEYWORD_LENGTH + 30);
        String cut = "a".repeat(UserAdminService.MAX_KEYWORD_LENGTH);
        when(userRepository.findByNicknameContainingIgnoreCaseOrEmailContainingIgnoreCaseOrderByIdAsc(
                eq(cut), eq(cut), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(), PageRequest.of(0, 10), 0));

        assertThat(service.list(0, 10, longKeyword).content()).isEmpty();
    }

    @Test
    void USER를_ADMIN으로_올리면_저장하고_감사_로그를_남긴다() {
        AdminUserResponse response = service.changeRole(1L, 2L, Role.ADMIN);

        assertThat(response.role()).isEqualTo(Role.ADMIN);
        assertThat(member.getRole()).isEqualTo(Role.ADMIN);
        ArgumentCaptor<AuditLog> captor = ArgumentCaptor.forClass(AuditLog.class);
        verify(auditLogRepository).save(captor.capture());
        AuditLog log = captor.getValue();
        assertThat(log.getAction()).isEqualTo("USER_ROLE_CHANGE");
        assertThat(log.getTargetId()).isEqualTo("2");
        assertThat(log.getDetail()).containsEntry("before", "USER").containsEntry("after", "ADMIN");
        assertThat(log.getDetail().toString()).doesNotContain("@"); // 이메일 같은 개인정보는 기록하지 않는다
    }

    @Test
    void ADMIN을_USER로_내릴_수_있다() {
        member.changeRole(Role.ADMIN);

        assertThat(service.changeRole(1L, 2L, Role.USER).role()).isEqualTo(Role.USER);
        verify(auditLogRepository).save(any(AuditLog.class));
    }

    @Test
    void ROOT로_바꾸는_요청은_거절한다() {
        assertRejected(2L, Role.ROOT, ErrorCode.BAD_REQUEST);
        assertThat(member.getRole()).isEqualTo(Role.USER);
    }

    @Test
    void ROOT_계정의_역할은_바꿀_수_없다() {
        assertRejected(1L, Role.USER, ErrorCode.FORBIDDEN);
        assertRejected(1L, Role.ADMIN, ErrorCode.FORBIDDEN);
        assertThat(root.getRole()).isEqualTo(Role.ROOT);
    }

    @Test
    void 없는_사용자는_404이다() {
        when(userRepository.findById(99L)).thenReturn(Optional.empty());

        assertRejected(99L, Role.ADMIN, ErrorCode.NOT_FOUND);
    }

    @Test
    void 이미_그_역할이면_아무것도_하지_않는다() {
        AdminUserResponse response = service.changeRole(1L, 2L, Role.USER);

        assertThat(response.role()).isEqualTo(Role.USER);
        verify(auditLogRepository, never()).save(any(AuditLog.class));
    }

    @Test
    void 차단하면_상태를_바꾸고_감사_로그를_남긴다() {
        AdminUserResponse response = service.changeStatus(1L, 2L, UserStatus.BLOCKED);

        assertThat(response.status()).isEqualTo(UserStatus.BLOCKED);
        assertThat(member.isActive()).isFalse();
        ArgumentCaptor<AuditLog> captor = ArgumentCaptor.forClass(AuditLog.class);
        verify(auditLogRepository).save(captor.capture());
        AuditLog log = captor.getValue();
        assertThat(log.getAction()).isEqualTo("USER_BLOCK");
        assertThat(log.getTargetId()).isEqualTo("2");
        assertThat(log.getDetail()).containsEntry("before", "ACTIVE").containsEntry("after", "BLOCKED");
        assertThat(log.getDetail().toString()).doesNotContain("@");
    }

    @Test
    void 차단을_풀면_다시_사용할_수_있고_해제_로그를_남긴다() {
        member.block();

        AdminUserResponse response = service.changeStatus(1L, 2L, UserStatus.ACTIVE);

        assertThat(response.status()).isEqualTo(UserStatus.ACTIVE);
        assertThat(member.isActive()).isTrue();
        ArgumentCaptor<AuditLog> captor = ArgumentCaptor.forClass(AuditLog.class);
        verify(auditLogRepository).save(captor.capture());
        assertThat(captor.getValue().getAction()).isEqualTo("USER_UNBLOCK");
    }

    @Test
    void 이미_같은_상태면_감사_로그를_남기지_않는다() {
        service.changeStatus(1L, 2L, UserStatus.ACTIVE);

        assertThat(member.isActive()).isTrue();
        verify(auditLogRepository, never()).save(any(AuditLog.class));
    }

    @Test
    void ROOT_계정은_차단할_수_없다() {
        assertThatThrownBy(() -> service.changeStatus(1L, 1L, UserStatus.BLOCKED))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN));
        assertThat(root.isActive()).isTrue();
        verify(auditLogRepository, never()).save(any(AuditLog.class));
    }

    @Test
    void 없는_사용자는_404다() {
        when(userRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.changeStatus(1L, 99L, UserStatus.BLOCKED))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND));
    }

    // ---- 테스터 지정/해제 (D132)

    private void assertTesterRejected(Long userId, boolean tester, ErrorCode expected) {
        assertThatThrownBy(() -> service.changeTester(1L, userId, tester))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getErrorCode()).isEqualTo(expected));
        verify(auditLogRepository, never()).save(any(AuditLog.class));
    }

    @Test
    void 테스터로_지정하면_역할은_그대로이고_감사_로그를_남긴다() {
        assertThat(member.isTester()).isFalse();   // 처음에는 꺼져 있다

        AdminUserResponse response = service.changeTester(1L, 2L, true);

        assertThat(response.tester()).isTrue();
        assertThat(response.role()).isEqualTo(Role.USER);
        ArgumentCaptor<AuditLog> captor = ArgumentCaptor.forClass(AuditLog.class);
        verify(auditLogRepository).save(captor.capture());
        AuditLog log = captor.getValue();
        assertThat(log.getAction()).isEqualTo("TESTER_GRANT");
        assertThat(log.getTargetId()).isEqualTo("2");
        assertThat(log.getDetail()).containsEntry("before", false).containsEntry("after", true);
        assertThat(log.getDetail().toString()).doesNotContain("@");
    }

    @Test
    void 테스터를_해제하면_해제_로그를_남긴다() {
        member.grantTester();

        assertThat(service.changeTester(1L, 2L, false).tester()).isFalse();
        ArgumentCaptor<AuditLog> captor = ArgumentCaptor.forClass(AuditLog.class);
        verify(auditLogRepository).save(captor.capture());
        assertThat(captor.getValue().getAction()).isEqualTo("TESTER_REVOKE");
    }

    @Test
    void ROOT는_스스로를_포함해_테스터로_바꿀_수_없다() {
        assertTesterRejected(1L, true, ErrorCode.FORBIDDEN);
        assertThat(root.isTester()).isFalse();
    }

    @Test
    void ADMIN과_차단된_유저는_새로_지정할_수_없다() {
        member.changeRole(Role.ADMIN);
        assertTesterRejected(2L, true, ErrorCode.BAD_REQUEST);

        member.changeRole(Role.USER);
        member.block();
        assertTesterRejected(2L, true, ErrorCode.BAD_REQUEST);
        assertThat(member.isTester()).isFalse();
    }

    @Test
    void 지정된_뒤_차단되거나_ADMIN이_된_유저도_해제할_수_있다() {
        member.grantTester();
        member.block();
        assertThat(service.changeTester(1L, 2L, false).tester()).isFalse();

        member.activate();
        member.grantTester();
        member.changeRole(Role.ADMIN);
        assertThat(service.changeTester(1L, 2L, false).tester()).isFalse();
    }

    @Test
    void 이미_같은_테스터_상태면_로그를_남기지_않는다() {
        service.changeTester(1L, 2L, false);

        verify(auditLogRepository, never()).save(any(AuditLog.class));
    }

    @Test
    void 없는_사용자의_테스터_지정은_404다() {
        when(userRepository.findById(99L)).thenReturn(Optional.empty());

        assertTesterRejected(99L, true, ErrorCode.NOT_FOUND);
    }
}
