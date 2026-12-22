# SRPFreaks

[![CI](https://github.com/jooyeap/SRPFreaks/actions/workflows/ci.yml/badge.svg)](https://github.com/jooyeap/SRPFreaks/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

GITADORA(Guitar / Bass) 플레이 기록을 **SRN+(SUPER RANDOM PLUS) 옵션으로** 저장하고, SRN+ 기준의 **레이팅 목록**(단일 15 + 그 외 25 = 40채보)과 플레이어 티어를 계산하는 **비공식 팬 웹 서비스**입니다. 한국어·일본어를 지원하고, 모바일 화면을 먼저 설계했습니다.

- 서비스: https://srpfreaks.com
- 공식 서비스가 아니며 KONAMI와 관련이 없습니다. 서버는 KONAMI 계정·세션·쿠키를 받지도 저장하지도 않습니다.

## English summary

- SRPFreaks is an unofficial fan web service for GITADORA (Guitar/Bass) players. It stores play records for one note option (SRN+) and computes a rating list (top 15 single-pattern + top 25 other charts) and a player tier. It is not affiliated with KONAMI.
- Backend: Java 17, Spring Boot, Spring Security + JWT, JPA for writes and MyBatis for complex read-only queries, Flyway, MySQL. Frontend: Next.js (App Router), TypeScript, TanStack Query, Tailwind CSS, Korean/Japanese UI.
- Ratings are never stored; they are computed from a constant table with BigDecimal, and checked by hand-calculated test values.
- Security: Google sign-in only (no passwords), refresh-token rotation with reuse detection, deny-all by default with one regex whitelist for public reads, owner-only access (404 for others' records).
- Quality: about 1,370 backend and 2,600 frontend tests (Testcontainers on a real MySQL), GitHub Actions CI, and every design decision logged with a number (D1 to D118) in `docs/DESIGN.md`.

## 한눈에 보기

| 항목 | 내용 |
|---|---|
| 테스트 | 백엔드 1,366개 (`@Test`·`@ParameterizedTest` 선언, 154개 파일), 프론트엔드 2,635개 (Vitest 실행 결과, 251개 파일) |
| 설계 결정 기록 | `docs/DESIGN.md`에 D1부터 D118까지 번호·날짜·이유를 남김 |
| DB 마이그레이션 | Flyway 23개, `ddl-auto: validate`로 엔티티와 스키마 불일치를 시작 때 차단 |
| 지원 언어 | 한국어·일본어 (next-intl), 다크·라이트 테마 |
| 레이팅 | 24단계 플레이어 티어, 단일 15 + 그 외 25채보 합산 |

수치는 2026-12-11 `main`에서 센 값입니다. 세는 방법은 [테스트·CI·배포](#테스트ci배포) 절에 적었습니다.

## 화면

모두 **샘플 데이터**(가상의 곡명·닉네임)로 만든 360px 모바일 화면이며, 실제 이용자 정보·곡 재킷·KONAMI 로고는 들어 있지 않습니다. 모의 API 응답을 끼운 개발 서버를 Playwright로 캡처했습니다.

| 홈(다크) | 서열표 폴더: 목록 탭 | 서열표 폴더: 현황 탭 |
|---|---|---|
| <img src="docs/images/home-dark.webp" alt="홈 화면: 레이팅, 티어, 서열표 진행도" width="240"> | <img src="docs/images/table-list-dark.webp" alt="서열표 폴더의 목록 탭" width="240"> | <img src="docs/images/table-status-dark.webp" alt="서열표 폴더의 현황 탭: 속성별 현황" width="240"> |

| 곡 상세(서열표 요약 줄) | 레이팅 목록(다크) | 레이팅 목록(라이트) |
|---|---|---|
| <img src="docs/images/song-detail-dark.webp" alt="곡 상세 화면: 서열표 요약 줄과 내 기록" width="240"> | <img src="docs/images/rating-dark.webp" alt="레이팅 목록: 단일 15곡" width="240"> | <img src="docs/images/rating-light.webp" alt="라이트 테마의 레이팅 목록" width="240"> |

## 주요 기능

| 영역 | 내용 |
|---|---|
| 기록 | 곡·채보별 달성률 직접 입력(한 손 입력 패드), 공식 사이트 최근 플레이 20곡 미리보기 후 저장, 풀콤보 표시 |
| 레이팅 | 단일 15 + 그 외 25 목록 계산, 플레이어 티어, 목표 레이팅 추산, 레이팅 스냅샷(추이) |
| 서열표 | 기준 난이도(0.1 단위)별 채보 묶음, 내 달성 현황(EXC / FC / SS / S / S 미만) |
| 곡 | 곡 목록·검색·상세, 관리자 곡·채보 관리 |
| 세트리스트 | 오늘 칠 채보 담기(최대 30곡), 내 레이팅 기준 추천, 기록 저장 시 완료 체크 |
| 커뮤니티 | 공지사항, 건의사항(곡 추가·개선·버그), 공개를 선택한 유저 목록 |
| 공통 | Google 로그인, 한국어·일본어, 다크·라이트 테마, 모바일 우선 화면 |

공지·곡 목록·서열표·유저 목록·설명서는 로그인 없이 읽을 수 있고, 기록 입력과 내 레이팅은 로그인이 필요합니다.

## 설계하면서 고민한 것

번호(D)는 [`docs/DESIGN.md`](docs/DESIGN.md)의 결정 기록입니다. 각 항목은 문제 → 선택 → 이유 순서로 적었습니다.

**1. Refresh 토큰 재발급과 재사용 탐지 (D20, D50)**
- 문제: Refresh 토큰을 Rotation하고 폐기된 토큰이 다시 오면 로그인 전체를 폐기했더니, 탭을 여러 개 동시에 열 때 겹친 재발급 요청이 "재사용"으로 판정돼 정상 사용자의 로그인이 풀렸습니다.
- 선택: 방금 폐기한 토큰이 유예(`jwt.refresh-reuse-grace`, 기본 10초) 안에 다시 오면 **그 요청만 거절**하고 로그인 전체(family)는 폐기하지 않습니다. 유예가 지난 뒤의 재사용은 전체를 폐기합니다.
- 이유: 도난 탐지는 유지하면서 정상 사용 중 로그아웃되는 오탐을 줄이려는 것입니다. Access 토큰은 15분이고 메모리에만 둡니다.

**2. JPA는 쓰기, MyBatis는 복잡한 읽기 (D6)**
- 문제: 엔티티를 바꾸는 쓰기에는 JPA가 맞지만, 집계·레이팅 계산 같은 읽기는 SQL을 직접 보며 다루는 편이 맞다고 판단했습니다.
- 선택: 쓰기와 단순 조회는 JPA, 집계·계산 같은 읽기 전용 쿼리만 MyBatis로 분리했고 MyBatis로는 쓰기를 하지 않습니다. MyBatis는 `#{}`만 쓰고 정렬·필터 값은 화이트리스트로 검증합니다.
- 이유: 역할이 겹치지 않아 어느 쪽을 봐야 하는지 분명하고, 읽기 쿼리는 Testcontainers로 실제 MySQL에서 검증합니다. 연관관계는 기본 LAZY로 두고 필요한 곳에서만 fetch join을 씁니다.

**3. 레이팅은 저장하지 않고 계산 (D3, D18, D32)**
- 문제: 레이팅은 서열표 기준 난이도와 계수에서 나오는 값이라, 저장하면 기준이 바뀔 때 저장된 값과 어긋날 수 있습니다.
- 선택: 서열표 기준 난이도에서 상수 R을 구하는 **상수표 방식**으로 매번 계산하고, 계수(80, 95, 3.2, 20, 기준점 6.0)는 `app_settings`에 둡니다. 예외는 사용자가 누른 시점의 추이 사본인 스냅샷뿐입니다(D32).
- 이유: 계산은 `BigDecimal`로 소수 그대로 하고 응답만 둘째 자리(HALF_UP)로 반올림하며, 티어는 합계의 정수부(소수 버림)로 판정합니다(`docs/DESIGN.md` 7장). 테스트는 달성률 0/80/95/100과 기준 난이도 6.0 전후를 직접 계산한 값으로 검증합니다.

**4. 공개 읽기 경로를 한 곳에 (D43)**
- 문제: 로그인 없이 읽는 화면(공지·곡·서열표·유저 목록)을 열면서도 쓰기와 개인 데이터는 닫아 두어야 합니다.
- 선택: 기본 정책은 deny all이고, 공개 GET 경로는 `PublicReadPaths` 한 곳에 **정규식으로** 적습니다(접두사로 열지 않음). `SecurityConfig`의 `permitAll`과 비로그인 IP별 요청 제한이 같은 목록을 씁니다.
- 이유: 두 곳에 목록이 있으면 어긋나 의도하지 않은 경로가 열릴 수 있어서, 목록을 한 곳에 두고 하나만 고치면 되게 했습니다.

**5. 서버가 공식 사이트와 통신하지 않는 가져오기 (D34, D40, D47)**
- 문제: 최근 플레이를 편하게 넣고 싶지만, 서버가 KONAMI 계정이나 세션을 받거나 공식 사이트에 접속하는 방식은 쓰지 않기로 했습니다(D18).
- 선택: 사용자 브라우저가 이미 열린 공식 페이지를 읽어 SRPFreaks 화면으로 넘기고, 사용자가 **미리보기로 확인한 뒤 저장**합니다. 값은 URL 조각(`#`)에 담아 서버로 전송되지 않게 하며, 주소창에 붙이는 코드는 짧은 로더 하나와 해시(SRI)로 고정한 버전 파일입니다(D47).
- 이유: 계정 정보를 다루지 않는 쪽으로 위험을 줄이고, 붙여넣는 코드가 무엇을 실행하는지 고정해 확인할 수 있게 했습니다.

**6. 개인정보 최소 수집과 완전 삭제 (D19, D20, D26)**
- 선택: 로그인은 Google만 쓰고 비밀번호를 저장하지 않습니다. 탈퇴하면 사용자·기록·Refresh 토큰을 완전히 삭제하고, 감사 로그는 사용자 식별만 지웁니다. 유저 목록은 공개를 선택한 유저만 노출하며 기본은 비공개이고, 이메일·역할·Google ID는 내보내지 않습니다.
- 이유: 모으지 않으면 지킬 것도 줄어듭니다. 사진 입력(D55)도 사진을 저장하지 않고 플레이어 이름·ID를 읽지 않습니다.

**7. 모바일 우선, 테마는 CSS 변수 토큰, 색만으로 말하지 않기 (`docs/DESIGN-UI.md`)**
- 선택: 화면은 360px에서 먼저 확인하고, 다크·라이트 색은 `globals.css`의 CSS 변수로만 관리해 컴포넌트에 색 값을 직접 쓰지 않습니다. 달성 단계는 색과 함께 글자(`S`·`SS`·`FC`·`EXC` 등)를 표시합니다.
- 이유: 테마를 한 곳에서 바꾸고, 색을 구분하기 어려운 환경에서도 의미가 전달되게 하려는 것입니다. 일본어 표기가 길어 정보 줄이 두 줄로 꺾이는 문제는 속성을 재킷 모서리 칩으로 옮겨 풀었고, 그 이유를 `docs/DESIGN-UI.md`에 남겼습니다.

**8. 번복도 기록하는 결정 로그 (D18 → D34)**
- 선택: 결정을 지우지 않고 새 번호로 덧붙입니다. 예를 들어 D18은 공식 사이트 가져오기를 모두 보류했고, 이후 D34가 최근 플레이 가져오기만 범위를 좁혀 되살렸습니다.
- 이유: "왜 그때는 안 했고 지금은 하는가"가 날짜와 이유와 함께 남아, 나중의 내가 또는 다른 사람이 같은 논의를 반복하지 않게 합니다.

### 결정 기록 발췌

결정은 번호(D1~)로 [`docs/DESIGN.md`](docs/DESIGN.md)에 날짜와 이유를 남기고, 바뀌면 지우지 않고 새 번호로 덧붙입니다. 대표적인 것만 옮깁니다. 아래 여덟 가지는 위에서 풀어 썼습니다.

| 번호 | 결정 |
|---|---|
| D3 | 스킬 값은 저장하지 않고 계산한다 (이후 D32에서 사용자가 누른 시점의 스냅샷만 좁게 허용) |
| D6 | JPA(쓰기·단순 조회) + MyBatis(복잡한 읽기), 배포는 로컬 검증 후 GitHub Actions → EC2 |
| D18 | 스킬 계산을 상수표 방식으로 확정, 공식 사이트 가져오기는 보류 |
| D19 | 로그인은 Google만 사용, 비밀번호를 저장하지 않는다 |
| D20 | access 토큰 15분, 탈퇴는 사용자와 기록을 완전히 삭제 |
| D23 | CSV 일괄 입력·내려받기를 만들지 않는다 (기록은 한 건씩 직접 입력) |
| D25 | 기록은 SRN+ 하나만 받는다 (옵션 enum은 확장 대비로 유지) |
| D34·D40 | 공식 사이트 최근 플레이는 서버가 접속하지 않고, 사용자 브라우저가 읽은 한 화면을 미리보기 후 저장 |
| D41 | 한국어·일본어 지원(주소는 바꾸지 않고 쿠키로 언어 선택) |
| D43 | 공지·곡·서열표·유저 목록·설명서는 로그인 없이 GET만 공개, IP 기준 요청 제한 |

## 기술 스택

| 구분 | 사용 기술 |
|---|---|
| 백엔드 | Java 17, Spring Boot, Spring Web MVC, Spring Security + JJWT, Spring Validation, Spring Data JPA, MyBatis, Flyway, springdoc(Swagger), Lombok |
| 프론트엔드 | Next.js(App Router), React, TypeScript, TanStack Query, React Hook Form + Zod, Tailwind CSS, next-intl |
| DB | MySQL 8 (로컬은 Docker) |
| 테스트 | JUnit 5, Mockito, Testcontainers(MySQL) / Vitest, Testing Library |
| 배포 | Docker Compose, nginx, Let's Encrypt(certbot), GitHub Actions → AWS EC2 |

역할 분담: **JPA는 쓰기와 단순 조회**, **MyBatis는 복잡한 읽기 전용 쿼리**(집계, 레이팅 계산)만 맡습니다. MyBatis로는 쓰기를 하지 않습니다.

## 아키텍처

```mermaid
flowchart LR
    U[브라우저] -->|HTTPS| N[nginx]
    N -->|화면| F[Next.js]
    N -->|/api/v1| B[Spring Boot]
    B --> D[(MySQL)]
    B -.->|ID 토큰 검증| G[Google]
    GH[GitHub Actions] -->|SSH 배포| E[EC2 서버<br/>Docker Compose]
```

- nginx가 화면(Next.js)과 API(Spring Boot)를 한 도메인에서 나눠 받습니다.
- 로그인은 Google만 씁니다. 비밀번호를 저장하지 않습니다.
- 배포는 GitHub Actions 화면에서 직접 실행했을 때만 돌고(푸시로는 실행되지 않음), 배포 뒤 점검이 실패하면 워크플로가 실패로 표시됩니다.

### 백엔드 패키지

`com.srpfreaks.backend.{config, controller, service, repository, mapper, entity, dto, security, common}` 계층형 구조입니다. 엔티티를 API에 직접 쓰지 않고 DTO를 거칩니다.

## 데이터 모델

스키마의 기준은 Flyway 마이그레이션(`backend/src/main/resources/db/migration`)이고, `ddl-auto: validate`로 엔티티와 어긋나면 시작 때 막습니다. 핵심 테이블만 그리면 다음과 같습니다.

```mermaid
erDiagram
    users ||--o{ option_records : "기록"
    users ||--o{ setlist_items : "담은 곡"
    users ||--o{ skill_snapshots : "레이팅 추이"
    users ||--o{ refresh_tokens : "재발급(해시만)"
    songs ||--o{ song_difficulties : "채보"
    songs ||--o{ song_titles : "곡명 표기"
    song_difficulties ||--o{ option_records : "달성률"
    song_difficulties ||--o{ difficulty_table_entries : "서열표 등록"
    difficulty_tables ||--o{ difficulty_table_entries : "기준 난이도·속성"
    song_difficulties ||--o{ setlist_items : "세트리스트"
    skill_snapshots ||--o{ skill_snapshot_entries : "당시 40채보"
```

- 기록(`option_records`)은 `note_option` 컬럼으로 옵션을 구분하며, 현재는 `SUPER_RANDOM_PLUS` 하나만 받습니다.
- 달성률은 `DECIMAL(5,2)`(0.00~100.00)이고 프론트(Zod) / 백엔드(Validation) / DB(CHECK) 세 곳에서 검증합니다.
- 삭제는 소프트 삭제(`is_deleted`)이고, 시간은 UTC로 저장해 화면에서 Asia/Seoul로 바꿉니다.
- 레이팅 값과 플레이어 티어는 **저장하지 않고 계산**합니다. 예외는 사용자가 누른 시점의 추이 사본인 스냅샷뿐입니다. 티어 구간표(`player_tiers`)는 사용자와 연결되지 않은 설정 테이블이라 그림에서 뺐습니다.

## 레이팅 계산

서열표의 기준 난이도(T)에서 **레이팅 상수 R**을 구하고, 달성률(A)로 채보 값 V를 계산합니다. 화면 점수는 V × 20입니다.

```
R = 5×T − 15          (T > 6.0)
R = 10×T − 45         (T ≤ 6.0)
V = R × min(A, 80)/100 + 3.2 × min(max(A − 80, 0), 15)/15
점수 = V × 20
```

80%까지는 선형으로 오르고, 80~95%에서 최대 +3.2가 더해지며, 95% 이상은 더 오르지 않습니다. 레벨은 계산에 쓰지 않습니다.

| 기준 난이도 T | 상수 R | 달성률 A | 채보 값 V | 점수 |
|---|---|---|---|---|
| 7.0 | 20 | 95 | 19.20 | 384.00 |
| 7.0 | 20 | 100 | 19.20 | 384.00 |
| 6.5 | 17.5 | 90 | 16.13 | 322.67 |
| 6.0 | 15 | 80 | 12.00 | 240.00 |
| 5.0 | 5 | 90 | 6.13 | 122.67 |
| 5.0 | 5 | 0 | 0.00 | 0.00 |

**목록 구성**: 속성이 단일인 채보 상위 15개 + 그 외(복합·이중·삼중) 상위 25개, 합계 40채보입니다. 곡당 1채보로 거르지 않으며(같은 곡의 다른 채보도 각각 셉니다) Guitar와 Bass는 한 목록입니다. 기준 난이도나 속성이 없는 채보는 계산에서 빠지고 기록만 남습니다.

**플레이어 티어**: 40채보의 점수 합계(정수부) 구간으로 White부터 HSB까지 24단계에서 찾습니다. 구간은 `player_tiers` 테이블에 있어 코드를 고치지 않고 바꿀 수 있습니다.

계수(80, 95, 3.2, 20, 기준점 6.0)와 목록 개수는 `app_settings`의 `rating.*` 설정이고, 수식의 모양은 코드에 있습니다. 자세한 규칙과 동점 처리는 [`docs/DESIGN.md`](docs/DESIGN.md) 7장에 있습니다.

## 보안

비밀값과 운영 설정은 이 저장소에 두지 않습니다. 환경변수 이름은 [`.env.example`](.env.example)에 있는 것만 공개합니다(`JWT_SECRET`, `GOOGLE_CLIENT_ID` 등).

- 기본 정책은 deny all이고 공개 경로만 명시적으로 허용합니다. 비로그인 공개는 GET 읽기 경로 목록(`PublicReadPaths`)에만 열려 있습니다.
- Access 토큰과 Refresh 토큰을 종류(`typ`)로 구분하고, API 인증에는 Access 토큰만 받습니다. Refresh 토큰은 httpOnly + Secure + SameSite=Strict 쿠키로 보내고, DB에는 해시만 저장하며 Rotation과 재사용 탐지를 적용합니다. Access 토큰은 메모리에만 둡니다.
- 로그인은 Google ID 토큰 검증만 쓰고 비밀번호를 저장하지 않습니다. 검증 실패 메시지는 통일합니다.
- 권한은 ROOT > ADMIN > USER 계층이고, `@PreAuthorize`와 서비스 계층의 소유자 검증을 함께 씁니다. 타인의 기록에 접근하면 404로 응답해 존재 여부를 숨깁니다.
- CORS는 허용 Origin 화이트리스트(환경변수)이고 `*`는 쓰지 않습니다. 로그인·재발급·공개 읽기에는 IP별 요청 제한을 둡니다.
- 관리자 작업은 감사 로그(`audit_logs`)에 남기고, MyBatis는 `#{}`만 씁니다. 에러는 공통 형식으로 응답하며 스택트레이스·SQL을 노출하지 않습니다.
- 비밀값(DB 비밀번호, JWT 키, 클라이언트 ID 등)은 코드에 넣지 않고 환경변수로만 받습니다.

## 테스트·CI·배포

**테스트 전략**
- 백엔드: 서비스는 JUnit 5 + Mockito, 쿼리는 Testcontainers MySQL로 실제 DB에서 검증합니다(집계·레이팅 계산 쿼리 필수). 레이팅 계산은 직접 계산한 예시값(달성률 0/80/95/100, 기준 난이도 6.0 전후), 단일/그 외 그룹 분리, 목록이 모자랄 때, 기준 난이도·속성 없는 채보 제외를 확인합니다.
- 보안: 권한별 접근(USER가 ROOT API → 403), 타인 기록 접근, Refresh 토큰으로 API 호출 시 거부.
- 프론트엔드: Vitest + Testing Library로 화면과 입력 규칙(달성률 경계값 포함)을 검사합니다.

**테스트 수 세는 방법**
```bash
# 백엔드: 테스트 선언 수(파라미터화 테스트는 한 번만 셉니다)
grep -rE "@Test|@ParameterizedTest" backend/src/test | wc -l      # 1366
# 프론트엔드: 실제 실행한 테스트 수 (frontend 폴더에서)
npm test                                                           # Tests 2635 passed, Test Files 251
```

**CI** ([`ci.yml`](.github/workflows/ci.yml), `main` 푸시와 PR마다): 서버 셸 스크립트 테스트, 백엔드 테스트(Testcontainers가 MySQL 컨테이너를 띄움), 프론트 테스트(2분할), 프론트 린트·타입 검사·빌드를 병렬로 돌립니다. 같은 브랜치에 새 푸시가 오면 이전 실행은 취소하고, 워크플로 권한은 저장소 읽기뿐입니다.

**배포** ([`deploy.yml`](.github/workflows/deploy.yml)): GitHub Actions 화면에서 사람이 직접 실행했을 때만 돕니다(푸시로는 실행되지 않음). 배포할 브랜치와 다시 빌드할 서비스를 고르면 EC2 서버에서 pull 후 서비스를 한 개씩 재빌드하고, 로그인 없이 부를 수 있는 주소로 화면과 API 응답을 확인합니다. 화면에 표시되는 빌드 해시로 배포 버전을 확인하고, 프론트가 옛 이미지로 남았을 때는 1회 자동 복구를 시도하며, 이어서 Playwright로 배포 후 화면을 찍어 올립니다. 배포는 한 번에 하나만 돌고 실패하면 워크플로가 실패로 표시됩니다. 별도 워크플로가 사이트 응답을 10분마다, DB 백업 상태를 하루 한 번 점검합니다.

## 로컬 실행

```bash
# 1. DB (루트에서) — .env.example을 .env로 복사해 비밀번호를 채웁니다
docker compose up -d

# 2. 백엔드 (backend 폴더에서)
./gradlew bootRun        # Windows: gradlew.bat bootRun
./gradlew test

# 3. 프론트엔드 (frontend 폴더에서)
npm install
npm run dev
npm run lint && npm run typecheck && npm test
```

백엔드에 필요한 환경변수 목록은 `.env.example`을 참고하세요. 값은 저장소에 두지 않습니다. DB를 초기화하려면 `docker compose down -v`를 씁니다.

## 폴더 구조와 문서

```
backend/    Spring Boot (계층형 패키지, Flyway 마이그레이션)
frontend/   Next.js (App Router)
nginx/      운영 리버스 프록시 설정
scripts/    배포·시드 보조 스크립트
docs/       설계 문서
```

| 문서 | 내용 |
|---|---|
| [`docs/DESIGN.md`](docs/DESIGN.md) | 데이터, API, 보안, 계산 규칙, 결정 기록(D1~) |
| [`docs/DESIGN-UI.md`](docs/DESIGN-UI.md) | 화면, 색, 표시 규칙, 변경 이력 |
| [`docs/I18N-GLOSSARY.md`](docs/I18N-GLOSSARY.md) | 일본어 번역 용어집 |
| [`docs/DEPLOY-PLAN.md`](docs/DEPLOY-PLAN.md) | 배포 계획 |
| [`CLAUDE.md`](CLAUDE.md) | AI와 작업할 때의 규칙 |

## 이 프로젝트에서 배운 것 / 다음 계획

혼자 개발하면서 AI와 협업하는 방식을 규칙으로 고정했습니다. 대화 하나가 시안·작업 지시서·검토를 맡는 책임자이고, 구현은 별도 작업자(서브에이전트 또는 별도 대화)가 하며, 작업자는 PR 하나에 기능 하나만 만들고 바뀐 파일·테스트 결과·문서 갱신 여부·막힌 점을 보고합니다. 판단의 근거는 결정 번호(D)로 `docs/DESIGN.md`에 남기고, 마이그레이션·보안에 닿는 변경은 사람이 한 번 더 읽고 확인한 뒤 머지합니다. 보류해 둔 기능(증빙·신고 등)과 사진 입력의 공개 범위는 필요가 생길 때 설계를 먼저 확정한 뒤 한 건씩 다룰 계획입니다.

## 출처

- 서열표(기준 난이도) 정보 제공·설계: イズニャン ([@trist_is](https://x.com/trist_is))
- 레이팅 수식은 스프레드시트 제작자가 만든 지표이며 사용 허락을 받았습니다.

## 라이선스

[MIT License](LICENSE)

## 고지

- 이 프로젝트는 비공식 팬 프로젝트이며 KONAMI와 관련이 없습니다. 서버는 KONAMI 계정·세션·쿠키를 받지도 저장하지도 않습니다.
- 재킷 이미지는 운영자 결정(D21)으로 쓸 수 있습니다. 저작물이라 위험을 알고 쓰는 선택이며, 삭제 요청이 오면 즉시 내립니다.
