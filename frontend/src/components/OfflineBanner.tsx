"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { useOnline } from "@/lib/online";

/**
 * 인터넷 연결이 끊기면 화면 위에 안내를 띄운다(연결되면 사라진다). 끊긴 줄 모르고 저장 버튼을 반복해서 누르는 것을 막는다.
 * 헤더 바로 아래(sticky)에 둬서 스크롤해도 보이고, 탭바·모달과 겹치지 않는다.
 * 높이를 `--top-banner-h`로 알린다: 곡 화면의 위쪽 고정 바(SongCompactBar)가 이 안내에 가려지지 않고 바로 아래에 붙는다.
 */
export function OfflineBanner() {
  const t = useTranslations("Offline");
  const online = useOnline();
  // 좁은 화면에서 두 줄이 될 수 있어 실제 높이를 잰다. 안내가 사라지면(ref 정리) 값도 지운다
  const publishHeight = useCallback((el: HTMLParagraphElement | null) => {
    if (!el) return;
    const style = document.documentElement.style;
    const update = () => style.setProperty("--top-banner-h", `${el.offsetHeight}px`);
    update();
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("resize", update);
      style.removeProperty("--top-banner-h");
    };
  }, []);
  if (online) {
    return null;
  }
  return (
    <p ref={publishHeight} role="status" className="break-keep sticky top-0 z-30 border-b border-weak bg-card px-4 py-2 text-center text-[13px] text-weak-text">
      {t("banner")}
    </p>
  );
}
