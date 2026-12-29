import { useTranslations } from "next-intl";

/**
 * 다음 시즌 기준이 아직 없는 자리의 안내(D133). 지금 시즌 값을 그대로 두면 두 기준이 섞이므로 값 대신 이 글을 보인다.
 * title은 숨긴 것의 이름이다. 한 화면에 여러 개일 수 있어 무엇이 없는지 알린다.
 */
export function SeasonPending({ title }: { title?: string }) {
  const t = useTranslations("Season");
  return (
    <section aria-label={title} className="flex flex-col gap-1 rounded-2xl border border-line bg-card p-4">
      {title ? <h2 className="text-sm font-bold text-fg">{title}</h2> : null}
      <p className="break-keep text-[13px] leading-relaxed text-fg-sub">{t("pending")}</p>
    </section>
  );
}
