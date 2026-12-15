#!/usr/bin/env bash
# check-ci.sh 테스트. 사용: bash scripts/deploy/check-ci.test.sh
# 진짜 GitHub 대신 미리 정한 JSON을 돌려주는 가짜 gh를 PATH 앞에 둔다(jq는 진짜를 쓴다).
# 핵심 확인: 최신 실행이 success일 때만 통과, 진행 중·실패·취소·기록 없음은 중단, 예전 성공 기록이 있어도 최신이 실패면 중단, 워크플로 ID/이름 불일치와 이상한 인자는 거절.
set -uo pipefail

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/check-ci.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail=0
pass=0
SHA="0123456789abcdef0123456789abcdef01234567"

check() { # 이름, 조건 결과(0이면 통과)
  if [ "$2" -eq 0 ]; then pass=$((pass + 1)); else echo "FAIL [$1]"; fail=$((fail + 1)); fi
}

# 가짜 gh: "gh api <경로>"만 흉내 낸다. 경로에 /runs 가 들어 있으면 $FAKE_RUNS, 아니면 워크플로 정보 $FAKE_WF를 그대로 출력한다. FAKE_RUNS가 "FAIL"이면 오류로 끝낸다.
mkdir -p "$TMP/bin"
cat > "$TMP/bin/gh" <<'FAKE'
#!/usr/bin/env bash
case "$2" in
  *"/runs"*) [ "$FAKE_RUNS" = "FAIL" ] && exit 1; printf '%s' "$FAKE_RUNS" ;;
  *) [ "$FAKE_WF" = "FAIL" ] && exit 1; printf '%s' "$FAKE_WF" ;;
esac
FAKE
chmod +x "$TMP/bin/gh"

run() { # 워크플로 정보 JSON, 실행 목록 JSON, 나머지는 스크립트 인자
  local wf="$1" runs="$2"; shift 2
  OUT="$(PATH="$TMP/bin:$PATH" FAKE_WF="$wf" FAKE_RUNS="$runs" bash "$SCRIPT" "$@" 2>&1)"
  CODE=$?
}
WF='{"id":378257368,"name":"CI"}'
run_json() { printf '{"workflow_runs":[%s]}' "$1"; }
r() { printf '{"status":"%s","conclusion":%s,"created_at":"%s","html_url":"https://example.test/run/%s"}' "$1" "$2" "$3" "$4"; }

# 1) 최신 실행이 success면 통과
run "$WF" "$(run_json "$(r completed '"success"' 2026-12-01T00:00:00Z 1)")" owner/repo "$SHA" 378257368 CI
[ "$CODE" -eq 0 ]; check "success: 종료 코드 0" "$?"
printf '%s' "$OUT" | grep -Fq "CI 성공"; check "success: 안내가 나온다" "$?"

# 2) 실패·취소는 중단하고 이유를 남긴다
run "$WF" "$(run_json "$(r completed '"failure"' 2026-12-01T00:00:00Z 1)")" owner/repo "$SHA" 378257368 CI
[ "$CODE" -eq 1 ]; check "failure: 종료 코드 1" "$?"
printf '%s' "$OUT" | grep -Fq "CI 성공 아님"; check "failure: 이유가 나온다" "$?"
run "$WF" "$(run_json "$(r completed '"cancelled"' 2026-12-01T00:00:00Z 1)")" owner/repo "$SHA" 378257368 CI
[ "$CODE" -eq 1 ]; check "cancelled: 중단" "$?"

# 3) 진행 중이면 중단(conclusion이 null)
run "$WF" "$(run_json "$(r in_progress null 2026-12-01T00:00:00Z 1)")" owner/repo "$SHA" 378257368 CI
[ "$CODE" -eq 1 ]; check "진행 중: 중단" "$?"
printf '%s' "$OUT" | grep -Fq "CI 진행 중"; check "진행 중: 이유가 나온다" "$?"

# 4) 기록이 없으면 중단
run "$WF" '{"workflow_runs":[]}' owner/repo "$SHA" 378257368 CI
[ "$CODE" -eq 1 ]; check "기록 없음: 중단" "$?"
printf '%s' "$OUT" | grep -Fq "CI 기록 없음"; check "기록 없음: 이유가 나온다" "$?"

# 5) 예전에 성공했어도 최신 실행이 실패면 중단하고, 예전에 실패했어도 최신이 성공이면 통과한다(목록 순서와 상관없이 만든 시각으로 고른다)
old_ok="$(r completed '"success"' 2026-12-01T00:00:00Z 1)"; new_bad="$(r completed '"failure"' 2026-12-02T00:00:00Z 2)"
run "$WF" "$(run_json "$new_bad,$old_ok")" owner/repo "$SHA" 378257368 CI
[ "$CODE" -eq 1 ]; check "예전 성공 + 최신 실패: 중단" "$?"
old_bad="$(r completed '"failure"' 2026-12-01T00:00:00Z 1)"; new_ok="$(r completed '"success"' 2026-12-02T00:00:00Z 2)"
run "$WF" "$(run_json "$new_ok,$old_bad")" owner/repo "$SHA" 378257368 CI
[ "$CODE" -eq 0 ]; check "예전 실패 + 최신 성공: 통과" "$?"

# 6) 워크플로 이름이 다르면(ID가 다른 것을 가리킴) 조회 오류로 중단
run '{"id":1,"name":"Deploy"}' "$(run_json "$new_ok")" owner/repo "$SHA" 378257368 CI
[ "$CODE" -eq 2 ]; check "이름 불일치: 종료 코드 2" "$?"

# 7) 조회 실패는 통과로 보지 않는다
run FAIL "$(run_json "$new_ok")" owner/repo "$SHA" 378257368 CI
[ "$CODE" -eq 2 ]; check "워크플로 조회 실패: 종료 코드 2" "$?"
run "$WF" FAIL owner/repo "$SHA" 378257368 CI
[ "$CODE" -eq 2 ]; check "실행 목록 조회 실패: 종료 코드 2" "$?"
run "$WF" 'not json' owner/repo "$SHA" 378257368 CI
[ "$CODE" -eq 2 ]; check "실행 목록이 JSON이 아님: 종료 코드 2" "$?"

# 8) 이상한 인자는 거절한다
run "$WF" "$(run_json "$new_ok")" "owner/repo;rm" "$SHA" 378257368 CI
[ "$CODE" -eq 2 ]; check "저장소 형식 오류" "$?"
run "$WF" "$(run_json "$new_ok")" owner/repo "abc1234" 378257368 CI
[ "$CODE" -eq 2 ]; check "SHA가 40자리가 아님" "$?"
run "$WF" "$(run_json "$new_ok")" owner/repo "$SHA" abc CI
[ "$CODE" -eq 2 ]; check "워크플로 ID가 숫자가 아님" "$?"
run "$WF" "$(run_json "$new_ok")" owner/repo "$SHA" 378257368 ""
[ "$CODE" -eq 2 ]; check "워크플로 이름이 비어 있음" "$?"

echo "check-ci.test: 통과 $pass, 실패 $fail"
[ "$fail" -eq 0 ]
