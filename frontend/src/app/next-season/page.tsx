"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { AdminGate } from "@/components/admin/AdminGate";
import { NextSeasonView } from "@/components/admin/NextSeasonView";
import { canSeeAdminMenu, canUseTestFeatures } from "@/lib/admin";
import { enterSeasonMode } from "@/lib/season-mode";
import { nextSeasonHref, placeFromParams, type NextSeasonPlace } from "@/lib/next-season";

/**
 * 어디를 보고 있는지는 모두 주소 쿼리에 둔다(lib/next-season.ts의 NextSeasonPlace).
 * 한 사람을 여는 것만 기록에 쌓고(링크), 탭·쪽 이동은 replace다. 그래서 상세에서 뒤로 가면 목록이다.
 * useSearchParams는 Suspense 안에서 써야 해서 본문을 따로 나눴다.
 */
function NextSeasonContent({ viewerId, isAdmin }: { viewerId: number; isAdmin: boolean }) {
  const router = useRouter();
  // 이 화면에 들어오는 것이 곧 모드를 켜는 동작이다(D133). 끄는 것은 헤더 아래의 띠가 한다
  useEffect(() => enterSeasonMode(viewerId), [viewerId]);
  const place = placeFromParams(useSearchParams(), viewerId);
  // 목록에서 눌러 들어왔으면 뒤로 한 칸이 곧 목록이다. 주소로 바로 들어왔으면 목록 주소로 바꾼다
  const openedFromList = useRef(false);
  const replace = (next: Partial<NextSeasonPlace>) => router.replace(nextSeasonHref({ ...place, ...next }), { scroll: false });
  return (
    <NextSeasonView
      viewerId={viewerId}
      isAdmin={isAdmin}
      place={place}
      moves={{
        onTabChange: (tab) => replace({ tab }),
        onPageChange: (page) => replace({ page }),
        onFilterChange: (filter) => replace({ filter }),
        onOpenTester: () => {
          openedFromList.current = true;
        },
        onBackToList: () => {
          if (openedFromList.current) {
            openedFromList.current = false;
            router.back();
          } else {
            replace({ userId: null, tab: "single" });
          }
        },
      }}
    />
  );
}

/** 다음 시즌 레이팅 미리보기 (D131, 테스터와 ADMIN 이상, D132). 내 점수와 테스터끼리의 점수를 보는 읽기 전용 화면이다. */
export default function NextSeasonPage() {
  const t = useTranslations();
  return (
    <AdminGate title={t("NextSeason.title")} allow={canUseTestFeatures} loginLead={t("NextSeason.loginLead")}>
      {(viewerId, role) => (
        <Suspense fallback={<p className="text-sm text-fg-sub">{t("Common.loading")}</p>}>
          <NextSeasonContent viewerId={viewerId} isAdmin={canSeeAdminMenu(role)} />
        </Suspense>
      )}
    </AdminGate>
  );
}
