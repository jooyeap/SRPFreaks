import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SiteFooter } from "@/components/SiteFooter";

describe("푸터 문구 (시안 6안, 2줄로 합침)", () => {
  it("1줄은 비공식 고지 + KONAMI 무관, 2줄은 권리 문구 + build 표기다", () => {
    const { container } = render(<SiteFooter />);
    const lines = container.querySelectorAll("footer div.space-y-0\\.5 > p");
    expect(lines).toHaveLength(2);
    expect(lines[0].textContent).toBe("비공식 팬 프로젝트 · KONAMI와 무관한 팬 사이트입니다.");
    expect(lines[0]).toHaveClass("font-semibold", "text-fg-sub");
    expect(lines[1].textContent).toMatch(/^곡·음원·게임 화면·명칭 등 모든 저작권과 상표 등 권리는 KONAMI에 있습니다\. build /);
  });

  it("바깥 여백을 줄였다(위 12px, 아래 24px, 블록 간격 10px)", () => {
    const { container } = render(<SiteFooter />);
    const inner = container.querySelector("footer > div");
    expect(inner).toHaveClass("pt-3", "pb-6", "gap-2.5");
  });
});
