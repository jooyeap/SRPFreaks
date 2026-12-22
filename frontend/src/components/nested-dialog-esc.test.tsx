import { act, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import ko from "../../messages/ko.json";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ownEvent, useExitPresence } from "@/lib/use-exit-presence";

// 겹쳐 열린 <dialog>에서 Esc(cancel)·닫힘(close)이 안쪽 창에만 가는지 확인한다.
// 브라우저는 최상단 dialog에만 cancel/close를 보내지만(이벤트도 버블링하지 않음), React는 dialog의 onCancel/onClose를
// "target 한 곳"이 아니라 컴포넌트 트리의 조상까지 거슬러 올라가며 모은다. 그래서 안쪽 dialog의 이벤트가
// 바깥 dialog(컴포넌트 트리상 부모)의 핸들러까지 부른다. 아래 테스트가 그 동작을 재현한다.
// 한계: jsdom은 showModal·top layer·Esc 키 처리가 없어 실제 Esc 키는 못 누르고, 브라우저가 보낼 cancel/close 이벤트를 직접 발생시킨다.

function mockMotion() {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })),
  );
}
beforeEach(() => {
  vi.useFakeTimers();
  mockMotion();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** RecordDialog와 같은 모양: 바깥 dialog(onClose + exit.dialogProps) 안에 ConfirmDialog */
function Outer({ onOuterClose }: { onOuterClose: () => void }) {
  const [confirming, setConfirming] = useState(true);
  const exit = useExitPresence(true, { onRequestClose: onOuterClose });
  return (
    <NextIntlClientProvider locale="ko" messages={ko}>
      <dialog open data-testid="outer" onClose={ownEvent(onOuterClose)} {...exit.dialogProps}>
        <ConfirmDialog open={confirming} title="삭제할까요?" message="m" confirmLabel="삭제" onConfirm={() => {}} onCancel={() => setConfirming(false)} />
      </dialog>
    </NextIntlClientProvider>
  );
}

function dialogs() {
  const all = Array.from(document.querySelectorAll("dialog"));
  return { outer: all[0], inner: all[1] };
}

describe("겹쳐 열린 dialog의 Esc·close", () => {
  it("안쪽 확인 창의 cancel(Esc)은 바깥 창을 닫지 않는다", () => {
    const onOuterClose = vi.fn();
    render(<Outer onOuterClose={onOuterClose} />);
    const { inner } = dialogs();
    act(() => {
      inner.dispatchEvent(new Event("cancel", { cancelable: true }));
    });
    expect(onOuterClose).not.toHaveBeenCalled();
  });

  it("안쪽 확인 창의 close는 바깥 창을 닫지 않는다", () => {
    const onOuterClose = vi.fn();
    render(<Outer onOuterClose={onOuterClose} />);
    const { inner } = dialogs();
    act(() => {
      inner.dispatchEvent(new Event("close"));
    });
    expect(onOuterClose).not.toHaveBeenCalled();
  });

  it("바깥 창 자신의 cancel·close는 그대로 바깥 창을 닫는다", () => {
    const onOuterClose = vi.fn();
    render(<Outer onOuterClose={onOuterClose} />);
    const { outer } = dialogs();
    act(() => {
      outer.dispatchEvent(new Event("cancel", { cancelable: true }));
    });
    expect(onOuterClose).toHaveBeenCalledTimes(1);
    act(() => {
      outer.dispatchEvent(new Event("close"));
    });
    expect(onOuterClose).toHaveBeenCalledTimes(2);
  });
});
