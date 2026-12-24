import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConfirmDialog } from "@/components/ConfirmDialog";

// 브라우저의 showModal은 창을 열면서 첫 버튼으로 초점을 옮긴다. jsdom에는 없어서 그 동작까지 흉내 낸다.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
    this.querySelector("button")?.focus();
  };
});
afterEach(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
});

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <input aria-label="칸" onKeyDown={() => setOpen(true)} />
      <button type="button">다른 버튼</button>
      <ConfirmDialog open={open} title="버릴까요?" message="m" confirmLabel="버리기" onConfirm={() => setOpen(false)} onCancel={() => setOpen(false)} />
    </>
  );
}

describe("ConfirmDialog 초점", () => {
  it("열면 취소 버튼으로, 닫으면 열기 전에 있던 칸으로 초점이 간다", () => {
    render(<Harness />);
    const field = screen.getByLabelText("칸");
    field.focus();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(screen.getByRole("button", { name: "취소" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(field).toHaveFocus();
  });
});
