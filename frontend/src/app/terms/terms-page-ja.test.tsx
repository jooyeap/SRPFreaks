import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createTranslator } from "use-intl/core";
import ja from "../../../messages/ja.json";

// 공용 setup은 한국어 번역을 끼우므로, 이 파일에서만 일본어로 바꿔서 약관 3장·시행일을 확인한다.
vi.mock("next-intl", () => ({
  useTranslations: (namespace: string) => createTranslator({ locale: "ja", messages: ja, namespace } as never),
  useLocale: () => "ja",
  NextIntlClientProvider: ({ children }: { children: unknown }) => children,
}));

import TermsPage from "@/app/terms/page";

describe("이용약관 (일본어)", () => {
  it("3장 마지막 두 항목(s3b4, s3b5)과 시행일 2026年12月6日이 보인다", () => {
    render(<TermsPage />);
    const heading = screen.getByRole("heading", { name: /^3\./ });
    const items = within(heading.closest("section") as HTMLElement).getAllByRole("listitem");
    expect(items.map((li) => li.textContent).slice(-2)).toEqual([ja.Terms.s3b4, ja.Terms.s3b5]);
    expect(screen.getByText(/2026年12月6日/)).toBeInTheDocument();
    expect(screen.queryByText(/2026年10月21日/)).not.toBeInTheDocument();
  });
});
