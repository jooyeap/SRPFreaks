-- 시험 기능을 쓸 수 있는 유저 표시(D132). 역할(role)과 별개이고 ROOT가 켜고 끈다.
-- 기존 유저는 모두 꺼짐(FALSE)이다. 기본값이 있어 이 칸을 모르는 이전 버전의 앱도 그대로 유저를 만들 수 있다.
ALTER TABLE users
    ADD COLUMN tester BOOLEAN NOT NULL DEFAULT FALSE;
