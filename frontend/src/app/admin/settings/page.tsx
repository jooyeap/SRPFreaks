"use client";

import { useTranslations } from "next-intl";
import { AdminGate } from "@/components/admin/AdminGate";
import { NextSeasonApplyCard } from "@/components/admin/NextSeasonApplyCard";
import { SettingsAdminView } from "@/components/admin/SettingsAdminView";

/** 운영 설정 화면 (ROOT 전용). 맨 아래에 다른 설정과 떨어뜨려 다음 시즌 난이도·속성 적용(D135)을 둔다. */
export default function SettingsAdminPage() {
  const t = useTranslations();
  return (
    <AdminGate title={t("Admin.settingsTitle")}>
      {(viewerId, role) => (
        <div className="flex flex-col gap-8">
          <SettingsAdminView viewerId={viewerId} />
          {role === "ROOT" ? <NextSeasonApplyCard viewerId={viewerId} /> : null}
        </div>
      )}
    </AdminGate>
  );
}
