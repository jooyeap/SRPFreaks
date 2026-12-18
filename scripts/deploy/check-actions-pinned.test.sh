#!/usr/bin/env bash
# check-actions-pinned.sh 테스트. 사용: bash scripts/deploy/check-actions-pinned.test.sh
# 임시 폴더에 워크플로 파일을 만들어 통과/실패 케이스를 돌린다.
# 핵심 확인: (1) 40자리 SHA(+버전 주석)는 통과 (2) 태그만·브랜치 이름·7자리 SHA·대문자 SHA는 실패 (3) 로컬 액션은 통과 (4) docker://는 다이제스트가 있어야 통과
#           (5) 여러 개 중 하나만 틀려도 실패하고 파일·줄을 알려 준다 (6) 주석 줄의 uses는 무시 (7) 이 저장소의 실제 워크플로가 통과한다
set -uo pipefail

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/check-actions-pinned.sh"
REPO="$(cd "$(dirname "$SCRIPT")/../.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail=0
pass=0

check() { # 이름, 조건 결과(0이면 통과)
  if [ "$2" -eq 0 ]; then pass=$((pass + 1)); else echo "FAIL [$1]"; fail=$((fail + 1)); fi
}

SHA40="3d3c42e5aac5ba805825da76410c181273ba90b1"
DIGEST="$(printf 'a%.0s' $(seq 1 64))"

run() { # 워크플로 본문(uses 줄들). 출력은 $OUT, 종료 코드는 $CODE
  local d="$TMP/case"; rm -rf "$d"; mkdir -p "$d"
  printf 'jobs:\n  t:\n    steps:\n%s\n' "$1" > "$d/w.yml"
  OUT="$(bash "$SCRIPT" "$d" 2>&1)"; CODE=$?
}

# 1) 통과: 40자리 SHA + 버전 주석, 키가 `- uses:` / `uses:` 둘 다, 하위 경로 액션, 따옴표
run "      - uses: actions/checkout@$SHA40 # v7.0.1"
[ "$CODE" -eq 0 ]; check "40자리 SHA는 통과" "$?"
run "        uses: actions/checkout@$SHA40"
[ "$CODE" -eq 0 ]; check "주석 없는 40자리 SHA도 통과" "$?"
run "      - uses: gradle/actions/setup-gradle@$SHA40 # v4.4.3"
[ "$CODE" -eq 0 ]; check "하위 경로 액션 40자리 SHA는 통과" "$?"
run "      - uses: \"actions/checkout@$SHA40\" # v7"
[ "$CODE" -eq 0 ]; check "따옴표로 감싼 40자리 SHA는 통과" "$?"

# 2) 실패: 태그만, 브랜치 이름, 7자리, 대문자, 39·41자리
run "      - uses: actions/checkout@v7"
[ "$CODE" -eq 1 ]; check "태그만 있으면 실패" "$?"
run "      - uses: actions/checkout@v7.0.1 # $SHA40"
[ "$CODE" -eq 1 ]; check "태그 뒤 주석에 SHA가 있어도 실패" "$?"
run "      - uses: actions/checkout@main"
[ "$CODE" -eq 1 ]; check "브랜치 이름이면 실패" "$?"
run "      - uses: actions/checkout@3d3c42e"
[ "$CODE" -eq 1 ]; check "7자리 SHA면 실패" "$?"
run "      - uses: actions/checkout@${SHA40^^}"
[ "$CODE" -eq 1 ]; check "대문자 SHA면 실패" "$?"
run "      - uses: actions/checkout@${SHA40:0:39}"
[ "$CODE" -eq 1 ]; check "39자리면 실패" "$?"
run "      - uses: actions/checkout@${SHA40}0"
[ "$CODE" -eq 1 ]; check "41자리면 실패" "$?"
run "      - uses: actions/checkout"
[ "$CODE" -eq 1 ]; check "@ 없이 쓰면 실패" "$?"

# 3) 로컬 액션은 통과
run "      - uses: ./.github/actions/foo"
[ "$CODE" -eq 0 ]; check "로컬 액션은 통과" "$?"

# 4) docker://: 다이제스트가 있어야 통과
run "      - uses: docker://alpine@sha256:$DIGEST"
[ "$CODE" -eq 0 ]; check "docker 다이제스트는 통과" "$?"
run "      - uses: docker://alpine:3.19"
[ "$CODE" -eq 1 ]; check "docker 태그만 있으면 실패" "$?"

# 5) 하나만 틀려도 실패하고, 파일과 줄 번호를 알려 준다
run "      - uses: actions/checkout@$SHA40 # v7.0.1
      - uses: actions/setup-node@v7"
[ "$CODE" -eq 1 ]; check "섞여 있으면 실패" "$?"
printf '%s' "$OUT" | grep -Fq "w.yml,line=5"; check "실패한 파일과 줄 번호가 나온다" "$?"
printf '%s' "$OUT" | grep -Fq "actions/setup-node@v7"; check "실패한 값이 나온다" "$?"

# 6) 주석 줄의 uses는 무시
run "      # - uses: actions/checkout@v7
      - uses: actions/checkout@$SHA40 # v7.0.1"
[ "$CODE" -eq 0 ]; check "주석 처리된 uses는 무시" "$?"

# 7) 검사할 파일이 없으면 종료 코드 2
mkdir -p "$TMP/empty"
bash "$SCRIPT" "$TMP/empty" >/dev/null 2>&1; [ "$?" -eq 2 ]; check "파일이 없으면 종료 코드 2" "$?"

# 8) 이 저장소의 실제 워크플로가 통과한다(새 uses를 태그로 추가하면 여기서 CI가 실패한다)
bash "$SCRIPT" >/dev/null 2>&1; [ "$?" -eq 0 ]; check "저장소의 워크플로가 모두 SHA로 고정" "$?"

echo "check-actions-pinned: 통과 $pass, 실패 $fail"
[ "$fail" -eq 0 ]
