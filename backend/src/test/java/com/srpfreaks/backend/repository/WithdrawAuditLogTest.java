package com.srpfreaks.backend.repository;

import com.srpfreaks.backend.entity.AuditLog;
import com.srpfreaks.backend.entity.Role;
import com.srpfreaks.backend.entity.User;
import com.srpfreaks.backend.mapper.AuditLogSearchMapper;
import com.srpfreaks.backend.mapper.TierAlertMapper;
import com.srpfreaks.backend.service.AuditLogQueryService;
import com.srpfreaks.backend.service.UserProfileService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mybatis.spring.boot.autoconfigure.MybatisAutoConfiguration;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.test.context.TestPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 탈퇴하면 감사 로그에서 그 사용자의 번호가 사라지는지 실제 MySQL로 확인한다(D20·D29·D48 개정, 2026-12-28).
 * 로그 줄은 남고, 번호가 같은 다른 대상과 다른 사용자의 로그는 그대로여야 한다. Docker가 필요하다.
 */
@DataJpaTest
@ImportAutoConfiguration(MybatisAutoConfiguration.class)
@Testcontainers
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@TestPropertySource(properties = "spring.datasource.password=unused")
class WithdrawAuditLogTest {

    @Container
    @ServiceConnection
    static MySQLContainer mysql = new MySQLContainer("mysql:8.4");

    @Autowired EntityManager em;
    @Autowired UserRepository userRepository;
    @Autowired AuditLogRepository auditLogRepository;
    @Autowired TierAlertMapper tierAlertMapper;
    @Autowired AuditLogSearchMapper searchMapper;

    private User root;
    private User leaving;
    private User other;
    private String id;

    @BeforeEach
    void setUp() {
        root = user("root", Role.ROOT);
        leaving = user("leaving", Role.USER);
        other = user("other", Role.USER);
        id = String.valueOf(leaving.getId());
    }

    private User user(String key, Role role) {
        User user = User.create("sub-wa-" + key, "wa-" + key + "@example.com", "wa_" + key, role);
        em.persist(user);
        return user;
    }

    private Long log(User actor, String action, String type, String targetId, Map<String, Object> detail) {
        AuditLog log = AuditLog.record(actor, action, type, targetId, detail);
        em.persist(log);
        return log.getId();
    }

    private static Map<String, Object> change(Object before, Object after) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("before", before);
        map.put("after", after);
        return map;
    }

    private static Map<String, Object> recordDelete(Long userId) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("targetUserId", userId);
        map.put("songDifficultyId", 55);
        map.put("deletedCount", 2);
        map.put("bestRate", "100.00");
        return map;
    }

    private void withdraw() {
        em.flush();
        em.clear();
        new UserProfileService(userRepository, auditLogRepository, tierAlertMapper).withdraw(leaving.getId());
        em.flush();
        em.clear();
    }

    private AuditLog read(Long logId) {
        return em.find(AuditLog.class, logId);
    }

    @Test
    void 대상이던_로그는_줄이_남고_번호만_지워진다() {
        List<Long> userLogs = List.of(
                log(root, "USER_ROLE_CHANGE", "USER", id, change("USER", "ADMIN")),
                log(root, "USER_BLOCK", "USER", id, change("ACTIVE", "BLOCKED")),
                log(root, "USER_UNBLOCK", "USER", id, change("BLOCKED", "ACTIVE")),
                log(root, "TESTER_GRANT", "USER", id, change(false, true)),
                log(root, "TESTER_REVOKE", "USER", id, change(true, false)));
        Long recordLog = log(root, "RECORD_ADMIN_DELETE", "RECORD", id + ":55", recordDelete(leaving.getId()));

        withdraw();

        for (Long logId : userLogs) {
            AuditLog log = read(logId);
            assertThat(log).isNotNull();
            assertThat(log.getTargetId()).isNull();
            assertThat(log.getTargetType()).isEqualTo("USER");
            assertThat(log.getActor().getId()).isEqualTo(root.getId());
            assertThat(log.getDetail()).containsOnlyKeys("before", "after");
        }
        AuditLog record = read(recordLog);
        assertThat(record.getTargetId()).isNull();
        assertThat(record.getDetail()).containsOnlyKeys("songDifficultyId", "deletedCount", "bestRate")
                .containsEntry("songDifficultyId", 55).containsEntry("bestRate", "100.00");
        assertThat(userRepository.findById(leaving.getId())).isEmpty();
    }

    @Test
    void 탈퇴한_사용자가_한_작업은_작업한_사람만_비고_닉네임_변경_로그는_줄째로_지워진다() {
        Long nickname = log(leaving, "NICKNAME_CHANGE", "USER", id, change("old_name", "wa_leaving"));
        Long asAdmin = log(leaving, "SONG_UPDATE", "SONG", "9", Map.of("title", "곡"));

        withdraw();

        assertThat(read(nickname)).isNull();
        assertThat(read(asAdmin).getActor()).isNull();
        assertThat(read(asAdmin).getTargetId()).isEqualTo("9");
    }

    @Test
    void 번호가_같은_다른_종류와_다른_사용자의_로그는_그대로다() {
        // 곡·공지 번호가 탈퇴한 사용자 번호와 같다
        Long song = log(root, "SONG_UPDATE", "SONG", id, Map.of("title", "곡"));
        Long notice = log(root, "NOTICE_UPDATE", "NOTICE", id, Map.of("title", "공지"));
        String otherId = String.valueOf(other.getId());
        Long otherUser = log(root, "USER_BLOCK", "USER", otherId, change("ACTIVE", "BLOCKED"));
        Long otherNickname = log(other, "NICKNAME_CHANGE", "USER", otherId, change("a1", "a2"));
        // 채보 번호가 같거나, 사용자 번호의 앞부분만 같은 기록 삭제 로그
        Long sameChart = log(root, "RECORD_ADMIN_DELETE", "RECORD", otherId + ":" + id, recordDelete(other.getId()));
        Long prefix = log(root, "RECORD_ADMIN_DELETE", "RECORD", id + "0:55", recordDelete(leaving.getId() * 10));

        withdraw();

        assertThat(read(song).getTargetId()).isEqualTo(id);
        assertThat(read(notice).getTargetId()).isEqualTo(id);
        assertThat(read(otherUser).getTargetId()).isEqualTo(otherId);
        assertThat(read(otherNickname).getTargetId()).isEqualTo(otherId);
        assertThat(read(sameChart).getTargetId()).isEqualTo(otherId + ":" + id);
        assertThat(read(sameChart).getDetail()).containsKey("targetUserId");
        assertThat(read(prefix).getTargetId()).isEqualTo(id + "0:55");
        assertThat(read(prefix).getDetail()).containsKey("targetUserId");
    }

    @Test
    void 번호가_없는_줄도_감사_로그_목록과_검색에_나온다() {
        Long block = log(root, "USER_BLOCK", "USER", id, change("ACTIVE", "BLOCKED"));

        withdraw();

        AuditLogQueryService service = new AuditLogQueryService(auditLogRepository, searchMapper);
        assertThat(service.list(0, 100).content()).anySatisfy(row -> {
            assertThat(row.id()).isEqualTo(block);
            assertThat(row.targetId()).isNull();
        });
        assertThat(service.list(0, 100, "USER_BLOCK", "wa_root").content()).extracting(r -> r.id()).contains(block);
    }
}
