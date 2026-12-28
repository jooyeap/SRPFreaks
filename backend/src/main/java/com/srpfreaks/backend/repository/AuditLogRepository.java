package com.srpfreaks.backend.repository;

import com.srpfreaks.backend.entity.AuditLog;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

/** 감사 로그 조회/저장. */
public interface AuditLogRepository extends JpaRepository<AuditLog, Long> {

    /**
     * 최근 순 목록. actor는 LAZY 연관이라 그냥 읽으면 줄마다 사용자 조회가 한 번씩 더 나간다(N+1).
     * @EntityGraph로 목록 쿼리에 사용자를 함께 가져오게 한다(작업한 사람이 없는 줄도 나오도록 LEFT JOIN).
     * created_at이 같은 줄이 있을 수 있어 id로도 정렬해 페이지 경계가 흔들리지 않게 한다.
     */
    @EntityGraph(attributePaths = "actor")
    Page<AuditLog> findAllByOrderByCreatedAtDescIdDesc(Pageable pageable);

    /**
     * 검색 결과(AuditLogSearchMapper가 고른 id)의 로그를 작업한 사람과 함께 읽는다. 순서는 보장하지 않으므로 호출한 쪽이 id 순서대로 맞춘다.
     * @EntityGraph는 위 목록과 같은 이유다(N+1 방지, 작업한 사람이 없는 줄도 나오도록 LEFT JOIN).
     */
    @EntityGraph(attributePaths = "actor")
    List<AuditLog> findByIdIn(Collection<Long> ids);

    /**
     * 탈퇴(D20)할 때 그 사용자의 닉네임 변경 로그를 지운다. 닉네임은 사용자가 정한 이름이라 "완전 삭제"에 포함된다.
     * audit_logs.actor_id는 ON DELETE SET NULL이라 행이 남고 닉네임 글자(detail)도 남기 때문에 FK에 맡기지 않고 직접 지운다.
     */
    void deleteByActionAndTargetTypeAndTargetId(String action, String targetType, String targetId);

    /**
     * 탈퇴(D20)한 사용자를 가리키던 로그(역할 변경·차단·테스터)에서 사용자 번호만 지운다. 줄은 남는다.
     * target_type까지 맞춰야 번호가 같은 곡·공지 로그를 건드리지 않는다.
     */
    @Modifying(flushAutomatically = true)
    @Query(value = "UPDATE audit_logs SET target_id = NULL WHERE target_type = 'USER' AND target_id = :userId", nativeQuery = true)
    int clearUserTarget(@Param("userId") String userId);

    /**
     * 탈퇴한 사용자의 기록 삭제 로그(D29)에서 사용자 번호를 지운다. 줄과 나머지 내용(채보 번호·개수·달성률)은 남는다.
     * 이 로그는 번호가 두 곳에 있다: target_id(`사용자:채보`)와 detail.targetUserId.
     * JSON 안의 키 하나만 빼는 일이라 JPQL로 쓸 수 없어 네이티브 쿼리를 쓴다.
     */
    @Modifying(flushAutomatically = true)
    @Query(value = """
            UPDATE audit_logs
               SET target_id = NULL,
                   detail = JSON_REMOVE(detail, '$.targetUserId')
             WHERE target_type = 'RECORD'
               AND target_id LIKE CONCAT(:userId, ':%')
            """, nativeQuery = true)
    int clearRecordOwner(@Param("userId") String userId);
}
