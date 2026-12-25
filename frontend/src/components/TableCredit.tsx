import { useTranslations } from "next-intl";
import { TABLE_CREDIT } from "@/lib/credit";
import { FOOTER_CREDIT_LINK } from "@/lib/hit-area";

/**
 * 서열표 정보 제공자 표기 한 줄. 외부 링크(X)는 새 탭으로 열고, 이쪽 창의 정보가 새 탭에 넘어가지 않도록 noopener를 붙인다.
 * 360px에서도 줄바꿈이 자연스럽게 되도록 한 문장으로 두고 break-words를 쓴다.
 */
export function TableCredit({
  className,
  tall = false,
  short = false,
}: {
  className?: string;
  tall?: boolean;
  /** 서열표 첫 화면의 짧은 표기(`서열표 제공 …`). 전체 문구는 푸터에 그대로 있다 */
  short?: boolean;
}) {
  const t = useTranslations("Footer");
  return (
    <p className={className}>
      {t(short ? "tableCreditShort" : "tableCredit")}{" "}
      <a
        href={TABLE_CREDIT.url}
        target="_blank"
        rel="noopener noreferrer"
        className={`break-words underline underline-offset-2 hover:text-fg ${tall ? FOOTER_CREDIT_LINK : ""}`}
      >
        {TABLE_CREDIT.name} ({TABLE_CREDIT.handle})
      </a>
    </p>
  );
}
