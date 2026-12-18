#!/usr/bin/env bash
# 워크플로의 모든 `uses:`가 커밋 SHA(40자리 16진수)로 고정돼 있는지 검사한다(공급망 방어: 태그·브랜치는 나중에 다른 코드를 가리키게 바뀔 수 있다).
# 사용: check-actions-pinned.sh [검사할 폴더·파일 ...]   (기본: 저장소의 .github/workflows 와 .github/actions)
# 규칙
#   - `owner/repo@<40자리 16진수>` 또는 `owner/repo/경로@<40자리 16진수>` 만 통과(뒤의 `# v1.2.3` 주석은 자유).
#   - 로컬 액션(`./...`)은 같은 저장소 코드라 검사하지 않는다.
#   - `docker://` 는 `@sha256:<64자리 16진수>` 다이제스트가 있어야 통과한다(태그만 있으면 실패).
# 모두 통과하면 0, 하나라도 어기면 1(어긴 줄마다 ::error 로 파일·줄을 남긴다), 검사할 파일이 없으면 2.
# ci.yml 의 "배포 스크립트 테스트"가 실행한다. Dependabot이 SHA를 올려 주는 PR도 이 검사를 통과해야 한다.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
if [ "$#" -gt 0 ]; then targets=("$@"); else targets=("$ROOT/.github/workflows" "$ROOT/.github/actions"); fi

files=()
for t in "${targets[@]}"; do
  if [ -d "$t" ]; then
    while IFS= read -r f; do files+=("$f"); done < <(find "$t" -type f \( -name '*.yml' -o -name '*.yaml' \) | sort)
  elif [ -f "$t" ]; then
    files+=("$t")
  fi
done
[ "${#files[@]}" -gt 0 ] || { echo "검사할 워크플로 파일이 없습니다." >&2; exit 2; }

bad=0
total=0
for f in "${files[@]}"; do
  n=0
  while IFS= read -r line; do
    n=$((n + 1))
    # 주석 줄은 건너뛴다. `uses:` 키(`- uses:` 포함)만 본다
    printf '%s' "$line" | grep -Eq '^[[:space:]]*(-[[:space:]]+)?uses:[[:space:]]' || continue
    # 값만 뽑는다: 키 제거 → 뒤쪽 주석 제거 → 따옴표·공백 제거
    ref="$(printf '%s' "$line" | sed -E 's/^[[:space:]]*(-[[:space:]]+)?uses:[[:space:]]*//; s/[[:space:]]+#.*$//; s/^["'\'']//; s/["'\''][[:space:]]*$//; s/[[:space:]]+$//')"
    total=$((total + 1))
    case "$ref" in
      ./*) continue ;;
      docker://*)
        printf '%s' "$ref" | grep -Eq '@sha256:[0-9a-f]{64}$' && continue ;;
      *)
        printf '%s' "$ref" | grep -Eq '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+(/[A-Za-z0-9_./-]+)?@[0-9a-f]{40}$' && continue ;;
    esac
    echo "::error file=${f#"$ROOT"/},line=$n,title=액션이 SHA로 고정되지 않음::'$ref' 는 40자리 커밋 SHA로 고정해야 합니다(예: owner/repo@<sha> # vX.Y.Z)."
    bad=$((bad + 1))
  done < "$f"
done

if [ "$bad" -gt 0 ]; then echo "FAIL $bad개의 uses 가 SHA로 고정되지 않았습니다(검사 $total개)."; exit 1; fi
echo "OK   uses $total개 모두 SHA로 고정돼 있습니다."
