package com.srpfreaks.backend.repository;

import com.srpfreaks.backend.entity.NextSeasonChange;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** 다음 시즌 변경(D135) 저장과 단순 조회. 목록·개수는 NextSeasonChangeMapper(MyBatis)로 읽는다. */
public interface NextSeasonChangeRepository extends JpaRepository<NextSeasonChange, Long> {

    Optional<NextSeasonChange> findByDifficultyTableIdAndSongDifficultyId(Long difficultyTableId, Long songDifficultyId);

    List<NextSeasonChange> findByDifficultyTableIdAndSongDifficultyIdIn(Long difficultyTableId, Collection<Long> songDifficultyIds);

    /** 표의 모든 변경(적용한 뒤 비울 때). */
    List<NextSeasonChange> findByDifficultyTableId(Long difficultyTableId);

    /** 적용할 변경: 삭제된 곡·채보는 뺀다. */
    @Query("""
            select c from NextSeasonChange c
            join fetch c.songDifficulty d
            join fetch d.song s
            where c.difficultyTable.id = :tableId and d.deleted = false and s.deleted = false
            """)
    List<NextSeasonChange> findActiveByTable(@Param("tableId") Long tableId);
}
