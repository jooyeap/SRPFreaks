package com.srpfreaks.backend.repository;

import com.srpfreaks.backend.entity.NextSeasonApply;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

/** 다음 시즌 변경을 적용한 기록(D135). */
public interface NextSeasonApplyRepository extends JpaRepository<NextSeasonApply, Long> {

    /** 가장 최근 적용. 되돌리기는 이것 한 번만 할 수 있다(이미 되돌렸는지는 revertedAt으로 본다). */
    Optional<NextSeasonApply> findFirstByDifficultyTableIdOrderByIdDesc(Long difficultyTableId);
}
