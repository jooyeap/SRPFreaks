import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/AuthProvider";
import { RecordDialog } from "@/components/record/RecordDialog";
import { RecordDeleteProvider } from "@/components/RecordDeleteProvider";
import { ToastProvider } from "@/components/Toast";
import type { RecordChart } from "@/components/record/RecordForm";
import { clearAccessToken } from "@/lib/auth-token";
import { resetHistoryLayersForTest } from "@/lib/history-layers";
import type { RecordResponse } from "@/lib/records";

const chart: RecordChart = { songDifficultyId: 42, title: "테스트곡", part: "GUITAR", difficulty: "MASTER", level: 9.5 };
const AUTH = {
  accessToken: "t",
  tokenType: "Bearer",
  expiresIn: 900,
  user: { id: 1, email: "a@example.com", nickname: null, role: "USER", createdAt: "2026-10-01T00:00:00Z" },
};
const saved: RecordResponse = {
  id: 7,
  songDifficultyId: 42,
  songId: 1,
  title: "테스트곡",
  part: "GUITAR",
  difficulty: "MASTER",
  level: 9.5,
  noteOption: "SUPER_RANDOM_PLUS",
  achievementRate: 91.25,
  fullCombo: false,
  stage: "S+",
  playedAt: "2026-10-04T15:00:00Z", // 서울 2026-10-05
  platform: null,
  memo: "예전 메모",
  createdAt: "2026-10-05T01:00:00Z",
  updatedAt: "2026-10-05T01:00:00Z",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("기록 수정 / 삭제", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const onClose = vi.fn();
  let client: QueryClient;

  beforeEach(async () => {
    // 앞 테스트의 창이 사라지며 부른 history.back()이 늦게 도착해 이 테스트의 창을 닫지 않게 기다린다
    await new Promise((resolve) => setTimeout(resolve, 20));
    resetHistoryLayersForTest();
    clearAccessToken();
    fetchMock.mockReset();
    onClose.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    // 경로별 기본 응답: 시작 복구(refresh), 내 기록 목록
    fetchMock.mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) return Promise.resolve(json(AUTH));
      if (url.includes("/records?")) {
        return Promise.resolve(json({ content: [saved], page: 0, size: 20, totalElements: 1, totalPages: 1 }));
      }
      if (init?.method === "PUT") return Promise.resolve(json({ ...saved, achievementRate: 95 }));
      if (init?.method === "DELETE") return Promise.resolve(new Response(null, { status: 204 }));
      return Promise.resolve(json({}, 404));
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  function renderDialog() {
    return render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <ToastProvider>
            <RecordDeleteProvider>
              <RecordDialog chart={chart} onClose={onClose} />
            </RecordDeleteProvider>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>,
    );
  }
  const myRow = () => screen.findByRole("button", { name: /^내 기록/ });
  // 기록이 있어도 먼저 빈 등록 폼이 열리고, `내 기록` 줄을 펼쳐 그 기록의 `수정`을 누르면 수정 화면이 된다
  async function openEdit(rate = "91.25") {
    fireEvent.click(await myRow());
    fireEvent.click(screen.getByRole("button", { name: `${rate} 기록 수정` }));
    await screen.findByRole("heading", { name: "기록 수정" });
    await screen.findByLabelText("달성률");
  }
  const callsOf = (method: string) => fetchMock.mock.calls.filter((c) => c[1]?.method === method);

  it("기록이 있어도 선택 화면 없이 빈 등록 폼으로 바로 열리고, 접힌 `내 기록` 줄이 있다", async () => {
    renderDialog();
    // 기록을 불러온 뒤의 안내가 나올 때까지 기다린다(불러오기 전에는 "첫 기록" 안내가 먼저 보일 수 있다)
    expect(await screen.findByText("새 기록을 등록합니다. 기존 기록은 그대로 남습니다.")).toBeInTheDocument();
    expect(await screen.findByLabelText("달성률")).toHaveValue(""); // 빈 등록 폼
    expect(screen.getByRole("heading", { name: "기록 등록" })).toBeInTheDocument();
    expect(await myRow()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("region", { name: "이 채보의 내 기록" })).toBeNull();
  });

  it("기록이 없는 채보도 바로 등록 폼이 열리고 `내 기록` 줄은 없다", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) return Promise.resolve(json(AUTH));
      return Promise.resolve(json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }));
    });
    renderDialog();
    await waitFor(() => expect(screen.getByLabelText("달성률")).toBeInTheDocument());
    expect(await screen.findByText("이 채보의 첫 기록을 등록합니다.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^내 기록/ })).toBeNull();
  });

  it("내 기록을 불러오지 못하면 첫 기록이라고 단정하지 않는다", async () => {
    fetchMock.mockImplementation((input) => Promise.resolve(String(input).endsWith("/auth/refresh") ? json(AUTH) : json({ code: "ERROR", message: "x" }, 500)));
    renderDialog();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    await screen.findByLabelText("달성률");
    expect(screen.queryByText("이 채보의 첫 기록을 등록합니다.")).toBeNull();
  });

  it("`내 기록` 줄은 최고 기록과 입력한 값의 차이를 ▲/▼와 부호로 보여 준다", async () => {
    renderDialog();
    const row = await myRow();
    expect(row).toHaveTextContent("91.25%");
    expect(row).not.toHaveTextContent(/[▲▼]/);
    fireEvent.change(screen.getByLabelText("달성률"), { target: { value: "9365" } });
    expect(row).toHaveTextContent("▲ +2.40");
    fireEvent.change(screen.getByLabelText("달성률"), { target: { value: "9000" } });
    expect(row).toHaveTextContent("▼ -1.25");
  });

  it("`내 기록`에서 `수정`을 고르면 그 기록의 수정 화면이 되고 폼이 기록 값으로 채워진다", async () => {
    renderDialog();
    await openEdit();
    expect(screen.getByLabelText("달성률")).toHaveValue("9125");
    expect(screen.getByLabelText("플레이 날짜")).toHaveValue("2026-10-05");
    expect(screen.getByLabelText("메모 (선택)")).toHaveValue("예전 메모");
    expect(screen.getAllByLabelText("달성 단계 S+")).toHaveLength(2); // `내 기록` 줄 + 입력칸
    expect(screen.getByRole("button", { name: "이 기록 삭제" })).toBeInTheDocument();
  });

  it("접힌 줄에는 가장 높은 기록이 보이고, 펼치면 다른 기록도 고칠 수 있다", async () => {
    const low: RecordResponse = { ...saved, id: 8, achievementRate: 80 };
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) return Promise.resolve(json(AUTH));
      if (url.includes("/records?")) {
        return Promise.resolve(json({ content: [low, saved], page: 0, size: 20, totalElements: 2, totalPages: 1 }));
      }
      return Promise.resolve(json({}, 404));
    });
    renderDialog();
    await openEdit();
    expect(screen.getByLabelText("달성률")).toHaveValue("9125");
    const row = await myRow();
    expect(row).toHaveTextContent("91.25%"); // 목록 앞(더 최근)이 80이어도 최고 기록이다
    expect(row).toHaveTextContent("외 1개");
    fireEvent.click(row);
    expect(screen.getByText("수정 중")).toBeInTheDocument(); // 지금 고치는 기록에는 버튼이 없다
    expect(screen.queryByRole("button", { name: "91.25 기록 수정" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "80.00 기록 수정" }));
    await waitFor(() => expect(screen.getByLabelText("달성률")).toHaveValue("8000"));
  });

  it("낮은 값으로도 수정할 수 있다 (PUT)", async () => {
    renderDialog();
    await openEdit();
    fireEvent.change(screen.getByLabelText("달성률"), { target: { value: "5050" } });
    fireEvent.click(screen.getByRole("button", { name: "수정 저장" }));
    await screen.findByRole("group", { name: "저장 결과" }); // 저장하면 닫지 않고 결과 카드를 보여 준다
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(onClose).toHaveBeenCalled();
    expect(JSON.parse(String(callsOf("PUT")[0][1]?.body))).toMatchObject({ achievementRate: 50.5 });
  });

  it("`새 기록 추가`를 누르면 빈 등록 폼으로 바뀌고, `내 기록`에서 다시 고를 수 있다", async () => {
    renderDialog();
    await openEdit();
    fireEvent.click(screen.getByRole("button", { name: "새 기록 추가" }));
    expect(await screen.findByRole("heading", { name: "기록 등록" })).toBeInTheDocument();
    expect(screen.getByLabelText("달성률")).toHaveValue("");
    await openEdit();
    expect(await screen.findByRole("heading", { name: "기록 수정" })).toBeInTheDocument();
    expect(screen.getByLabelText("달성률")).toHaveValue("9125");
  });

  describe("입력 중인 값 지키기", () => {
    const outer = () => screen.getByRole("dialog", { name: /기록 (등록|수정)/, hidden: true });
    const discard = () => screen.queryByRole("dialog", { name: "입력한 내용을 버릴까요?" });
    // 실제 브라우저가 Esc를 눌렀을 때 창에 보내는 이벤트(jsdom은 Esc로 dialog를 닫지 않는다)
    const pressEsc = () => fireEvent(outer(), new Event("cancel", { cancelable: true }));
    const waysToClose: [string, () => void][] = [
      ["Esc", () => void pressEsc()],
      ["X 버튼", () => void fireEvent.click(screen.getByRole("button", { name: "기록 창 닫기" }))],
      ["바깥 누르기", () => void fireEvent.click(outer())], // ::backdrop 클릭은 dialog 자신이 target이다
    ];
    const type = (value: string) => fireEvent.change(screen.getByLabelText("달성률"), { target: { value } });

    it("열면 달성률 칸에 커서가 있다", async () => {
      renderDialog();
      await openEdit();
      expect(screen.getByLabelText("달성률")).toHaveFocus();
    });

    it.each(waysToClose)("%s: 바뀐 값이 없으면 묻지 않고 바로 닫는다", async (_name, closeBy) => {
      renderDialog();
      await openEdit();
      closeBy();
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(discard()).toBeNull();
    });

    it.each(waysToClose)("%s: 고친 값이 있으면 먼저 묻고, 취소하면 값과 초점이 그대로다", async (_name, closeBy) => {
      renderDialog();
      await openEdit();
      type("95");
      closeBy();
      const confirm = discard();
      expect(confirm).not.toBeNull();
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.click(within(confirm!).getByRole("button", { name: "취소" }));
      await waitFor(() => expect(discard()).toBeNull());
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByLabelText("달성률")).toHaveValue("95");
      expect(screen.getByLabelText("달성률")).toHaveFocus();
    });

    it("`입력 버리기`를 누르면 닫는다", async () => {
      renderDialog();
      await openEdit();
      type("95");
      pressEsc();
      fireEvent.click(within(discard()!).getByRole("button", { name: "입력 버리기" }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("고쳤다가 처음 값으로 되돌리면 묻지 않는다", async () => {
      renderDialog();
      await openEdit();
      type("95");
      type("9125");
      pressEsc();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("새 기록 등록에서 메모만 적어도 묻는다", async () => {
      renderDialog();
      await myRow(); // 기록을 다 불러온 뒤의 폼
      fireEvent.click(screen.getByRole("button", { name: /^메모/ }));
      expect(screen.getByLabelText("메모 (선택)")).toHaveFocus();
      fireEvent.change(screen.getByLabelText("메모 (선택)"), { target: { value: "메모" } });
      pressEsc();
      expect(discard()).not.toBeNull();
      expect(onClose).not.toHaveBeenCalled();
    });

    // 창을 닫을 때와 같은 확인을, 창 안에서 다른 입력으로 옮길 때도 거친다
    it("수정 → 새 기록: 고친 값이 있으면 묻고, 취소하면 그대로, 버리면 빈 폼이 되어 달성률 칸에 초점이 간다", async () => {
      renderDialog();
      await openEdit();
      type("95");
      fireEvent.click(screen.getByRole("button", { name: "새 기록 추가" }));
      fireEvent.click(within(discard()!).getByRole("button", { name: "취소" }));
      expect(screen.getByLabelText("달성률")).toHaveValue("95");

      fireEvent.click(screen.getByRole("button", { name: "새 기록 추가" }));
      fireEvent.click(within(discard()!).getByRole("button", { name: "입력 버리기" }));
      expect(await screen.findByRole("heading", { name: "기록 등록" })).toBeInTheDocument();
      expect(screen.getByLabelText("달성률")).toHaveValue("");
      await waitFor(() => expect(screen.getByLabelText("달성률")).toHaveFocus());
      expect(onClose).not.toHaveBeenCalled();
      pressEsc(); // 버린 뒤에는 더 물을 값이 없다
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("새 기록 → 수정: 입력한 값이 있으면 묻는다", async () => {
      renderDialog();
      fireEvent.click(await myRow());
      type("95");
      fireEvent.click(screen.getByRole("button", { name: "91.25 기록 수정" }));
      expect(discard()).not.toBeNull();
      expect(screen.getByLabelText("달성률")).toHaveValue("95");
      fireEvent.click(within(discard()!).getByRole("button", { name: "입력 버리기" }));
      await waitFor(() => expect(screen.getByLabelText("달성률")).toHaveValue("9125"));
    });

    it("뒤로 가기: 고친 값이 있으면 닫지 않고 묻고, 취소한 뒤 다시 뒤로 가도 또 묻는다", async () => {
      renderDialog();
      await openEdit();
      type("95");
      window.history.back();
      await waitFor(() => expect(discard()).not.toBeNull());
      fireEvent.click(within(discard()!).getByRole("button", { name: "취소" }));
      await waitFor(() => expect(discard()).toBeNull());
      // 확인 창이 쌓은 칸이 걷힐 때까지 기다린다(뒤로 가기가 겹치지 않게)
      await new Promise((resolve) => setTimeout(resolve, 50));

      window.history.back();
      await waitFor(() => expect(discard()).not.toBeNull());
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByLabelText("달성률")).toHaveValue("95");
    });

    it("브라우저가 창을 직접 닫아 버려도 고친 값이 있으면 다시 연다", async () => {
      const showModal = vi.fn(function (this: HTMLDialogElement) {
        this.setAttribute("open", "");
      });
      HTMLDialogElement.prototype.showModal = showModal;
      try {
        renderDialog();
        await openEdit();
        type("95");
        const dialog = outer();
        showModal.mockClear();
        dialog.removeAttribute("open");
        fireEvent(dialog, new Event("close"));
        expect(showModal).toHaveBeenCalledTimes(1);
        expect(onClose).not.toHaveBeenCalled();
        expect(screen.getByLabelText("달성률")).toHaveValue("95");
      } finally {
        Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
      }
    });

    it("저장하고 나면 묻지 않는다", async () => {
      renderDialog();
      await openEdit();
      type("9500");
      fireEvent.click(screen.getByRole("button", { name: "수정 저장" }));
      await screen.findByText("저장했습니다");
      fireEvent(screen.getAllByRole("dialog", { hidden: true })[0], new Event("cancel", { cancelable: true }));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(discard()).toBeNull();
    });
  });

  it("수정 중인 기록의 달성률과 플레이 날짜를 보여 주고, 펼친 목록에 등록 날짜가 있다", async () => {
    renderDialog();
    await openEdit();
    expect(screen.getByText("91.25% · 2026-10-05")).toBeInTheDocument();
    fireEvent.click(await myRow());
    expect(screen.getByText("등록 2026-10-05")).toBeInTheDocument();
    expect(screen.queryByText(/수정됨/)).toBeNull();
  });

  it("고친 기록은 목록 줄에 `수정됨`과 수정 날짜가 보인다", async () => {
    const edited: RecordResponse = { ...saved, updatedAt: "2026-10-07T03:00:00Z" };
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) return Promise.resolve(json(AUTH));
      if (url.includes("/records?")) {
        return Promise.resolve(json({ content: [edited], page: 0, size: 20, totalElements: 1, totalPages: 1 }));
      }
      return Promise.resolve(json({}, 404));
    });
    renderDialog();
    fireEvent.click(await myRow());
    expect(screen.getByText(/수정됨/).parentElement).toHaveTextContent("수정됨 · 등록 2026-10-05 · 수정 2026-10-07");
    expect(screen.getByText("플레이 2026-10-05")).toBeInTheDocument();
  });

  it("`새 기록 추가` 상태에서는 기존 기록이 그대로 남는다고 안내한다", async () => {
    renderDialog();
    await openEdit();
    fireEvent.click(screen.getByRole("button", { name: "새 기록 추가" }));
    expect(await screen.findByText("새 기록을 등록합니다. 기존 기록은 그대로 남습니다.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "새 기록 등록" })).toBeInTheDocument();
  });

  it("수정으로 달성률이 바뀌면 안내에 이전 값과 새 값이 같이 나온다", async () => {
    renderDialog();
    await openEdit();
    fireEvent.change(screen.getByLabelText("달성률"), { target: { value: "95" } });
    fireEvent.click(screen.getByRole("button", { name: "수정 저장" }));
    await screen.findByRole("group", { name: "저장 결과" }); // 저장하면 닫지 않고 결과 카드를 보여 준다
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("기록을 수정했습니다. (91.25 → 95.00)");
  });

  it("서버가 레이팅 변화를 주면 안내에 같이 나오고, 목록에 새로 들어가면 NEW 문구가 붙는다", async () => {
    fetchMock.mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) return Promise.resolve(json(AUTH));
      if (url.includes("/records?")) {
        return Promise.resolve(json({ content: [saved], page: 0, size: 20, totalElements: 1, totalPages: 1 }));
      }
      if (init?.method === "PUT") {
        const ratingChange = { totalBefore: 100, totalAfter: 103.4, change: 3.4, entered: true, inList: true };
        return Promise.resolve(json({ ...saved, achievementRate: 95, ratingChange }));
      }
      return Promise.resolve(json({}, 404));
    });
    renderDialog();
    await openEdit();
    fireEvent.change(screen.getByLabelText("달성률"), { target: { value: "95" } });
    fireEvent.click(screen.getByRole("button", { name: "수정 저장" }));
    await screen.findByRole("group", { name: "저장 결과" }); // 저장하면 닫지 않고 결과 카드를 보여 준다
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(
      "기록을 수정했습니다. (91.25 → 95.00) 레이팅 +3.40 (100.00 → 103.40) · NEW 레이팅 목록에 새로 들어갔습니다.",
    );
  });

  it("저장하면 PUT /records/{id}로 보내고 창을 닫는다", async () => {
    renderDialog();
    await openEdit();
    fireEvent.change(screen.getByLabelText("달성률"), { target: { value: "9500" } });
    fireEvent.click(screen.getByRole("button", { name: "수정 저장" }));

    await screen.findByRole("group", { name: "저장 결과" }); // 저장하면 닫지 않고 결과 카드를 보여 준다
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("기록을 수정했습니다.");
    const [url, init] = callsOf("PUT")[0];
    expect(url).toBe("/api/v1/records/7");
    expect(JSON.parse(String(init?.body))).toMatchObject({ achievementRate: 95, noteOption: "SUPER_RANDOM_PLUS" });
  });

  it("`이 기록 삭제`를 누르면 먼저 확인 창이 뜨고, 아직 닫히거나 삭제 대기가 생기지 않는다", async () => {
    renderDialog();
    await openEdit();
    fireEvent.click(screen.getByRole("button", { name: "이 기록 삭제" }));
    const confirm = screen.getByRole("dialog", { name: "기록 삭제" });
    expect(within(confirm).getByText("이 기록을 삭제할까요?")).toBeInTheDocument();
    expect(within(confirm).getByRole("button", { name: "취소" })).toBeInTheDocument();
    expect(within(confirm).getByRole("button", { name: "삭제" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText("기록을 삭제했습니다")).toBeNull(); // 되돌리기 토스트 없음
    expect(callsOf("DELETE")).toHaveLength(0);
  });

  it("확인 창에서 취소하면 아무 일도 없다(기록 창·입력값 그대로)", async () => {
    renderDialog();
    await openEdit();
    fireEvent.click(screen.getByRole("button", { name: "이 기록 삭제" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "기록 삭제" })).getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog", { name: "기록 삭제" })).toBeNull();
    expect(screen.getByLabelText("달성률")).toHaveValue("9125");
    expect(screen.getByRole("button", { name: "이 기록 삭제" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText("기록을 삭제했습니다")).toBeNull();
    expect(callsOf("DELETE")).toHaveLength(0);
  });

  it("확인 창에서 삭제하면 창을 닫고 5초 되돌리기 토스트가 뜨며, 5초 뒤에 DELETE를 보낸다", async () => {
    renderDialog();
    await openEdit();
    fireEvent.click(screen.getByRole("button", { name: "이 기록 삭제" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "기록 삭제" })).getByRole("button", { name: "삭제" }));
    expect(screen.queryByRole("dialog", { name: "기록 삭제" })).toBeNull();
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("기록을 삭제했습니다");
    expect(screen.getByRole("button", { name: "되돌리기" })).toBeInTheDocument();
    expect(callsOf("DELETE")).toHaveLength(0); // 5초 전에는 서버 요청이 없다
    await waitFor(() => expect(callsOf("DELETE")).toHaveLength(1), { timeout: 7000 });
    expect(callsOf("DELETE")[0][0]).toBe("/api/v1/records/7");
  }, 10000);

  it("확인한 뒤에도 `되돌리기`를 누르면 서버에 아무것도 보내지 않는다", async () => {
    renderDialog();
    await openEdit();
    fireEvent.click(screen.getByRole("button", { name: "이 기록 삭제" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "기록 삭제" })).getByRole("button", { name: "삭제" }));
    fireEvent.click(screen.getByRole("button", { name: "되돌리기" }));
    expect(callsOf("DELETE")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "되돌리기" })).toBeNull();
  });
});
