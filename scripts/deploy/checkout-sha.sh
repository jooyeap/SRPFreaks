#!/usr/bin/env bash
# 서버 작업 폴더(~/gitalog)를 40자리 커밋 SHA 그대로 맞춘다. 서버에서 실행한다(deploy.yml·server-ops.yml이 ssh 표준 입력으로 이 파일을 먼저 보내 함수로 쓴다).
# 사용(직접 실행): 작업 폴더 안에서 checkout-sha.sh <40자리 SHA>   /   함수로: checkout_deploy_sha <40자리 SHA>
# 성공이면 0, 실패하면 1(이유는 표준 오류), 인자가 40자리 16진수가 아니면 2.
#
# 왜 브랜치 이름이 아니라 SHA로 받는가
# - `git fetch origin <7자리>`는 실패하고(원격 ref 이름으로만 찾는다) 40자리만 된다. 러너가 풀어 둔 40자리를 받으면 입력이 무엇이었든(브랜치·태그·7자리·40자리) 같게 동작한다.
# - CI를 확인한 커밋과 서버가 받는 커밋이 같아진다(확인 뒤 브랜치가 더 나아가도 확인한 커밋 그대로 배포).
# 결과는 분리된 HEAD(detached)다. 서버의 다른 작업(상태 확인·정기 백업·점검)은 브랜치가 아니라 `origin/main`이나 파일 경로를 쓰므로 영향이 없다.
# 어긋나면 안 되는 마지막 확인: 이동한 뒤 HEAD가 요청한 SHA와 정확히 같은지 본다(아니면 실패).
checkout_deploy_sha() {
  local sha="${1:-}"
  printf '%s' "$sha" | grep -Eq '^[0-9a-f]{40}$' || { echo "커밋 SHA는 40자리 16진수여야 합니다." >&2; return 2; }
  git fetch origin || { echo "origin에서 받지 못했습니다." >&2; return 1; }
  # 일반 fetch는 브랜치·태그로 닿는 커밋만 가져온다. 아직 없으면(지워진 브랜치의 커밋 등) 그 커밋을 직접 받아 본다(40자리만 가능).
  if ! git cat-file -e "${sha}^{commit}" 2>/dev/null; then
    git fetch origin "$sha" || { echo "커밋 ${sha:0:7} 을(를) origin에서 찾지 못했습니다." >&2; return 1; }
  fi
  git checkout --detach "$sha" || { echo "커밋 ${sha:0:7} 로 이동하지 못했습니다." >&2; return 1; }
  [ "$(git rev-parse HEAD)" = "$sha" ] || { echo "이동한 커밋이 요청한 커밋과 다릅니다." >&2; return 1; }
  echo "서버 커밋: ${sha:0:7} (분리된 HEAD)"
}

# 직접 실행했을 때만 함수를 부른다(ssh로 보낸 뒤 이어 붙는 본문에서는 함수만 정의된다)
if [ "${BASH_SOURCE[0]:-}" = "$0" ]; then
  checkout_deploy_sha "$@"
fi
