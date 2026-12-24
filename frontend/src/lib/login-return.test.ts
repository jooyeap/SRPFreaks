import { describe, expect, it } from "vitest";
import { loginHref, returnPathFromSearch, safeReturnPath } from "@/lib/login-return";

describe("safeReturnPath: 우리 사이트 화면의 경로만 통과한다", () => {
  it.each([
    "/",
    "/me",
    "/songs/12",
    "/songs/12?chart=34&from=table",
    "/me?tab=rating&view=analysis",
    "/table/folder/5.6?rec=a,b&sort=rate",
    "/songs?q=%E3%81%82%20b",
    "/players/3/compare/12-GUITAR",
    "/loginhelp", // 로그인 화면이 아니라 이름만 비슷한 경로
    "/apidocs",
    "/songs?q=https://example.com", // 쿼리 안의 글자는 이동할 곳이 아니다
    "/songs?q=//example.com",
  ])("%s 은 그대로 돌려준다", (path) => {
    expect(safeReturnPath(path)).toBe(path);
  });

  it.each([
    ["값 없음", null],
    ["undefined", undefined],
    ["빈 글자", ""],
    ["공백", " "],
    ["앞에 공백", " /me"],
    ["슬래시 없는 경로", "me"],
    ["물음표로 시작", "?tab=stats"],
    ["전체 주소", "https://example.com/me"],
    ["대문자 전체 주소", "HTTPS://example.com"],
    ["다른 종류의 주소", "javascript:alert(1)"],
    ["슬래시 두 개", "//example.com"],
    ["슬래시 세 개", "///example.com"],
    ["역슬래시", "/\\example.com"],
    ["중간 역슬래시", "/me\\..\\x"],
    ["탭 글자", "/\t/example.com"],
    ["줄바꿈", "/\n/example.com"],
    ["경로 안의 줄바꿈", "/me\r\nx"],
    ["정리하면 슬래시 두 개", "/.//example.com"],
    ["상위 경로를 정리하면 슬래시 두 개", "/me/..//example.com"],
    ["인코딩된 슬래시 두 개", "/%2Fexample.com"],
    ["인코딩된 역슬래시", "/%5Cexample.com"],
    ["인코딩된 줄바꿈", "/%0Ame"],
    ["해석할 수 없는 인코딩", "/me/%E0%A4%A"],
    ["너무 긴 주소", `/${"a".repeat(2000)}`],
  ])("%s 은 홈으로 바꾼다", (_name, path) => {
    expect(safeReturnPath(path)).toBe("/");
  });

  it("길이는 2000자까지 통과한다", () => {
    const longest = `/${"a".repeat(1999)}`;
    expect(safeReturnPath(longest)).toBe(longest);
  });

  it.each(["/login", "/login/", "/login?next=/me", "/LOGIN", "/%6Cogin", "/me/../login", "/api", "/api/v1/auth/logout", "/me/../api/v1/x"])(
    "로그인 화면·화면이 아닌 주소(%s)는 홈으로 바꾼다",
    (path) => {
      expect(safeReturnPath(path)).toBe("/");
    },
  );

  it("조각(#)은 떼고 돌려준다", () => {
    expect(safeReturnPath("/import#srp=abc")).toBe("/import");
  });
});

describe("loginHref", () => {
  it("보던 경로와 쿼리를 next에 담는다", () => {
    expect(loginHref("/songs/12", "chart=34&from=table")).toBe("/login?next=%2Fsongs%2F12%3Fchart%3D34%26from%3Dtable");
    expect(loginHref("/me", "")).toBe("/login?next=%2Fme");
  });

  it("홈이거나 경로를 모르면 쿼리 없는 /login이다", () => {
    expect(loginHref("/", "")).toBe("/login");
    expect(loginHref(null, "")).toBe("/login");
    expect(loginHref(null, "a=1")).toBe("/login");
  });

  it("로그인 화면에서는 원래 돌아갈 곳을 이어받고, 로그인 화면으로는 돌아가지 않는다", () => {
    expect(loginHref("/login", "next=%2Fme%3Ftab%3Dstats")).toBe("/login?next=%2Fme%3Ftab%3Dstats");
    expect(loginHref("/login", "")).toBe("/login");
    expect(loginHref("/login", "next=%2Flogin")).toBe("/login");
  });

  it("만든 주소를 다시 읽으면 같은 화면이 나온다", () => {
    const href = loginHref("/songs", "q=%E3%81%82%26b&part=GUITAR");
    expect(returnPathFromSearch(href.slice(href.indexOf("?")))).toBe("/songs?q=%E3%81%82%26b&part=GUITAR");
  });
});

describe("returnPathFromSearch", () => {
  it("next가 없거나 허용하지 않는 값이면 홈이다", () => {
    expect(returnPathFromSearch("")).toBe("/");
    expect(returnPathFromSearch("?other=/me")).toBe("/");
    expect(returnPathFromSearch("?next=")).toBe("/");
    expect(returnPathFromSearch("?next=https%3A%2F%2Fexample.com")).toBe("/");
    expect(returnPathFromSearch("?next=%2F%2Fexample.com")).toBe("/");
  });
});
