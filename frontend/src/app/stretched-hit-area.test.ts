import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `::after`를 줄 전체로 넓힌 버튼이 줄 어디를 눌러도 동작하는지 지키는 검사(2027-01-01).
 * jsdom은 좌표로 누르지 못해서, 실제 브라우저에서 클릭이 사라졌던 두 원인을 소스에서 확인한다.
 */
const SRC = join(__dirname, "..");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"));

describe("줄 전체로 넓힌 버튼", () => {
  it("버튼 자신이 기준(relative)이 아니면 누를 때 줄어드는 효과를 끈다", () => {
    const stretched: string[] = [];
    for (const file of files) {
      const source = readFileSync(join(SRC, file), "utf8");
      for (const start of source.matchAll(/<button\b/g)) {
        // 여는 태그에 쓴 첫 className만 본다
        const className = /className=(?:"([^"]*)"|\{`([^`]*)`\})/.exec(source.slice(start.index, source.indexOf("</button>", start.index)));
        const classes = (className?.[1] ?? className?.[2] ?? "").split(/\s+/);
        if (!classes.includes("after:inset-0") || classes.includes("relative")) continue;
        stretched.push(file);
        // scale이 걸리면 버튼이 ::after의 기준이 되어 영역이 버튼 크기로 줄고, 버튼 밖에서 누른 클릭이 사라진다
        expect(classes, file).toContain("active:scale-none");
      }
    }
    expect(stretched.length).toBeGreaterThanOrEqual(2);
  });

  it("점수 글자(tier-score)는 클릭을 가로채지 않는다", () => {
    const css = readFileSync(join(__dirname, "globals.css"), "utf8");
    const rule = css.slice(css.indexOf("\n.tier-score {"), css.indexOf("}", css.indexOf("\n.tier-score {")));
    expect(rule).toContain("pointer-events: none;");
  });
});
