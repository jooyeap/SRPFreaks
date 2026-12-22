#!/usr/bin/env bash
# resolve-ref.sh + checkout-sha.sh 테스트. 사용: bash scripts/deploy/checkout-sha.test.sh
# 진짜 서버·GitHub는 쓰지 않는다. 임시 폴더에 가짜 원격 저장소(origin)와 "서버 작업 폴더" 복제본을 만들고,
# 가짜 gh가 GitHub의 commits/<ref> 처럼(브랜치·태그·짧은 SHA·긴 SHA 모두 40자리로) 풀어 준다.
# 핵심 확인: 7자리·40자리·태그·브랜치(슬래시 포함) 입력이 모두 같은 40자리로 풀리고, 서버 작업 폴더가 그 정확한 커밋으로 가며,
# 풀지 못한 ref·이상한 글자는 거절하고, 확인 뒤 브랜치가 더 나아가도 확인한 커밋에 머문다.
set -uo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RESOLVE="$DIR/resolve-ref.sh"
CHECKOUT="$DIR/checkout-sha.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail=0
pass=0
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.test GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.test
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null

check() { # 이름, 조건 결과(0이면 통과). VERBOSE=1이면 통과한 것도 보여 준다
  if [ -n "${VERBOSE:-}" ]; then echo "  $1 -> $2"; fi
  if [ "$2" -eq 0 ]; then pass=$((pass + 1)); else echo "FAIL [$1]"; fail=$((fail + 1)); fi
}

# 가짜 원격: main에 커밋 2개, feature/x 브랜치(슬래시 포함)에 커밋 1개 더, 태그 v1은 main의 첫 커밋
ORIGIN="$TMP/origin.git"
SEED="$TMP/seed"
git init -q --bare -b main "$ORIGIN"
git init -q -b main "$SEED"
git -C "$SEED" commit -q --allow-empty -m c1; C1="$(git -C "$SEED" rev-parse HEAD)"
git -C "$SEED" tag v1
git -C "$SEED" commit -q --allow-empty -m c2; C2="$(git -C "$SEED" rev-parse HEAD)"
git -C "$SEED" checkout -q -b feature/x
git -C "$SEED" commit -q --allow-empty -m c3; C3="$(git -C "$SEED" rev-parse HEAD)"
git -C "$SEED" remote add origin "$ORIGIN"
git -C "$SEED" push -q origin main feature/x v1

# 가짜 gh: "gh api repos/<repo>/commits/<ref> --jq .sha" 만 흉내 낸다. ref를 가짜 GitHub(SEED 저장소)에서 rev-parse로 풀어 40자리를 출력한다(없으면 실패).
# 짧은 SHA·태그·브랜치를 모두 풀어 주는 것이 진짜 commits API의 동작이다.
mkdir -p "$TMP/bin"
cat > "$TMP/bin/gh" <<'FAKE'
#!/usr/bin/env bash
ref="${2##*/commits/}"
git -C "$FAKE_GH_REPO" rev-parse --verify --quiet "${ref}^{commit}" 2>/dev/null || exit 1
FAKE
chmod +x "$TMP/bin/gh"

resolve() { # ref
  OUT="$(PATH="$TMP/bin:$PATH" FAKE_GH_REPO="$SEED" bash "$RESOLVE" "${REPO_ARG-owner/repo}" "$@" 2>/dev/null)"
  CODE=$?
}

# 서버 작업 폴더: main을 받아 둔 복제본(--no-local: 원격에서 안 닿는 객체까지 복사하지 않게)(옛 커밋 상태). 입력마다 새로 만든다.
new_server() {
  rm -rf "$TMP/server"
  git clone -q --no-local "$ORIGIN" "$TMP/server" && git -C "$TMP/server" reset -q --hard "$C1"
}
server_run() { # 서버 작업 폴더 안에서 checkout-sha.sh를 "함수로" 불러 실행(ssh 표준 입력 방식과 같은 경로)
  OUT="$(cd "$TMP/server" && bash -c 'source "$1"; shift; checkout_deploy_sha "$@"' _ "$CHECKOUT" "$@" 2>&1)"
  CODE=$?
}
head_of() { git -C "$TMP/server" rev-parse HEAD; }

# 1) 입력 종류마다: 풀기 → 서버가 그 커밋으로 이동
short7="${C2:0:7}"
for pair in "40자리:$C2:$C2" "7자리:$short7:$C2" "태그:v1:$C1" "브랜치(main):main:$C2" "브랜치(슬래시):feature/x:$C3"; do
  IFS=: read -r label input want <<< "$pair"
  resolve "$input"
  [ "$CODE" -eq 0 ] && [ "$OUT" = "$want" ]; check "$label: 40자리로 풀린다" "$?"
  new_server
  server_run "$OUT"
  [ "$CODE" -eq 0 ] && [ "$(head_of)" = "$want" ]; check "$label: 서버가 그 정확한 커밋으로 이동" "$?"
done

