import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SeasonCardButton } from "@/components/season/SeasonCardButton";
import { seasonRating } from "@/components/season/season-test-data";
import { setJacketData } from "@/lib/jackets";
import type { SeasonCardModel } from "@/lib/season-card";

const draw = vi.fn<(model: SeasonCardModel) => Promise<unknown>>();
vi.mock("@/lib/season-card-draw", () => ({ renderSeasonCard: (model: SeasonCardModel) => draw(model) }));

beforeEach(() => {
  draw.mockReset();
  draw.mockResolvedValue({ toDataURL: () => "data:image/png;base64,AAAA", toBlob: vi.fn() });
  setJacketData(null);
});

describe("다음 시즌 모드의 카드 이미지 버튼 (D133)", () => {
  it("지금 시즌과 같은 창에서 50곡 카드를 그리고, 배치를 바꾸면 다시 그린다", async () => {
    render(<SeasonCardButton data={seasonRating()} />);
    fireEvent.click(screen.getByRole("button", { name: "카드 이미지" }));
    expect(await screen.findByAltText("레이팅 카드 미리보기")).toHaveAttribute("src", "data:image/png;base64,AAAA");
    expect(screen.getByRole("button", { name: "PNG 저장" })).toBeEnabled();
    expect(draw.mock.calls[0][0]).toMatchObject({ layout: "landscape", header: { totalText: "10181.56" } });
    fireEvent.click(screen.getByRole("radio", { name: "세로" }));
    await waitFor(() => expect(draw).toHaveBeenCalledTimes(2));
    expect(draw.mock.calls[1][0].layout).toBe("portrait");
  });

  it("재킷 표시 설정(D54)을 따른다", async () => {
    setJacketData({ enabled: true, jackets: { "100": "/jackets/100.webp" } });
    const on = render(<SeasonCardButton data={seasonRating()} />);
    fireEvent.click(screen.getByRole("button", { name: "카드 이미지" }));
    await waitFor(() => expect(draw.mock.lastCall?.[0].sections[0].tiles[0].jacketUrl).toBe("/jackets/100.webp"));
    on.unmount();
    setJacketData({ enabled: false, jackets: { "100": "/jackets/100.webp" } });
    render(<SeasonCardButton data={seasonRating()} />);
    fireEvent.click(screen.getByRole("button", { name: "카드 이미지" }));
    await waitFor(() => expect(draw.mock.lastCall?.[0].sections[0].tiles[0].jacketUrl).toBeNull());
  });

  it("그리지 못하면 안내를 보이고 저장을 막는다", async () => {
    draw.mockRejectedValue(new Error("x"));
    render(<SeasonCardButton data={seasonRating()} />);
    fireEvent.click(screen.getByRole("button", { name: "카드 이미지" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("이미지를 만들지 못했습니다");
    expect(screen.getByRole("button", { name: "PNG 저장" })).toBeDisabled();
  });

  it("곡이 하나도 없으면 버튼이 없다", () => {
    const data = seasonRating();
    render(<SeasonCardButton data={{ ...data, groups: data.groups.map((group) => ({ ...group, items: [] })) }} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
