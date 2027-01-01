-- 다음 시즌 변경(D135)에 추천도와 레이팅 반영 스위치를 더한다. 열 추가만 한다.
-- 지금 서열표(difficulty_table_entries)는 이번에도 건드리지 않는다.
-- NOT NULL 열에는 기본값을 두어, 이 열을 모르는 이전 버전의 앱이 V26 뒤에도 그대로 INSERT할 수 있다(그 줄은 "바꾸지 않음"이 된다).
ALTER TABLE next_season_changes
    ADD COLUMN recommend_changed      BOOLEAN     NOT NULL DEFAULT FALSE AFTER pattern_type,
    ADD COLUMN recommend              VARCHAR(10) NULL AFTER recommend_changed,
    ADD COLUMN rating_enabled_changed BOOLEAN     NOT NULL DEFAULT FALSE AFTER recommend,
    ADD COLUMN rating_enabled         BOOLEAN     NULL AFTER rating_enabled_changed;

-- 적용 기록. V26 전에 적용한 줄은 전/후 값이 비어 있다. after_rating_enabled가 NULL이면 그런 줄이고(반영 스위치에는 NULL이 없다),
-- 되돌릴 때 추천도와 반영 스위치를 견주지도 바꾸지도 않는다.
ALTER TABLE next_season_apply_entries
    ADD COLUMN recommend_changed      BOOLEAN     NOT NULL DEFAULT FALSE AFTER after_pattern,
    ADD COLUMN before_recommend       VARCHAR(10) NULL AFTER recommend_changed,
    ADD COLUMN after_recommend        VARCHAR(10) NULL AFTER before_recommend,
    ADD COLUMN rating_enabled_changed BOOLEAN     NOT NULL DEFAULT FALSE AFTER after_recommend,
    ADD COLUMN before_rating_enabled  BOOLEAN     NULL AFTER rating_enabled_changed,
    ADD COLUMN after_rating_enabled   BOOLEAN     NULL AFTER before_rating_enabled;
