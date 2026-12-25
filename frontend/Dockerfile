# ---------- 1단계: 의존성 ----------
FROM node:22-alpine AS deps
WORKDIR /app
# package*.json만 먼저 복사해 둔다. 소스가 바뀌어도 이 층은 캐시되어 다시 설치하지 않는다.
COPY package.json package-lock.json ./
# 설치 스크립트(postinstall 등)를 실행하지 않는다(공급망 방어)
RUN npm ci --ignore-scripts

# ---------- 2단계: 빌드 ----------
FROM node:22-alpine AS build
WORKDIR /app
# 아래 세 값은 "빌드할 때" 코드에 고정된다. 실행 중 환경변수로는 바꿀 수 없다.
# - NEXT_PUBLIC_GOOGLE_CLIENT_ID: 브라우저 코드에 들어간다 (공개돼도 되는 값)
# - NEXT_PUBLIC_CONTACT_EMAIL: 푸터에 보이는 문의 메일 (비어 있으면 숨김)
# - BACKEND_URL: /api 요청을 넘길 백엔드 주소. compose 안에서는 서비스 이름으로 부른다
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID
ARG NEXT_PUBLIC_CONTACT_EMAIL=
ARG BACKEND_URL=http://backend:8080
ENV NEXT_PUBLIC_GOOGLE_CLIENT_ID=$NEXT_PUBLIC_GOOGLE_CLIENT_ID \
    NEXT_PUBLIC_CONTACT_EMAIL=$NEXT_PUBLIC_CONTACT_EMAIL \
    BACKEND_URL=$BACKEND_URL \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules node_modules
COPY . .
# GIT_SHA: 배포 때 서버가 넘기는 커밋 7자리(푸터와 /version에 보인다). 소스 복사 "뒤에" 두어, 값이 바뀌면 빌드 단계가 캐시 없이 다시 돌게 한다.
ARG GIT_SHA=unknown
ENV NEXT_PUBLIC_GIT_SHA=$GIT_SHA
# 이미지 빌드에서는 타입 검사를 건너뛴다. 이 단계가 메모리와 시간을 가장 많이 쓴다.
# 같은 검사는 CI가 하고, Deploy는 CI가 성공한 커밋만 받는다.
# 이 명령에만 값을 준다. CI와 로컬에는 켜지 않는다(next.config.ts 참고).
RUN SKIP_BUILD_TYPECHECK=1 npm run build

# ---------- 3단계: 실행 ----------
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# standalone 출력에는 서버와 필요한 모듈만 들어 있다. 정적 파일과 public은 따로 복사한다
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public

# root가 아닌 기본 제공 사용자(node)로 실행한다
USER node
EXPOSE 3000

# localhost는 alpine에서 IPv6(::1)로 먼저 풀리는데 Next 서버는 IPv4(0.0.0.0)만 열어서 연결이 거부된다. 그래서 127.0.0.1로 부른다
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:3000/ || exit 1

CMD ["node", "server.js"]
