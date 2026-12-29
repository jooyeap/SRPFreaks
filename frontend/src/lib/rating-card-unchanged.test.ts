import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { jaT } from "@/i18n/ja-translator";
import { koT } from "@/i18n/ko-translator";
import type { SkillEntryResponse, SkillResponse } from "@/lib/api-types";
import { buildCardModel } from "@/lib/rating-card";
import { drawRatingCard } from "@/lib/rating-card-draw";

/**
 * 지금 시즌의 40곡 카드가 그대로인지 확인한다. 50곡 카드(D133)와 함수를 나눠 쓰므로, 캔버스에 보낸 명령 전체(순서·좌표·색·글꼴)를 지문으로 비교한다.
 * 지문은 50곡 카드를 만들기 전 코드로 뽑았다. 40곡 카드를 일부러 바꿀 때만 새 값으로 고친다.
 */
const STAGES = ["EXC", "FC", "SS", "S+", "S", "A", "B", "C"] as const;
const entry = (i: number, pattern: string): SkillEntryResponse => ({
  rank: i + 1, songDifficultyId: i, songId: i, title: i % 4 === 1 ? "아주 긴 곡 이름이 들어가는 샘플 곡 夜明けのテスト曲" : `Song ${i}`, part: i % 3 ? "GUITAR" : "BASS",
  difficulty: (["MASTER", "EXTREME", "ADVANCED", "BASIC"] as const)[i % 4], level: 9.5 - i * 0.05, tier: 6.5 - i * 0.05, pattern,
  achievementRate: i % 8 === 0 ? 100 : 99 - i, fullCombo: i % 8 < 2, stage: STAGES[i % 8], ratingConstant: 15, value: 12, score: 300 - i * 9.37,
});
const skill: SkillResponse = {
  noteOption: "SUPER_RANDOM_PLUS", totalScore: 10628.26, singleScore: 4000.1, otherScore: 6628.16,
  tier: { key: "MUTANT", displayName: "Mutant", minScore: 10500, nextDisplayName: "Alien", nextMinScore: 11000 }, singleLimit: 15, otherLimit: 25,
  single: Array.from({ length: 15 }, (_, i) => entry(i, "단일")),
  other: Array.from({ length: 25 }, (_, i) => entry(i, ["복합", "이중", "삼중", "복합(단일)"][i % 4])),
};

function fingerprint(layout: "landscape" | "portrait", t: typeof koT, jacket: boolean): string {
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
  const model = buildCardModel(layout, skill, t, {
    nickname: "sample", now: new Date("2026-12-29T00:00:00Z"), ...(jacket ? { jacketUrlOf: (id: number) => (id % 5 ? `/jackets/${id}.webp` : null) } : {}),
  });
  const images = new Map(Array.from({ length: 20 }, (_, i) => [`/jackets/${i}.webp`, {} as HTMLImageElement]));
  drawRatingCard(ctx, model, { sans: "sans", num: "num" }, images);
  return `${model.width}x${model.height}:${createHash("sha256").update(log.join("\n")).digest("hex").slice(0, 16)}`;
}

describe("지금 시즌의 40곡 카드는 바뀌지 않는다", () => {
  it.each([
    ["가로 ko 재킷", "landscape", koT, true, "1920x1124:c4b6491199f3e444"],
    ["가로 ja 재킷 끔", "landscape", jaT, false, "1920x1124:4e21372f7cc84ffe"],
    ["세로 ko 재킷 끔", "portrait", koT, false, "1080x2398:fda7fad70323bda3"],
    ["세로 ja 재킷", "portrait", jaT, true, "1080x2398:f17b904c7d2deef4"],
  ] as const)("%s", (_name, layout, t, jacket, expected) => {
    expect(fingerprint(layout, t, jacket)).toBe(expected);
  });
});
