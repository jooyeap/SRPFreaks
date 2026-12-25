import { afterEach, describe, expect, it, vi } from "vitest";

// 설정 파일은 불러올 때 환경변수를 한 번 읽는다.
// 그래서 값을 바꿀 때마다 모듈을 새로 불러온다.
async function loadIgnoreBuildErrors() {
  vi.resetModules();
  const { default: config } = await import("../../next.config");
  return config.typescript?.ignoreBuildErrors;
}

describe("next.config의 타입 검사 생략", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("값이 없으면 빌드가 타입을 검사한다", async () => {
    vi.stubEnv("SKIP_BUILD_TYPECHECK", undefined);
    expect(await loadIgnoreBuildErrors()).toBe(false);
  });

  it.each(["", "0", "true"])("값이 \"%s\"이면 계속 검사한다", async (value) => {
    vi.stubEnv("SKIP_BUILD_TYPECHECK", value);
    expect(await loadIgnoreBuildErrors()).toBe(false);
  });

  it("값이 1일 때만 건너뛴다", async () => {
    vi.stubEnv("SKIP_BUILD_TYPECHECK", "1");
    expect(await loadIgnoreBuildErrors()).toBe(true);
  });
});
