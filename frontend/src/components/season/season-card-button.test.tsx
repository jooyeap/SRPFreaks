import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SeasonCardButton } from "@/components/season/SeasonCardButton";
import { seasonRating } from "@/components/season/season-test-data";
import { setJacketData } from "@/lib/jackets";
import type { SeasonCardModel } from "@/lib/season-card";
import { SEASON_CARD_CHOICE_KEY } from "@/lib/season-card-choice";
import ja from "../../../messages/ja.json";
import ko from "../../../messages/ko.json";

const draw = vi.fn<(model: SeasonCardModel, signal?: AbortSignal) => Promise<unknown>>();
vi.mock("@/lib/season-card-draw", () => ({ renderSeasonCard: (model: SeasonCardModel, signal?: AbortSignal) => draw(model, signal) }));

const styleOf = (model: SeasonCardModel) => `${model.design}-${model.layout}`;
const png = (name: string) => `data:image/png;base64,${btoa(name)}`;
const canvasOf = (model: SeasonCardModel) => ({ width: model.width, height: model.height, toDataURL: () => png(styleOf(model)) });
const drawnStyles = () => draw.mock.calls.map(([model]) => styleOf(model));
const pick = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const checked = () => screen.getAllByRole("radio", { checked: true }).map((el) => el.textContent);
const preview = (style: string) => waitFor(() => expect(screen.getByAltText("레이팅 카드 미리보기")).toHaveAttribute("src", png(style)));
const data = seasonRating();
function openDialog() {
  const view = render(<SeasonCardButton data={data} />);
  fireEvent.click(screen.getByRole("button", { name: "카드 이미지" }));
  return view;
}

beforeEach(() => {
  draw.mockReset();
  draw.mockImplementation((model) => Promise.resolve(canvasOf(model)));
  setJacketData(null);
  localStorage.clear();
});

describe("다음 시즌 모드의 카드 이미지 버튼 (D133)", () => {
  it("처음에는 재킷·가로이고, 디자인과 방향을 고를 때마다 본인 데이터로 다시 그린다", async () => {
    openDialog();
    expect(checked()).toEqual(["재킷", "가로"]);
    await preview("jacket-landscape");
    expect(draw.mock.calls[0][0].header.totalText).toBe("10181.56");
    expect(screen.getByRole("radiogroup", { name: "디자인" })).toBeInTheDocument();
    pick("세로");
    await preview("jacket-portrait");
    pick("기본");
    await preview("basic-portrait");
    pick("가로");
    await preview("basic-landscape");
    expect(checked()).toEqual(["기본", "가로"]);
  });

  it("목록은 방향이 세로 하나뿐이고, 다녀오면 고른 방향이 돌아온다", async () => {
    openDialog();
    pick("목록");
    await preview("list-portrait");
    expect(screen.queryByRole("radio", { name: "가로" })).toBeNull();
    expect(checked()).toEqual(["목록", "세로"]);
    pick("세로");
    pick("재킷");
    expect(checked()).toEqual(["재킷", "가로"]);
    await preview("jacket-landscape");
  });

  it("마지막 선택을 기억해 다시 열 때 쓰고, 모르는 값이면 재킷·가로다", async () => {
    const first = openDialog();
    pick("기본");
    pick("세로");
    pick("목록");
    first.unmount();
    const second = openDialog();
    expect(checked()).toEqual(["목록", "세로"]);
    pick("기본");
    expect(checked()).toEqual(["기본", "세로"]);
    await preview("basic-portrait");
    second.unmount();
    localStorage.setItem(SEASON_CARD_CHOICE_KEY, "poster:diagonal");
    openDialog();
    expect(checked()).toEqual(["재킷", "가로"]);
    await preview("jacket-landscape");
  });

  it("빠르게 여러 번 누르면 앞의 그리기를 취소하고 마지막 것만 보인다(늦게 끝나도)", async () => {
    const done: { style: string; finish: () => void; signal?: AbortSignal }[] = [];
    draw.mockImplementation((model, signal) => new Promise((resolve) => done.push({ style: styleOf(model), finish: () => resolve(canvasOf(model)), signal })));
    openDialog();
    pick("기본");
    pick("목록");
    pick("재킷");
    pick("세로");
    expect(done.map((d) => d.signal?.aborted)).toEqual([true, true, true, true, false]);
    await act(async () => done[4].finish());
    await preview("jacket-portrait");
    await act(async () => done.slice(0, 4).forEach((d) => d.finish()));
    await preview("jacket-portrait");
  });

  it("이미 그린 것은 다시 그리지 않고, 캔버스는 바로 비운다", async () => {
    const canvases: { width: number; height: number }[] = [];
    draw.mockImplementation((model) => {
      const canvas = canvasOf(model);
      canvases.push(canvas);
      return Promise.resolve(canvas);
    });
    openDialog();
    await preview("jacket-landscape");
    pick("목록");
    await preview("list-portrait");
    pick("재킷");
    await preview("jacket-landscape");
    expect(drawnStyles()).toEqual(["jacket-landscape", "list-portrait"]);
    expect(canvases.map((c) => [c.width, c.height])).toEqual([[0, 0], [0, 0]]);
  });

  it("보고 있는 그림을 PNG로 저장한다", async () => {
    const blobs: Blob[] = [];
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (blob: Blob) => (blobs.push(blob), "blob:x"), revokeObjectURL: () => {} }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    openDialog();
    pick("목록");
    await preview("list-portrait");
    fireEvent.click(screen.getByRole("button", { name: "PNG 저장" }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(blobs[0].type).toBe("image/png");
    expect(blobs[0].size).toBe("list-portrait".length);
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it("재킷 표시 설정(D54)을 따른다", async () => {
    setJacketData({ enabled: true, jackets: { "100": "/jackets/100.webp" } });
    const on = openDialog();
    await waitFor(() => expect(draw.mock.lastCall?.[0].sections[0].tiles[0].jacketUrl).toBe("/jackets/100.webp"));
    on.unmount();
    setJacketData({ enabled: false, jackets: { "100": "/jackets/100.webp" } });
    openDialog();
    await waitFor(() => expect(draw.mock.lastCall?.[0].sections[0].tiles[0].jacketUrl).toBeNull());
  });

  it("그리지 못하면 안내를 보이고 저장을 막는다. 다른 것을 골랐다가 돌아오면 다시 그린다", async () => {
    draw.mockRejectedValueOnce(new Error("x"));
    openDialog();
    expect(await screen.findByRole("alert")).toHaveTextContent("이미지를 만들지 못했습니다");
    expect(screen.getByRole("button", { name: "PNG 저장" })).toBeDisabled();
    pick("기본");
    await preview("basic-landscape");
    pick("재킷");
    await preview("jacket-landscape");
  });

  it("캔버스가 한도를 넘어 빈 그림이 나오면 실패로 알린다", async () => {
    draw.mockResolvedValue({ width: 1, height: 1, toDataURL: () => "data:," });
    openDialog();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("디자인과 방향의 문구(한국어, 일본어)", () => {
    const words = (m: typeof ko.RatingCard) => [m.designLabel, m.designBasic, m.designJacket, m.designList, m.directionLabel];
    expect(words(ko.RatingCard)).toEqual(["디자인", "기본", "재킷", "목록", "방향"]);
    expect(words(ja.RatingCard)).toEqual(["デザイン", "標準", "ジャケット", "リスト", "向き"]);
  });

  it("곡이 하나도 없으면 버튼이 없다", () => {
    render(<SeasonCardButton data={{ ...data, groups: data.groups.map((group) => ({ ...group, items: [] })) }} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
