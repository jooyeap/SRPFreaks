import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// 서열표 폴더 화면의 화면 읽기용 h1만 확인한다. 화면 본체는 tier-folder-view.test.tsx가 따로 시험한다.
const nav = vi.hoisted(() => ({ tier: "5.8" }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ tier: nav.tier }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ status: "authenticated", user: { id: 1 } }) }));
vi.mock("@/components/table/TierFolderView", () => ({ TierFolderView: (p: { param: string }) => <div data-testid="folder">{p.param}</div> }));

import TierFolderPage from "@/app/table/folder/[tier]/page";

describe("서열표 폴더 화면의 h1", () => {
  it.each([
    ["5.8", "서열표 5.8"],
    ["undecided", "서열표 미정"],
    ["abc", "서열표"], // 주소에 아무 글자나 넣어도 제목에 그대로 나오지 않는다
  ])("주소가 %s이면 제목은 `%s` 하나이고 보이지 않는다", (param, heading) => {
    nav.tier = param;
    render(<TierFolderPage />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent(new RegExp(`^${heading}$`));
    expect(h1).toHaveClass("sr-only");
    expect(screen.getByTestId("folder")).toHaveTextContent(param);
  });
});
