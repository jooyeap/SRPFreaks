import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { buildContentSecurityPolicy } from "./src/lib/csp";

/**
 * 개발 중 /api/* 요청을 백엔드로 넘긴다 (rewrite).
 *
 * 브라우저는 항상 같은 주소(localhost:3000)로만 요청하므로 CORS가 필요 없고, Refresh 쿠키(SameSite=Strict,
 * Path=/api/v1/auth)도 그대로 따라간다. 운영에서도 "같은 도메인 + 리버스 프록시가 /api를 백엔드로 보냄"
 * (D20-3)이라 같은 모양이다.
 *
 * 백엔드 주소는 서버 쪽 환경변수 BACKEND_URL로 바꿀 수 있다 (기본 http://localhost:8080).
 * NEXT_PUBLIC_ 접두사가 없으므로 브라우저 코드에는 노출되지 않는다.
 */
const backendUrl = process.env.BACKEND_URL ?? "http://localhost:8080";

const nextConfig: NextConfig = {
  // 배포용: 실행에 필요한 파일만 .next/standalone 에 모아 준다. Docker 이미지에 node_modules 전체를 넣지 않아도 된다.
  output: "standalone",
  // 서버 이미지 빌드에서만 타입 검사를 건너뛴다(메모리와 시간을 아끼려고).
  // 같은 검사는 CI가 먼저 하고, Deploy는 CI가 성공한 커밋만 배포한다.
  // 값은 Dockerfile의 build 단계에서만 켠다.
  // 정확히 "1"일 때만 건너뛰므로 로컬과 CI의 빌드는 계속 검사한다.
  typescript: { ignoreBuildErrors: process.env.SKIP_BUILD_TYPECHECK === "1" },
  // 모든 화면 응답에 CSP를 붙인다 (정책 내용과 이유는 src/lib/csp.ts)
  async headers() {
    return [
      // 가져오기 로더(D47): 공식 사이트가 이 폴더의 버전 파일을 SRI(crossorigin)로 불러오므로 CORS를 허용한다.
      // 버전 파일은 내용이 바뀌지 않는다(바뀌면 새 버전 이름) → 오래 캐시해도 안전하다. 공개 정적 파일이라 비밀값은 없다.
      {
        source: "/import-loader/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: buildContentSecurityPolicy(process.env.NODE_ENV !== "production") },
        ],
      },
    ];
  },
  // 레이팅 화면이 마이페이지(/me)로 바뀌었다. 북마크·공유된 옛 주소가 끊기지 않게 임시(307) 이동으로 보낸다.
  async redirects() {
    return [{ source: "/rating", destination: "/me", permanent: false }];
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }];
  },
};

// 다국어(next-intl): src/i18n/request.ts가 요청마다 언어와 번역 문구를 정한다
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
