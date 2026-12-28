package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;

/**
 * 시험 기능을 쓸 수 있는지 판단하는 **유일한 곳**(D132). 새 시험 기능은 서비스 첫 줄에서 {@link #require}만 부르면 된다.
 *
 * 허용: 활성 유저이고 (테스터 표시가 켜짐 또는 ADMIN 이상).
 * 토큰의 값이 아니라 요청마다 DB의 현재 값을 읽는다. 그래서 ROOT가 끄면 이미 받은 토큰으로도 바로 막힌다.
 *
 * 같은 조건이 "서로 볼 수 있는 사람"의 기준이기도 하다(2026-12-28 개정): 통과한 사람끼리는 프로필 공개 여부와 상관없이
 * 다음 시즌 점수와 목록을 본다. 이 예외는 다음 시즌 미리보기의 테스터 API에만 쓴다. 다른 화면은 계속 공개 유저만 보여 준다.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class TesterAccessPolicy {

    private final UserRepository userRepository;

    /** 쓸 수 없으면 403. */
    public void require(Long userId) {
        User user = userId == null ? null : userRepository.findById(userId).orElse(null);
        if (user == null || !allows(user)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }

    /** 정책을 통과하는 유저 전부. 순서는 정하지 않는다. */
    public List<User> allowedUsers() {
        return userRepository.findByTesterTrueOrRoleIn(List.of(Role.ADMIN, Role.ROOT)).stream()
                .filter(TesterAccessPolicy::allows)
                .toList();
    }

    /** 그 유저가 정책을 통과하면 유저, 아니면(없음·표시 꺼짐·차단) 빈 값. 셋을 구분해서 알려 주지 않는다. */
    public Optional<User> findAllowed(Long userId) {
        return userRepository.findById(userId).filter(TesterAccessPolicy::allows);
    }

    static boolean allows(User user) {
        return user.isActive() && (user.isTester() || user.getRole() == Role.ADMIN || user.getRole() == Role.ROOT);
    }
}
