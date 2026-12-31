package com.srpfreaks.backend.repository;

import com.srpfreaks.backend.entity.DifficultyTable;
import com.srpfreaks.backend.entity.NoteOption;
import com.srpfreaks.backend.entity.TableStatus;
import java.util.Optional;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

/** 난이도표 조회/저장. */
public interface DifficultyTableRepository extends JpaRepository<DifficultyTable, Long> {

    Optional<DifficultyTable> findByName(String name);

    /**
     * 레이팅이 쓰는 서열표: 기준 옵션이 같은 ACTIVE 표 중 id가 가장 작은 것 (docs/DESIGN.md 7장).
     * 표를 여러 개 만들어도 레이팅이 흔들리지 않게 "가장 먼저 만든 표"로 고정한다.
     */
    Optional<DifficultyTable> findFirstByNoteOptionAndStatusOrderByIdAsc(NoteOption noteOption, TableStatus status);

    /**
     * 위와 같은 표를 잠그고 읽는다(D135). 다음 시즌 변경의 입력·취소·적용·되돌리기가 한 번에 하나씩만 돌게 하는 잠금이다.
     * 잠근 뒤에 읽은 값이 최신이어야 하므로 부르는 쪽은 READ_COMMITTED로 돌고, 표를 이 메서드로 처음 읽어야 한다.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<DifficultyTable> findFirstForUpdateByNoteOptionAndStatusOrderByIdAsc(NoteOption noteOption, TableStatus status);
}
