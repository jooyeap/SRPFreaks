import type { MessageKey } from "@/i18n/translator";
import type { AdminMenuIconName } from "@/lib/admin";

/** 시험 기능 하나 */
export interface TestFeature {
  href: string;
  titleKey: MessageKey;
  descriptionKey: MessageKey;
  icon: AdminMenuIconName;
}

/**
 * 테스터에게 먼저 열어 보는 시험 기능 목록(D132). **새 시험 기능은 여기에 한 줄만 추가한다.**
 * 더보기의 `시험 기능`(테스터), PC 헤더의 `시험 기능`(테스터), 관리 메뉴(ADMIN 이상)가 모두 이 목록을 읽는다.
 * 서버 쪽은 그 기능의 서비스에서 TesterAccessPolicy를 부른다.
 */
export const TEST_FEATURES: readonly TestFeature[] = [
  { href: "/next-season", titleKey: "Admin.menuNextSeason", descriptionKey: "Admin.menuNextSeasonDesc", icon: "nextSeason" },
];
