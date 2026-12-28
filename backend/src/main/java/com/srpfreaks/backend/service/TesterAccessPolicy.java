package com.srpfreaks.backend.service;

import com.srpfreaks.backend.common.error.ApiException;
import com.srpfreaks.backend.common.error.ErrorCode;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 시험 기능을 쓸 수 있는지 판단하는 **유일한 곳**(D132). 새 시험 기능은 서비스 첫 줄에서 {@link #require}만 부르면 된다.
 *
 * 허용: 활성 유저이고 (테스터 표시가 켜짐 또는 ADMIN 이상).
 * 토큰의 값이 아니라 요청마다 DB의 현재 값을 읽는다. 그래서 ROOT가 끄면 이미 받은 토큰으로도 바로 막힌다.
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

    static boolean allows(User user) {
        return user.isActive() && (user.isTester() || user.getRole() == Role.ADMIN || user.getRole() == Role.ROOT);
    }
}
