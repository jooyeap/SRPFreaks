#!/usr/bin/env bash
# migration-diff.sh 테스트. 사용: bash scripts/deploy/migration-diff.test.sh
# 가짜 gh가 커밋(ref)마다 미리 정한 폴더 목록 JSON을 돌려준다. 핵심 확인: 같으면 0, 추가·수정·삭제는 10과 파일 이름, 이전 커밋을 모르면 3, 이상한 인자는 2.
set -uo pipefail

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/migration-diff.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail=0
pass=0
HEAD_SHA="0123456789abcdef0123456789abcdef01234567"

check() {
  if [ "$2" -eq 0 ]; then pass=$((pass + 1)); else echo "FAIL [$1]"; fail=$((fail + 1)); fi
}

# 가짜 gh: 경로의 ?ref=<값> 에 해당하는 파일 $TMP/lists/<값>.json 을 출력한다. 파일이 없으면 오류로 끝낸다(존재하지 않는 커밋).
mkdir -p "$TMP/bin" "$TMP/lists"
cat > "$TMP/bin/gh" <<'FAKE'
#!/usr/bin/env bash
ref="${2##*ref=}"
[ -f "$FAKE_LISTS/$ref.json" ] || exit 1
cat "$FAKE_LISTS/$ref.json"
FAKE
chmod +x "$TMP/bin/gh"

put() { # ref, "이름:해시" ...
  local ref="$1"; shift
  local items=""
  for kv in "$@"; do items="$items{\"name\":\"${kv%%:*}\",\"sha\":\"${kv##*:}\"},"; done
  printf '[%s]' "${items%,}" > "$TMP/lists/$ref.json"
}

run() {
  OUT="$(PATH="$TMP/bin:$PATH" FAKE_LISTS="$TMP/lists" bash "$SCRIPT" "$@" 2>&1)"
  CODE=$?
}

put abc1234 V1__init.sql:aaa V2__a.sql:bbb
put "$HEAD_SHA" V1__init.sql:aaa V2__a.sql:bbb

# 1) 같으면 0
run owner/repo abc1234 "$HEAD_SHA"
[ "$CODE" -eq 0 ]; check "변경 없음: 0" "$?"

# 2) 새 파일 추가
put "$HEAD_SHA" V1__init.sql:aaa V2__a.sql:bbb V3__new.sql:ccc
run owner/repo abc1234 "$HEAD_SHA"
[ "$CODE" -eq 10 ]; check "추가: 10" "$?"
[ "$OUT" = "V3__new.sql" ]; check "추가: 새 파일 이름만 나온다" "$?"

# 3) 이미 있던 파일 내용 수정(같은 이름, 다른 해시)
put "$HEAD_SHA" V1__init.sql:aaa V2__a.sql:zzz
run owner/repo abc1234 "$HEAD_SHA"
[ "$CODE" -eq 10 ]; check "수정: 10" "$?"
[ "$OUT" = "V2__a.sql" ]; check "수정: 바뀐 파일 이름이 한 번만 나온다" "$?"

# 4) 삭제
put "$HEAD_SHA" V1__init.sql:aaa
run owner/repo abc1234 "$HEAD_SHA"
[ "$CODE" -eq 10 ]; check "삭제: 10" "$?"
[ "$OUT" = "V2__a.sql" ]; check "삭제: 지워진 파일 이름" "$?"

# 5) 이전 커밋을 모르면(비어 있거나, 조회 실패) 3
run owner/repo "" "$HEAD_SHA"
[ "$CODE" -eq 3 ]; check "이전 커밋 없음: 3" "$?"
run owner/repo deadbee "$HEAD_SHA"
[ "$CODE" -eq 3 ]; check "이전 커밋 조회 실패: 3" "$?"

# 6) 이번 커밋을 못 읽으면 2(통과로 보지 않는다)
rm -f "$TMP/lists/$HEAD_SHA.json"
run owner/repo abc1234 "$HEAD_SHA"
[ "$CODE" -eq 2 ]; check "이번 커밋 조회 실패: 2" "$?"

# 7) 이상한 인자
run "owner/repo;x" abc1234 "$HEAD_SHA"
[ "$CODE" -eq 2 ]; check "저장소 형식 오류" "$?"
run owner/repo "abc;rm" "$HEAD_SHA"
[ "$CODE" -eq 2 ]; check "이전 커밋 형식 오류" "$?"
run owner/repo abc1234 abc
[ "$CODE" -eq 2 ]; check "이번 커밋이 40자리가 아님" "$?"

echo "migration-diff.test: 통과 $pass, 실패 $fail"
[ "$fail" -eq 0 ]
