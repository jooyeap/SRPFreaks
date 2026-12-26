"use client";

import { LocaleSegments, ThemeSegments } from "@/components/DisplaySegments";

/**
 * 더보기 시트(모바일) 맨 아래 설정 띠: [화면 테마: 라이트 | 다크] [언어: 한국어 | 日本語]를 두 칸 나란히 둔다.
 * 이동 메뉴와 설정 줄이 섞이지 않게 시트 아래로 모았고, 로그인 여부와 상관없이 같은 컴포넌트를 쓴다.
 * 분할 버튼과 전환 로직은 설정 화면과 함께 쓰는 DisplaySegments에 있다.
 * 누르는 즉시 적용되고 저장 버튼은 없다.
 */
export function MoreSettingsStrip() {
  return (
    <div className="mt-2 grid grid-cols-2 gap-2 border-t border-line pt-2">
      <ThemeSegments variant="strip" />
      <LocaleSegments variant="strip" />
    </div>
  );
}
