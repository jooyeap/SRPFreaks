import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ImportEntryLink } from "@/components/import/ImportEntryLink";

describe("최근 플레이 가져오기 바로가기", () => {
  it("/import로 연결한다", () => {
    render(<ImportEntryLink />);
    expect(screen.getByRole("link", { name: /최근 플레이 가져오기/ })).toHaveAttribute("href", "/import");
  });

  it("기본(홈)에는 설명이 있다", () => {
    render(<ImportEntryLink />);
    expect(screen.getByText(/공식 페이지의 최근 플레이/)).toBeInTheDocument();
  });

  it("compact(마이페이지)는 설명 없이 제목만 있는 44px 이상 한 줄이다", () => {
    render(<ImportEntryLink compact />);
    const link = screen.getByRole("link", { name: "최근 플레이 가져오기" });
    expect(link).toHaveAttribute("href", "/import");
    expect(link).toHaveClass("min-h-11");
    expect(screen.queryByText(/공식 페이지의 최근 플레이/)).toBeNull();
  });
});
