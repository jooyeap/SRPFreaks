#!/usr/bin/env bash
# 이번 배포에 DB 마이그레이션 파일(backend/src/main/resources/db/migration)이 바뀌었는지 알려 준다. 러너에서 실행하고 서버는 건드리지 않는다.
# 사용: migration-diff.sh <저장소 owner/repo> <이전 배포 커밋(7~40자리 16진수)> <이번 배포 커밋(40자리 16진수)>
# 종료 코드: 0 = 바뀐 파일 없음, 10 = 바뀜(바뀐 파일 이름을 한 줄씩 출력), 3 = 이전 배포 커밋을 몰라 비교하지 못함(바뀐 것으로 보고 조심해야 한다), 2 = 인자·조회 오류.
# 비교 방법: 두 커밋의 마이그레이션 폴더 목록(파일 이름 + git 객체 해시)을 GitHub API로 읽어 비교한다. 같은 이름이라도 해시가 다르면 "수정됨"이다
#   (적용된 파일을 고치는 일은 첫 배포 뒤에는 금지라 이것도 알려야 한다). compare API는 파일이 300개를 넘으면 잘려서 쓰지 않는다.
# 읽기 전용이다(actions/contents 읽기 권한).
set -uo pipefail

REPO="${1:-}"
BASE="${2:-}"
HEAD_SHA="${3:-}"
DIR="backend/src/main/resources/db/migration"

printf '%s' "$REPO" | grep -Eq '^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$' || { echo "저장소 형식이 올바르지 않습니다." >&2; exit 2; }
printf '%s' "$HEAD_SHA" | grep -Eq '^[0-9a-f]{40}$' || { echo "이번 배포 커밋은 40자리 16진수여야 합니다." >&2; exit 2; }
if [ -z "$BASE" ]; then exit 3; fi
printf '%s' "$BASE" | grep -Eq '^[0-9a-f]{7,40}$' || { echo "이전 배포 커밋 형식이 올바르지 않습니다." >&2; exit 2; }

list() { # 커밋 -> "이름 해시" 줄들(이름순). 읽지 못하면 비어 있고 종료 코드 1
  local out
  out=$(gh api "repos/$REPO/contents/$DIR?ref=$1") || return 1
  printf '%s' "$out" | jq -r '.[] | "\(.name) \(.sha)"' | sort
}

before=$(list "$BASE") || { echo "이전 배포 커밋($BASE)의 마이그레이션 목록을 읽지 못했습니다." >&2; exit 3; }
after=$(list "$HEAD_SHA") || { echo "이번 배포 커밋의 마이그레이션 목록을 읽지 못했습니다." >&2; exit 2; }

# 줄이 서로 다른 파일 이름만 모은다(추가·수정·삭제 모두)
changed=$(diff <(printf '%s\n' "$before") <(printf '%s\n' "$after") | grep -E '^[<>]' | awk '{print $2}' | sort -u)
if [ -z "$changed" ]; then
  echo "마이그레이션 변경 없음 ($BASE -> ${HEAD_SHA:0:7})"
  exit 0
fi
printf '%s\n' "$changed"
exit 10