# 2) 옛 방식이 왜 깨졌는지 기록: 7자리는 fetch가 실패하고 40자리는 성공한다(회귀 방지용 사실 확인)
new_server
git -C "$TMP/server" fetch -q origin "$short7" 2>/dev/null; [ "$?" -ne 0 ]; check "옛 방식: 7자리 fetch는 실패한다" "$?"

# 3) 확인한 뒤 브랜치가 더 나아가도(새 커밋 푸시) 확인한 40자리 그대로 간다
resolve main; CHECKED="$OUT"
git -C "$SEED" checkout -q main
git -C "$SEED" commit -q --allow-empty -m c4; C4="$(git -C "$SEED" rev-parse HEAD)"
git -C "$SEED" push -q origin main
new_server
server_run "$CHECKED"
[ "$CODE" -eq 0 ] && [ "$(head_of)" = "$CHECKED" ] && [ "$CHECKED" != "$C4" ]; check "확인 뒤 main이 나아가도 확인한 커밋에 머문다" "$?"

# 4) 브랜치에서 떨어진 커밋(어느 브랜치·태그에서도 안 닿음)은 일반 fetch로는 없어서 SHA를 직접 받는다
git -C "$SEED" checkout -q -b tmp "$C4"
git -C "$SEED" commit -q --allow-empty -m orphan-tip; C5="$(git -C "$SEED" rev-parse HEAD)"
git -C "$SEED" push -q origin tmp
git -C "$ORIGIN" config uploadpack.allowReachableSHA1InWant true
git -C "$SEED" push -q origin --delete tmp
new_server
git -C "$TMP/server" cat-file -e "${C5}^{commit}" 2>/dev/null; [ "$?" -ne 0 ]; check "직접 받기 전에는 그 커밋이 서버에 없다" "$?"
server_run "$C5"
if [ "$CODE" -eq 0 ]; then
  [ "$(head_of)" = "$C5" ]; check "지워진 브랜치의 커밋도 40자리로 받아 이동" "$?"
else
  # 원격이 지워진 브랜치의 객체를 이미 정리했다면 못 받는 것이 정상이다(GitHub도 곧 정리한다). 이 경우는 실패를 분명히 알려야 한다.
  printf '%s' "$OUT" | grep -Fq "찾지 못했습니다"; check "받지 못하면 이유를 알리고 실패" "$?"
fi

# 5) 풀 수 없는 ref는 1, 이상한 글자·저장소는 2. 7자리가 서로 다른 커밋을 가리킬 수 없는 가짜 값도 통과시키지 않는다
resolve nosuchbranch
[ "$CODE" -eq 1 ] && [ -z "$OUT" ]; check "없는 ref: 종료 코드 1" "$?"
resolve "main;rm"
[ "$CODE" -eq 2 ]; check "이상한 글자: 종료 코드 2" "$?"
resolve ""
[ "$CODE" -eq 2 ]; check "빈 ref: 종료 코드 2" "$?"
REPO_ARG="owner/repo;x" resolve main
[ "$CODE" -eq 2 ]; check "저장소 형식 오류: 종료 코드 2" "$?"

# 6) checkout-sha.sh는 40자리만 받는다(7자리·브랜치 이름·빈 값은 거절하고 작업 폴더를 건드리지 않는다)
new_server; before="$(head_of)"
for bad in "$short7" main "" "${C2}0" "ZZ${C2:2}"; do
  server_run "$bad"
  [ "$CODE" -eq 2 ] && [ "$(head_of)" = "$before" ]; check "40자리가 아니면 거절: '${bad:0:10}'" "$?"
done
server_run "0000000000000000000000000000000000000000"
[ "$CODE" -ne 0 ] && [ "$(head_of)" = "$before" ]; check "없는 40자리: 실패하고 그대로 둔다" "$?"

# 7) 분리된 HEAD에서 다시 다른 SHA·브랜치 커밋으로 옮길 수 있다(연속 배포·롤백)
new_server
server_run "$C3"; server_run "$C1"
[ "$CODE" -eq 0 ] && [ "$(head_of)" = "$C1" ]; check "분리된 HEAD에서 다시 이동" "$?"

# 8) ssh 표준 입력 방식과 같은 경로: 파일 내용을 먼저 보내고 뒤에 본문을 이어 붙여 `bash -s`로 실행해도 함수가 정의되고 직접 실행 분기는 타지 않는다
new_server
OUT="$(cd "$TMP/server" && { cat "$CHECKOUT"; printf 'checkout_deploy_sha "$1"\n'; } | bash -s -- "$C2" 2>&1)"; CODE=$?
[ "$CODE" -eq 0 ] && [ "$(head_of)" = "$C2" ]; check "stdin(bash -s)로 보낸 함수가 동작" "$?"
# 직접 실행(인자 없이)하면 거절한다
OUT="$(cd "$TMP/server" && bash "$CHECKOUT" 2>&1)"; CODE=$?
[ "$CODE" -eq 2 ]; check "직접 실행도 40자리 검사" "$?"

echo "checkout-sha.test: 통과 $pass, 실패 $fail"
[ "$fail" -eq 0 ]
