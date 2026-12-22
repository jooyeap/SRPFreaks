#!/usr/bin/env bash
# 입력한 ref(브랜치·태그·7자리 SHA·40자리 SHA)를 GitHub API로 40자리 커밋 SHA로 풀어 출력한다. deploy.yml과 server-ops.yml이 러너에서 부른다.
# 사용: resolve-ref.sh <저장소 owner/repo> <ref>
# 성공이면 0과 함께 표준 출력에 40자리 SHA 한 줄, 커밋을 못 찾으면 1, 인자가 이상하면 2.
# 왜 따로 두는가: 서버에서 `git fetch origin <7자리>`는 "couldn't find remote ref"로 실패한다(40자리만 된다).
# 그래서 러너가 한 번 풀어 둔 40자리 SHA를 CI 확인·마이그레이션 비교·서버 배포가 모두 같이 쓰게 한다(확인한 커밋 = 배포한 커밋).
# gh 는 인증된 GitHub CLI(GH_TOKEN)이고 읽기 전용 호출만 한다.
set -uo pipefail

REPO="${1:-}"
REF="${2:-}"

printf '%s' "$REPO" | grep -Eq '^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$' || { echo "저장소 형식이 올바르지 않습니다." >&2; exit 2; }
# 서버 명령에 이상한 문자가 섞이지 않게, 브랜치·태그·SHA에 쓸 수 있는 글자만 허용한다
printf '%s' "$REF" | grep -Eq '^[A-Za-z0-9._/-]+$' || { echo "ref에 쓸 수 없는 글자가 있습니다." >&2; exit 2; }

sha=$(gh api "repos/$REPO/commits/$REF" --jq '.sha') || sha=""
if ! printf '%s' "$sha" | grep -Eq '^[0-9a-f]{40}$'; then
  echo "'$REF' 의 커밋을 찾지 못했습니다." >&2
  exit 1
fi
printf '%s\n' "$sha"
