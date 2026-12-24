import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createTranslator } from "use-intl/core";
import ja from "../../../messages/ja.json";
import ko from "../../../messages/ko.json";

// 공용 setup은 한국어 번역만 끼우므로 이 파일에서는 locale을 바꿔 ko/ja를 모두 확인한다.
const state = vi.hoisted(() => ({ locale: "ko" as "ko" | "ja" }));
vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) =>
    createTranslator({ locale: state.locale, messages: state.locale === "ja" ? ja : ko, namespace } as never),
}));

import { HiddenChartsNotice } from "@/components/table/HiddenChartsNotice";
import type { HiddenCharts } from "@/lib/table-hidden";

const base: HiddenCharts = { count: 38, recommend: ["하"], includesUnrated: false, clear: { recommend: [] } };

describe("HiddenChartsNotice 문구", () => {
  it.each([
    ["ko", base, "추천 하 38곡을 숨겼습니다.", "모두 보기"],
    ["ko", { ...base, recommend: ["상", "중"] }, "추천 상·중 38곡을 숨겼습니다.", "모두 보기"],
    ["ko", { ...base, includesUnrated: true }, "추천 하 등 38곡을 숨겼습니다.", "모두 보기"],
    ["ko", { ...base, recommend: [], includesUnrated: true }, "필터로 38곡을 숨겼습니다.", "모두 보기"],
    ["ja", base, "おすすめ 低の38曲を非表示にしています。", "すべて表示"],
    ["ja", { ...base, includesUnrated: true }, "おすすめ 低など38曲を非表示にしています。", "すべて表示"],
    ["ja", { ...base, recommend: [] }, "フィルターで38曲を非表示にしています。", "すべて表示"],
  ] as const)("%s: %o", (locale, hidden, text, button) => {
    state.locale = locale;
    render(<HiddenChartsNotice hidden={{ ...hidden, recommend: [...hidden.recommend] }} onShowAll={vi.fn()} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: button })).toBeInTheDocument();
  });
});
