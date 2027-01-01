import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextSeasonApplyCard } from "@/components/admin/NextSeasonApplyCard";
import { jaT } from "@/i18n/ja-translator";
import type { NextSeasonApplyStatus } from "@/lib/next-season-apply";

const base: NextSeasonApplyStatus = { all: 6, tier: 5, pattern: 3, recommend: 2, ratingEnabled: 0, version: "v1", lastApply: null };
const LAST = { id: 4, chartCount: 6, appliedAt: "2027-01-15T12:00:00Z" };
const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code, headers: { "Content-Type": "application/json" } });
const fetchMock = vi.fn<typeof fetch>();
let status = base;
let post: (url: string) => Response;

beforeEach(() => {
  status = base;
  fetchMock.mockReset();
  fetchMock.mockImplementation((input, init) => Promise.resolve(init?.method === "POST" ? post(String(input)) : json(status)));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <NextSeasonApplyCard viewerId={1} />
    </QueryClientProvider>,
  );
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([url, init]) => [String(url).replace(/.*\/api\/v1/, ""), init?.body ? JSON.parse(String(init.body)) : null]);
const openApply = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "지금 시즌에 적용" }));
  return within(screen.getByRole("heading", { name: "지금 시즌에 적용할까요?" }).closest("dialog")!);
};

describe("다음 시즌 변경 적용 카드 (D135)", () => {
  it("확인 창에서 개수를 보고 `적용`을 입력해야 버튼이 켜지고, 본 내용의 버전을 보낸다", async () => {
    post = () => {
      status = { all: 0, tier: 0, pattern: 0, recommend: 0, ratingEnabled: 0, version: "v0", lastApply: LAST };
      return json({ chartCount: 6 });
    };
    show();
    expect(await screen.findByRole("heading", { name: "다음 시즌 변경 적용" })).toBeInTheDocument();
    expect(await screen.findByText(/50곡 규칙/)).toBeInTheDocument();
    const sheet = await openApply();
    expect(sheet.getAllByRole("definition").map((d) => d.textContent)).toEqual(["6", "5", "3", "2", "0"]);
    expect(sheet.getAllByRole("term").map((d) => d.textContent)).toEqual(["바뀌는 채보", "난이도 변경", "속성 변경", "추천도 변경", "레이팅 반영 변경"]);
    const button = sheet.getByRole("button", { name: "6개 적용" });
    expect(button).toBeDisabled();
    fireEvent.change(sheet.getByRole("textbox"), { target: { value: "적" } });
    expect(button).toBeDisabled();
    fireEvent.change(sheet.getByRole("textbox"), { target: { value: "적용" } });
    fireEvent.click(button);

    expect(await screen.findByText("채보 6개를 지금 시즌에 적용했습니다.")).toBeInTheDocument();
    expect(screen.getByText(/2027-01-15 21:00/)).toBeInTheDocument();
    expect(posts()).toEqual([["/admin/next-season-applies", { version: "v1" }]]);
    expect(screen.queryByRole("button", { name: "지금 시즌에 적용" })).toBeNull();
  });

  it("그사이 달라졌으면 이유를 알리고 새 개수로 다시 입력하게 한다", async () => {
    post = () => {
      status = { ...base, all: 7, version: "v2" };
      return json({ code: "NEXT_SEASON_CHANGED", message: "x" }, 409);
    };
    show();
    const sheet = await openApply();
    fireEvent.change(sheet.getByRole("textbox"), { target: { value: "적용" } });
    fireEvent.click(sheet.getByRole("button", { name: "6개 적용" }));

    expect(await sheet.findByRole("alert")).toHaveTextContent("변경 목록이 달라졌습니다.");
    expect(await sheet.findByRole("button", { name: "7개 적용" })).toBeDisabled();
    expect(sheet.getByRole("textbox")).toHaveValue("");
  });

  it("변경이 없으면 버튼이 꺼지고 이유가 있다", async () => {
    status = { ...base, all: 0, tier: 0, pattern: 0 };
    show();
    expect(await screen.findByRole("button", { name: "지금 시즌에 적용" })).toBeDisabled();
    expect(screen.getByText("적용할 변경이 없습니다.")).toBeInTheDocument();
  });

  it("되돌리기도 확인을 거치고, 건너뛴 채보 수를 알린다", async () => {
    status = { all: 0, tier: 0, pattern: 0, recommend: 0, ratingEnabled: 0, version: "v0", lastApply: LAST };
    post = () => {
      status = base;
      return json({ restored: 5, skipped: 1 });
    };
    show();
    fireEvent.click(await screen.findByRole("button", { name: "되돌리기" }));
    expect(posts()).toEqual([]);
    const confirm = within(screen.getByRole("heading", { name: "적용을 되돌릴까요?" }).closest("dialog")!);
    fireEvent.click(confirm.getByRole("button", { name: "되돌리기" }));

    expect(await screen.findByRole("status")).toHaveTextContent("채보 5개를 되돌렸습니다. 적용한 뒤에 다시 고친 1개는 그대로 두었습니다.");
    expect(posts()).toEqual([["/admin/next-season-applies/4/revert", null]]);
    await waitFor(() => expect(screen.getByRole("button", { name: "지금 시즌에 적용" })).toBeEnabled());
  });

  it("일본어 확인 문구는 `適用`이다", () => {
    expect(jaT("NextSeasonApply.confirmWord")).toBe("適用");
  });

  it("붉은 글자와 붉은 버튼의 글자 대비가 두 테마에서 4.5 이상이다", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const token = (selector: string, name: string) => {
      const start = css.indexOf(selector);
      return new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css.slice(start, css.indexOf("}", start)))![1];
    };
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    for (const theme of [":root {", ':root[data-theme="light"] {']) {
      expect(ratio(token(theme, "--danger"), token(theme, "--card"))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(token(theme, "--page"), token(theme, "--danger"))).toBeGreaterThanOrEqual(4.5);
    }
  });
});
