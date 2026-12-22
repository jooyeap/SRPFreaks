#!/usr/bin/env bash
# 배포할 커밋(SHA)의 CI 워크플로 최신 실행이 성공인지 확인한다. 배포 전에 deploy.yml이 부른다(러너에서 실행, 서버는 건드리지 않는다).
# 사용: check-ci.sh <저장소 owner/repo> <커밋 SHA(40자리 16진수)> <CI 워크플로 ID> <CI 워크플로 이름>
# 성공이면 0, 성공이 아니면(진행 중·실패·취소·기록 없음) 1(이유를 ::error 로 남긴다), 인자가 이상하거나 조회에 실패하면 2.
# 왜 "최신 실행 하나"만 보는가: 같은 커밋을 다시 돌렸을 때 예전 성공 기록 때문에 지금 실패한 커밋이 통과하면 안 된다.
# 워크플로 ID와 이름을 둘 다 받는 이유: ID가 다른 워크플로를 가리키게 바뀌어도(파일 교체 등) 엉뚱한 실행을 보고 통과시키지 않으려는 것이다.
# gh 는 인증된 GitHub CLI(GH_TOKEN)이고, 필요한 권한은 actions: read 뿐이다(읽기 전용).
set -uo pipefail

REPO="${1:-}"
SHA="${2:-}"
WF_ID="${3:-}"
WF_NAME="${4:-}"

printf '%s' "$REPO" | grep -Eq '^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$' || { echo "저장소 형식이 올바르지 않습니다." >&2; exit 2; }
printf '%s' "$SHA" | grep -Eq '^[0-9a-f]{40}$' || { echo "커밋 SHA는 40자리 16진수여야 합니다." >&2; exit 2; }
printf '%s' "$WF_ID" | grep -Eq '^[0-9]+$' || { echo "워크플로 ID가 올바르지 않습니다." >&2; exit 2; }
[ -n "$WF_NAME" ] || { echo "워크플로 이름이 비어 있습니다." >&2; exit 2; }

name=$(gh api "repos/$REPO/actions/workflows/$WF_ID" | jq -r '.name // empty') || name=""
if [ -z "$name" ]; then
  echo "::error title=CI 확인 실패::워크플로 $WF_ID 정보를 읽지 못했습니다." >&2
  exit 2
fi
if [ "$name" != "$WF_NAME" ]; then
  echo "::error title=CI 확인 실패::워크플로 $WF_ID 의 이름이 '$name' 입니다(기대: '$WF_NAME'). 배포 설정의 워크플로 ID를 확인하세요." >&2
  exit 2
fi

runs=$(gh api "repos/$REPO/actions/workflows/$WF_ID/runs?head_sha=$SHA&per_page=30") || runs=""
if ! printf '%s' "$runs" | jq -e '.workflow_runs' >/dev/null 2>&1; then
  echo "::error title=CI 확인 실패::CI 실행 목록을 읽지 못했습니다." >&2
  exit 2
fi

# 만든 시각이 가장 늦은 실행 하나. 형식: 상태<TAB>결과<TAB>주소
latest=$(printf '%s' "$runs" | jq -r '.workflow_runs | sort_by(.created_at) | last // empty | [.status, (.conclusion // "-"), .html_url] | @tsv')
if [ -z "$latest" ]; then
  echo "::error title=배포 중단 (CI 기록 없음)::커밋 ${SHA:0:7} 의 CI 실행 기록이 없습니다. 푸시·PR로 CI가 돈 커밋만 배포할 수 있습니다." >&2
  exit 1
fi
IFS=$'\t' read -r status conclusion url <<< "$latest"
if [ "$status" != "completed" ]; then
  echo "::error title=배포 중단 (CI 진행 중)::커밋 ${SHA:0:7} 의 CI가 아직 끝나지 않았습니다($status). 끝난 뒤 다시 실행하세요. $url" >&2
  exit 1
fi
if [ "$conclusion" != "success" ]; then
  echo "::error title=배포 중단 (CI 성공 아님)::커밋 ${SHA:0:7} 의 CI 결과가 $conclusion 입니다. $url" >&2
  exit 1
fi
echo "OK   CI 성공: 커밋 ${SHA:0:7} $url"
exit 0
