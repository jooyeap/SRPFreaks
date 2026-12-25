import { describe, expect, it } from "vitest";
import { parseSongDetailTab, songDetailTabsFor, visibleSongDetailTab, withSongDetailTab } from "@/lib/song-detail-tab";

describe("곡 상세 탭(tab)", () => {
  it("목록에 있는 값만 받고 모르는 값은 첫 탭으로 본다", () => {
    for (const tab of ["compare", "rating", "songs", "info"] as const) expect(parseSongDetailTab(tab)).toBe(tab);
    for (const raw of ["Rating", "<script>", "", null, undefined]) expect(parseSongDetailTab(raw)).toBe("compare");
  });

  it("비로그인이면 로그인이 필요한 탭을 빼고, 그 탭이 주소에 있으면 보이는 첫 탭으로 바꾼다", () => {
    expect(songDetailTabsFor(true)).toEqual(["compare", "rating", "songs", "info"]);
    expect(songDetailTabsFor(false)).toEqual(["songs", "info"]);
    expect(visibleSongDetailTab("rating", false)).toBe("songs");
    expect(visibleSongDetailTab("info", false)).toBe("info");
    expect(visibleSongDetailTab("rating", true)).toBe("rating");
  });

  it("첫 탭은 주소에 쓰지 않는다", () => {
    expect(withSongDetailTab("/songs/1?from=table&chart=2", "compare")).toBe("/songs/1?from=table&chart=2");
    expect(withSongDetailTab("/songs/1?from=table&chart=2", "info")).toBe("/songs/1?from=table&chart=2&tab=info");
    expect(withSongDetailTab("/songs/1", "songs")).toBe("/songs/1?tab=songs");
  });
});
