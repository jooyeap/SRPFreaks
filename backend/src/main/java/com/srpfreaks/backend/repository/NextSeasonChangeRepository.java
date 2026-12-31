package com.srpfreaks.backend.repository;

import com.srpfreaks.backend.entity.NextSeasonChange;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** 다음 시즌 변경(D135) 저장과 단순 조회. 목록·개수는 NextSeasonChangeMapper(MyBatis)로 읽는다. */
public interface NextSeasonChangeRepository extends JpaRepository<NextSeasonChange, Long> {

    Optional<NextSeasonChange> findByDifficultyTableIdAndSongDifficultyId(Long difficultyTableId, Long songDifficultyId);

    List<NextSeasonChange> findByDifficultyTableIdAndSongDifficultyIdIn(Long difficultyTableId, Collection<Long> songDifficultyIds);
}
