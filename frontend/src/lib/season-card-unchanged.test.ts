import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { seasonItem, seasonRating } from "@/components/season/season-test-data";
import { jaT } from "@/i18n/ja-translator";
import { koT } from "@/i18n/ko-translator";
import type { NextSeasonRatingResponse } from "@/lib/next-season";
import { buildSeasonCardModel } from "@/lib/season-card";
import { drawSeasonCard } from "@/lib/season-card-draw";

/**
 * 먼저 배포한 50곡 카드 두 장(재킷 가로, 목록 세로)이 그대로인지 확인한다. 디자인을 고르게 하면서 세 장이 더해졌고 같은 함수를 나눠 쓴다.
 * 캔버스에 보낸 명령 전체(순서·좌표·색·글꼴)를 지문으로 비교한다. 지문은 디자인 고르기를 만들기 전 코드로 뽑았다.
 * 2026-12-30에 정원이 20/5에서 15/10으로 바뀌어 가득 찬 네 줄만 새로 뽑았다(그리기·배치 코드는 그대로라 덜 찬 네 줄의 지문은 같다).
 * 2027-01-01에 단계 칩 폭을 모든 단계가 같게 맞추면서 여덟 줄을 새로 뽑았다.
 * 이 두 장을 일부러 바꿀 때만 새 값으로 고친다.
 */
const STAGES = ["EXC", "FC", "SS", "S+", "S", "A", "B", "C"] as const;
const PATTERNS = { SINGLE: ["단일"], COMPOSITE_SINGLE: ["복합(단일)"], OTHER: ["복합", "이중", "삼중"] };

function rating(counts: readonly [number, number, number]): NextSeasonRatingResponse {
  const base = seasonRating();
  return {
    ...base,
    groups: base.groups.map((group, g) => ({
      ...group,
      items: Array.from({ length: counts[g] }, (_, i) =>
        seasonItem({
          rank: i + 1, songId: i, songDifficultyId: i, title: i % 4 === 1 ? "아주 긴 곡 이름이 들어가는 샘플 곡 夜明けのテスト曲" : `Song ${i}`, part: i % 3 ? "GUITAR" : "BASS",
          difficulty: (["MASTER", "EXTREME", "ADVANCED", "BASIC"] as const)[i % 4], level: 9.5 - i * 0.05, tier: 6.5 - i * 0.05, pattern: PATTERNS[group.key][i % PATTERNS[group.key].length],
          achievementRate: i % 8 === 0 ? 100 : 99 - i, stage: STAGES[i % 8], score: 270 - i * 7.37,
        }),
      ),
    })),
  };
}

function fingerprint(layout: Parameters<typeof buildSeasonCardModel>[0], t: typeof koT, jacket: boolean, counts: readonly [number, number, number]): string {
  const log: string[] = [];
  const state: Record<string, unknown> = {};
  const show = (value: unknown) => (typeof value === "object" && value !== null ? "obj" : String(value));
  let gradients = 0;
  const ctx = new Proxy(state, {
    get(target, prop: string) {
      if (prop === "measureText") {
        return (s: string) => ({ width: Array.from(s).length * Number(/(\d+)px/.exec(String(target.font))?.[1] ?? 10) * 0.6 });
      }
      if (prop === "createLinearGradient") {
        return (...args: number[]) => {
          const id = `g${gradients++}`;
          log.push(`${id}:${args.join()}`);
          return { toString: () => id, addColorStop: (at: number, color: string) => log.push(`${id}+${at}${color}`) };
        };
      }
      if (prop in target) return target[prop];
      return (...args: unknown[]) => log.push(`${prop}(${args.map(show).join()})`);
    },
    set(target, prop: string, value) {
      target[prop] = value;
      log.push(`${prop}=${String(value)}`);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  const model = buildSeasonCardModel(layout, rating(counts), t, {
    nickname: "sample", now: new Date("2026-12-29T00:00:00Z"), ...(jacket ? { jacketUrlOf: (id: number) => (id % 5 ? `/jackets/${id}.webp` : null) } : {}),
  });
  const images = new Map(Array.from({ length: 20 }, (_, i) => [`/jackets/${i}.webp`, { naturalWidth: 200, naturalHeight: 200 } as HTMLImageElement]));
  drawSeasonCard(ctx, model, { sans: "sans", num: "num" }, images);
  return `${model.width}x${model.height}:${createHash("sha256").update(log.join("\n")).digest("hex").slice(0, 16)}`;
}

describe("먼저 배포한 50곡 카드 두 장은 바뀌지 않는다", () => {
  it.each([
    ["재킷 가로 ko", "jacket-landscape", koT, true, [15, 10, 25], "1920x1229:ae9acd611182027e"],
    ["재킷 가로 ja 재킷 끔", "jacket-landscape", jaT, false, [15, 10, 25], "1920x1229:50c0744fc9dd3683"],
    ["재킷 가로 덜 참", "jacket-landscape", koT, true, [7, 0, 12], "1920x829:1e6d716b1eb7679a"],
    ["재킷 가로 한쪽만", "jacket-landscape", koT, true, [0, 0, 12], "1920x654:e4d858575a56820d"],
    ["목록 세로 ko", "list-portrait", koT, true, [15, 10, 25], "1080x1836:f46aff7433a638df"],
    ["목록 세로 ja 재킷 끔", "list-portrait", jaT, false, [15, 10, 25], "1080x1836:5cfd543f5bafd8e9"],
    ["목록 세로 덜 참", "list-portrait", koT, true, [7, 0, 12], "1080x1019:cb39cfc69f829a80"],
    ["목록 세로 한쪽만", "list-portrait", koT, true, [3, 2, 0], "1080x656:db36b74f9c9e0226"],
  ] as const)("%s", (_name, layout, t, jacket, counts, expected) => {
    expect(fingerprint(layout, t, jacket, counts)).toBe(expected);
  });
});
