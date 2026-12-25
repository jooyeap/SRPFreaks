import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SongDetailTab } from "@/lib/song-detail-tab";
import Page from "./page";

const replace = vi.fn();
let query = "";
vi.mock("next/navigation", () => ({
  useParams: () => ({ songId: "1" }),
  usePathname: () => "/songs/1",
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(query),
}));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ status: "anonymous", user: null }) }));
vi.mock("@/components/song/SongPageTitle", () => ({ SongPageTitle: () => null }));
vi.mock("@/components/song/SongDetailView", () => ({
  SongDetailView: ({ tab, onTabChange }: { tab: SongDetailTab; onTabChange: (tab: SongDetailTab) => void }) => (
    <>
      <p>탭 {tab}</p>
      <button onClick={() => onTabChange("rating")}>레이팅</button>
      <button onClick={() => onTabChange("compare")}>비교</button>
    </>
  ),
}));

describe("곡 상세 주소의 탭", () => {
  beforeEach(() => replace.mockReset());

  it("주소의 탭으로 열고, 모르는 값이면 첫 탭이다", () => {
    query = "from=table&chart=2&tab=info";
    const view = render(<Page />);
    expect(screen.getByText("탭 info")).toBeInTheDocument();
    view.unmount();
    query = "tab=<script>";
    render(<Page />);
    expect(screen.getByText("탭 compare")).toBeInTheDocument();
  });

  it("탭을 바꾸면 다른 값은 두고 탭만 replace로 바꾸며 스크롤하지 않는다. 첫 탭은 주소에 쓰지 않는다", () => {
    query = "from=table&chart=2&tab=info";
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "레이팅" }));
    expect(replace).toHaveBeenLastCalledWith("/songs/1?from=table&chart=2&tab=rating", { scroll: false });
    fireEvent.click(screen.getByRole("button", { name: "비교" }));
    expect(replace).toHaveBeenLastCalledWith("/songs/1?from=table&chart=2", { scroll: false });
  });
});
