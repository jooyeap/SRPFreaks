import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FolderHeader } from "@/components/table/FolderHeader";

describe("FolderHeader 숫자 색 (서열표 타일과 같은 규칙, 2026-12-25)", () => {
  it("전곡 S 이상이면 가장 낮은 단계 색이고 `완료`를 읽어 준다", () => {
    render(<FolderHeader tier={5.7} done fullStage="S+" isAverage={false} backHref="/table" />);
    expect(screen.getByText("5.7")).toHaveAttribute("data-stage", "S+");
    expect(screen.getByText("5.7")).toHaveClass("stage-text");
    expect(screen.getByText("완료")).toHaveClass("sr-only");
  });

  it("전곡 기록이지만 S 미만이 섞이면 색이 없고 `완료`는 남는다", () => {
    render(<FolderHeader tier={6} done fullStage={null} isAverage={false} backHref="/table" />);
    expect(screen.getByText("6.0")).not.toHaveAttribute("data-stage");
    expect(screen.getByText("6.0")).toHaveClass("text-fg");
    expect(screen.getByText("완료")).toHaveClass("sr-only");
  });
});
