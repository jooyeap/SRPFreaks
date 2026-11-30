import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/AuthProvider";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

// SiteHeader 안의 DesktopNav가 현재 경로를, LocaleSwitcher가 라우터를 쓴다
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ refresh: () => undefined }) }));

describe("고지 문구", () => {
  it("상단에는 고지를 두지 않고, 고지는 하단에서 보여 준다", () => {
    render(
      <AuthProvider>
        <SiteHeader />
      </AuthProvider>,
    );
    expect(screen.queryByText("비공식 팬 프로젝트")).not.toBeInTheDocument();
  });

  it("하단에 '비공식 팬 프로젝트' 고지를 보여 준다", () => {
    render(<SiteFooter />);
    // 2026-11-30: 비공식 고지와 KONAMI 무관 문구가 한 줄(`비공식 팬 프로젝트 · KONAMI와 무관한 …`)로 합쳐졌다
    expect(screen.getByText(/^비공식 팬 프로젝트 · /)).toBeInTheDocument();
  });

  it("하단에 KONAMI와 무관하다는 문구와 권리 문구를 보여 준다", () => {
    render(<SiteFooter />);
    expect(screen.getByText(/KONAMI와 무관/)).toBeInTheDocument();
    expect(screen.getByText(/모든 저작권과 상표 등 권리는 KONAMI에 있습니다/)).toBeInTheDocument();
  });

  it("하단에 서열표 정보 제공자(イズニャン)와 X 링크를 보여 준다", () => {
    render(<SiteFooter />);
    const link = screen.getByRole("link", { name: /イズニャン/ });
    expect(link).toHaveAttribute("href", "https://x.com/trist_is");
    expect(link).toHaveTextContent("@trist_is");
    // 외부 링크: 새 탭 + opener 차단
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("하단은 왼쪽(고지)과 오른쪽(출처·문의·처리방침) 두 묶음으로 나뉜다", () => {
    render(<SiteFooter />);
    const left = screen.getByText(/^비공식 팬 프로젝트 · /).parentElement as HTMLElement;
    // 오른쪽 묶음 안에 모바일용 안쪽 묶음(이메일·약관·처리방침)이 하나 더 있으므로 `sm:text-right`가 붙은 바깥 묶음을 찾는다
    const right = screen.getByRole("link", { name: "개인정보 처리방침" }).closest("div[class*='sm:text-right']") as HTMLElement;

    expect(left).not.toBe(right);
    expect(left).toHaveTextContent(/KONAMI와 무관/);
    expect(left).not.toContainElement(screen.getByRole("link", { name: "개인정보 처리방침" }));
    expect(right).toContainElement(screen.getByRole("link", { name: /イズニャン/ }));
  });
});
