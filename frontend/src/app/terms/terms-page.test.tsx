import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TermsPage from "@/app/terms/page";
import LoginPage from "@/app/login/page";
import { AuthProvider } from "@/components/AuthProvider";
import { SiteFooter } from "@/components/SiteFooter";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("이용약관", () => {
  it("서비스 성격, 기록과 레이팅, 탈퇴 항목이 들어 있다", () => {
    render(<TermsPage />);
    expect(screen.getByRole("heading", { level: 1, name: "이용약관" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /서비스의 성격/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /기록과 레이팅/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /탈퇴/ })).toBeInTheDocument();
    expect(screen.getByText(/참고용이며 공식 사이트의 값과 다를 수 있습니다/)).toBeInTheDocument();
  });

  it("3장 기록 조항: 다른 사람의 기록 금지(s3b4)와 진위 확인·설명 요청(s3b5)이 마지막 항목으로 있다", () => {
    render(<TermsPage />);
    const heading = screen.getByRole("heading", { name: /기록과 레이팅/ });
    const items = within(heading.closest("section") as HTMLElement).getAllByRole("listitem");
    expect(items.map((li) => li.textContent).slice(-2)).toEqual([
      "다른 사람의 기록이나 실제 플레이와 다른 기록을 입력해서는 안 됩니다.",
      "서비스는 기록의 진위를 직접 확인할 수 없습니다. 운영자는 기록이 본인의 것이 아니거나 실제 플레이와 다르다고 의심되면 해당 이용자에게 설명을 요청할 수 있으며, 설명이 없거나 확인이 어려운 기록은 삭제될 수 있습니다. 같은 일이 반복되면 이용이 제한될 수 있습니다.",
    ]);
    expect(screen.queryByText(/일부러 입력하는 등/)).not.toBeInTheDocument();
    expect(screen.queryByText(/인증/)).not.toBeInTheDocument();
  });

  it("시행일이 2026년 12월 6일로 보인다", () => {
    render(<TermsPage />);
    expect(screen.getByText(/2026년 12월 6일/)).toBeInTheDocument();
    expect(screen.queryByText(/2026년 10월 21일/)).not.toBeInTheDocument();
  });

  it("문의 메일이 설정돼 있으면 문의처에 보여 준다", () => {
    vi.stubEnv("NEXT_PUBLIC_CONTACT_EMAIL", "contact@example.com");
    render(<TermsPage />);
    expect(screen.getByRole("link", { name: "contact@example.com" })).toHaveAttribute("href", "mailto:contact@example.com");
  });

  it("푸터에서 약관으로 갈 수 있다", () => {
    render(<SiteFooter />);
    expect(screen.getByRole("link", { name: "이용약관" })).toHaveAttribute("href", "/terms");
  });

  it("로그인 화면에 약관·처리방침 링크가 함께 있다", () => {
    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>,
    );
    expect(screen.getByRole("link", { name: "이용약관" })).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "개인정보 처리방침" })).toHaveAttribute("href", "/privacy");
  });
});
