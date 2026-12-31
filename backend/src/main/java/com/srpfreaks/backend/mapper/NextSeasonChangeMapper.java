package com.srpfreaks.backend.mapper;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/**
 * 다음 시즌 변경(D135) 읽기 전용 쿼리. 쓰기는 하지 않고 #{}만 쓴다.
 * next_season_changes를 읽는 SQL은 이 파일에만 둔다. 지금 시즌의 쿼리(SkillMapper·TierChangeMapper 등)는 이 테이블을 모른다.
 *
 * 변경으로 세는 조건: "바꾸기로 한 필드"의 값이 지금 서열표와 실제로 다르다. 지금 시즌에서 먼저 같은 값으로 고쳤으면 세지 않는다.
 * `<=>`는 NULL끼리도 같다고 보는 비교라 미정↔값도 변경으로 잡는다. 삭제된 곡·채보와 서열표에 없는 채보는 뺀다.
 */
@Mapper
public interface NextSeasonChangeMapper {

    String TIER_DIFF = "(c.tier_changed = TRUE AND NOT (c.tier_label <=> e.tier_label))";
    String PATTERN_DIFF = "(c.pattern_changed = TRUE AND NOT (c.pattern_type <=> e.pattern_type))";
    String NEXT_TIER = "CASE WHEN c.tier_changed = TRUE THEN c.tier_label ELSE e.tier_label END";
    String NEXT_PATTERN = "CASE WHEN c.pattern_changed = TRUE THEN c.pattern_type ELSE e.pattern_type END";

    /** 내가 그 채보에 이 옵션의 기록을 남겼는지(필터 `내 기록`). */
    String MINE = """
            EXISTS (SELECT 1 FROM option_records r
                     WHERE r.user_id = #{userId}
                       AND r.note_option = #{noteOption}
                       AND r.song_difficulty_id = c.song_difficulty_id)
            """;

    String FROM_WHERE = """
             FROM next_season_changes c
             JOIN difficulty_table_entries e
               ON e.difficulty_table_id = c.difficulty_table_id
              AND e.song_difficulty_id = c.song_difficulty_id
             JOIN song_difficulties d ON d.song_difficulty_id = c.song_difficulty_id
             JOIN songs s ON s.song_id = d.song_id
            WHERE c.difficulty_table_id = #{tableId}
              AND d.is_deleted = FALSE
              AND s.is_deleted = FALSE
              AND (""" + TIER_DIFF + " OR " + PATTERN_DIFF + ") ";

    String FILTER = " AND (#{filter} = 'ALL'"
            + " OR (#{filter} = 'TIER' AND " + TIER_DIFF + ")"
            + " OR (#{filter} = 'PATTERN' AND " + PATTERN_DIFF + ")"
            + " OR (#{filter} = 'MINE' AND " + MINE + "))"
            + " AND (#{songId,jdbcType=BIGINT} IS NULL OR s.song_id = #{songId,jdbcType=BIGINT}) ";

    /**
     * 최신순(마지막으로 고친 시각). 줄 모양은 서열표 변경 탭(D58)과 같아서 화면이 같은 줄 컴포넌트를 쓴다.
     * 추천도는 바꾸지 않으므로 전·후가 같다. filter는 서비스가 화이트리스트로 검증한다.
     */
    @Select("SELECT 'NEXT_SEASON' AS action, c.updated_at AS changedAt, s.song_id AS songId, s.title AS title,"
            + " d.song_difficulty_id AS songDifficultyId, d.instrument_part AS part, d.difficulty_type AS difficulty,"
            + " d.level AS level, e.tier_label AS beforeTier, " + NEXT_TIER + " AS afterTier,"
            + " e.pattern_type AS beforePattern, " + NEXT_PATTERN + " AS afterPattern,"
            + " e.recommend AS beforeRecommend, e.recommend AS afterRecommend"
            + FROM_WHERE + FILTER
            + " ORDER BY c.updated_at DESC, c.next_season_change_id DESC LIMIT #{limit} OFFSET #{offset}")
    List<TierChangeRow> findAll(@Param("tableId") Long tableId, @Param("userId") Long userId,
                                @Param("noteOption") String noteOption, @Param("filter") String filter,
                                @Param("songId") Long songId, @Param("limit") int limit, @Param("offset") long offset);

    @Select("SELECT COUNT(*)" + FROM_WHERE + FILTER)
    long countAll(@Param("tableId") Long tableId, @Param("userId") Long userId, @Param("noteOption") String noteOption,
                  @Param("filter") String filter, @Param("songId") Long songId);

    /** 필터 칩의 개수 네 가지. 한 채보가 난이도와 속성에 모두 들 수 있어 합이 전체와 다를 수 있다. */
    @Select("SELECT COUNT(*) AS total,"
            + " COALESCE(SUM(CASE WHEN " + TIER_DIFF + " THEN 1 ELSE 0 END), 0) AS tier,"
            + " COALESCE(SUM(CASE WHEN " + PATTERN_DIFF + " THEN 1 ELSE 0 END), 0) AS pattern,"
            + " COALESCE(SUM(CASE WHEN " + MINE + " THEN 1 ELSE 0 END), 0) AS mine"
            + FROM_WHERE)
    NextSeasonChangeCountRow count(@Param("tableId") Long tableId, @Param("userId") Long userId,
                                   @Param("noteOption") String noteOption);

    /**
     * 바뀌는 채보 가운데 내 기록이 있는 것(다음 시즌 레이팅 계산용). 난이도와 속성은 다음 시즌 값이다.
     * 지금은 대상이 아니던 채보가 들어오거나 그 반대도 있어서, 값이 비었거나 `레이팅 제외`여도 거르지 않고 돌려준다
     * (서비스가 "지금 후보에서 빼고 다음 값으로 다시 넣는다"). 반영 스위치가 꺼진 채보는 두 시즌 모두 대상이 아니라 뺀다.
     */
    @Select("SELECT d.song_difficulty_id AS songDifficultyId, s.song_id AS songId, s.title AS title,"
            + " d.instrument_part AS part, d.difficulty_type AS difficulty, d.level AS level, "
            + NEXT_TIER + " AS tier, " + NEXT_PATTERN + " AS pattern,"
            + " (SELECT MAX(r.achievement_rate) FROM option_records r WHERE r.user_id = #{userId}"
            + "    AND r.note_option = #{noteOption} AND r.song_difficulty_id = c.song_difficulty_id) AS bestRate,"
            + " (SELECT MAX(r.is_full_combo) FROM option_records r WHERE r.user_id = #{userId}"
            + "    AND r.note_option = #{noteOption} AND r.song_difficulty_id = c.song_difficulty_id) AS fullCombo,"
            + " CAST(NULL AS DATETIME(6)) AS achievedAt"
            + FROM_WHERE + " AND e.rating_enabled = TRUE AND " + MINE)
    List<RatingCandidate> findMyChangedCharts(@Param("tableId") Long tableId, @Param("userId") Long userId,
                                              @Param("noteOption") String noteOption);

    /** 바뀌는 채보의 다음 시즌 값. chartId가 null이면 표 전체다. */
    @Select("SELECT c.song_difficulty_id AS songDifficultyId, " + NEXT_TIER + " AS tier, " + NEXT_PATTERN + " AS pattern"
            + FROM_WHERE
            + " AND (#{chartId,jdbcType=BIGINT} IS NULL OR c.song_difficulty_id = #{chartId,jdbcType=BIGINT})")
    List<NextSeasonValueRow> findNextValues(@Param("tableId") Long tableId, @Param("chartId") Long chartId);
}
