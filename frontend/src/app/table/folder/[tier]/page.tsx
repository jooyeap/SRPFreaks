"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useAuth } from "@/components/AuthProvider";
import { LoginBanner } from "@/components/LoginBanner";
import { TierFolderView } from "@/components/table/TierFolderView";
import { folderCarryFromParams } from "@/lib/folder-filter-carry";
import { parseGridPattern } from "@/lib/pattern-grid";
import { ANONYMOUS_VIEWER_ID } from "@/lib/viewer";
import { formatTier } from "@/lib/format";
import { useTranslations } from "next-intl";
import type { Translator } from "@/i18n/translator";

/** 화면 제목. 주소의 값은 사용자가 바꿀 수 있으므로 난이도 모양(`5.8`, `undecided`)일 때만 제목에 붙인다. */
function folderHeading(param: string, t: Translator): string {
  const name = t("Meta.table");
  if (param === "undecided") return `${name} ${formatTier(null, t)}`;
  return /^\d{1,2}\.\d$/.test(param) ? `${name} ${formatTier(Number(param), t)}` : name;
}

/** 서열표 묶음 화면: /table/folder/{기준 난이도 | undecided}. 로그인 없이도 볼 수 있고(D43), 로그인하면 내 기록을 함께 보여 준다. */
function TierFolderContent() {
  const t = useTranslations();
  const params = useParams<{ tier: string }>();
  const searchParams = useSearchParams();
  const { status, user } = useAuth();
  // 속성별 화면의 칸에서 온 속성 필터(`?pattern=복합`). 허용 값(GRID_PATTERNS)이 아니면 무시한다
  const initialPattern = parseGridPattern(searchParams.get("pattern"));

  // 옆 폴더에서 필터를 싣고 넘어왔으면(rec·pat·sort·zero) 그 보기 상태를 이어받는다(D99). 허용 값만 읽는다
  const carry = folderCarryFromParams(new URLSearchParams(searchParams.toString()));

  if (status === "loading") {
    return <p className="text-sm text-fg-sub">{t("Common.loading")}</p>;
  }
  const param = decodeURIComponent(params.tier);
  // key: 난이도를 옮기면 폴더 화면을 새로 만든다(화면 안의 state는 새로 시작한다. 옆 폴더로 가져가야 하는 필터·정렬은 주소 쿼리로 실려 와서 carry로 넘긴다, D99)
  // 주소의 값은 사용자가 바꿀 수 있으므로 그대로 비교만 한다(숫자로 해석하지 않는다). 없는 값이면 "묶음을 찾을 수 없습니다."
  return (
    <>
      {/* 화면 읽기 사용자가 제목으로 화면을 찾을 수 있게 숨은 h1을 둔다.
          보이는 머리는 숫자(`5.8`)뿐이라 무엇의 숫자인지 알 수 없어서 `서열표 5.8`로 읽힌다.
          여기 두면 불러오는 중·오류·없는 난이도에서도 제목이 있다. */}
      <h1 className="sr-only">{folderHeading(param, t)}</h1>
      {user ? null : <LoginBanner />}
      <TierFolderView key={params.tier} userId={user?.id ?? ANONYMOUS_VIEWER_ID} param={param} initialPattern={initialPattern} carry={carry} />
    </>
  );
}

/** useSearchParams는 Suspense 안에서 써야 한다(Next.js 정적 빌드 규칙). */
export default function TierFolderPage() {
  const t = useTranslations();
  return (
    <Suspense fallback={<p className="text-sm text-fg-sub">{t("Common.loading")}</p>}>
      <TierFolderContent />
    </Suspense>
  );
}
