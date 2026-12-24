import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SongPageTitle } from "@/components/song/SongPageTitle";
import { songKeys } from "@/lib/songs";

const detail = (id: number, title: string) => ({
  id, title, artist: null, addedVersion: null, titleFolder: null, bpmMin: null, bpmMax: null, source: null, titles: [], difficulties: [],
});

describe("곡 화면의 탭 제목", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let client: QueryClient;
  const ui = (songId: number) => (
    <QueryClientProvider client={client}>
      <SongPageTitle songId={songId} />
    </QueryClientProvider>
  );

  beforeEach(() => {
    client = new QueryClient();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    document.title = "곡 | SRPFreaks"; // songs/layout.tsx가 정하는 기본 제목
  });
  afterEach(() => vi.unstubAllGlobals());

  it("화면이 곡을 받으면 곡 이름으로 바뀌고, 곡 API를 따로 부르지 않는다", async () => {
    render(ui(5));
    expect(document.title).toBe("곡 | SRPFreaks"); // 아직 못 받았거나 못 불러왔을 때

    client.setQueryData(songKeys.detail(5), detail(5, "Test Song"));
    await waitFor(() => expect(document.title).toBe("Test Song | SRPFreaks"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("다른 곡으로 옮기면 이전 곡 이름이 남지 않는다", async () => {
    client.setQueryData(songKeys.detail(5), detail(5, "Test Song"));
    const view = render(ui(5));
    expect(document.title).toBe("Test Song | SRPFreaks");

    view.rerender(ui(6));
    expect(document.title).toBe("곡 | SRPFreaks");
    client.setQueryData(songKeys.detail(6), detail(6, "Next Song"));
    await waitFor(() => expect(document.title).toBe("Next Song | SRPFreaks"));
  });

  it("기본 제목이 늦게 들어와도 곡 이름으로 다시 맞추고, 다른 화면의 제목은 그대로 둔다", async () => {
    client.setQueryData(songKeys.detail(5), detail(5, "Test Song"));
    render(ui(5));
    document.title = "곡 | SRPFreaks"; // Next가 이 화면의 메타데이터를 늦게 넣은 경우
    await waitFor(() => expect(document.title).toBe("Test Song | SRPFreaks"));

    document.title = "서열표 | SRPFreaks";
    await new Promise((resolve) => setTimeout(resolve, 0)); // 감시가 돌 시간을 준다
    expect(document.title).toBe("서열표 | SRPFreaks");
  });

  it("화면을 떠나면 기본 제목으로 되돌린다", () => {
    client.setQueryData(songKeys.detail(5), detail(5, "Test Song"));
    const view = render(ui(5));
    view.unmount();
    expect(document.title).toBe("곡 | SRPFreaks");
  });

  it("다음 화면이 이미 제목을 바꿨으면 덮어쓰지 않는다", () => {
    client.setQueryData(songKeys.detail(5), detail(5, "Test Song"));
    const view = render(ui(5));
    document.title = "서열표 | SRPFreaks";
    view.unmount();
    expect(document.title).toBe("서열표 | SRPFreaks");
  });
});
