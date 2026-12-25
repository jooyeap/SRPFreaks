import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecordForm, type RecordChart } from "@/components/record/RecordForm";

const chart: RecordChart = { songDifficultyId: 42, title: "테스트곡", part: "GUITAR", difficulty: "MASTER", level: 9.5 };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("RecordForm", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const onSaved = vi.fn();
  let client: QueryClient;

  beforeEach(() => {
    fetchMock.mockReset();
    onSaved.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  });
  afterEach(() => vi.unstubAllGlobals());

  function renderForm(target: RecordChart = chart) {
    return render(
      <QueryClientProvider client={client}>
        <RecordForm chart={target} onSaved={onSaved} />
      </QueryClientProvider>,
    );
  }
  const rateInput = () => screen.getByLabelText("달성률");

  it("달성률을 입력하면 달성 표시를 미리 보여 준다", () => {
    renderForm();
    expect(screen.queryByLabelText(/달성 단계/)).toBeNull();
    fireEvent.change(rateInput(), { target: { value: "9650" } });
    expect(screen.getByLabelText("달성 단계 SS")).toBeInTheDocument();
    fireEvent.change(rateInput(), { target: { value: "7999" } });
    expect(screen.getByLabelText("달성 단계 A")).toBeInTheDocument();
    fireEvent.change(rateInput(), { target: { value: "6299" } });
    expect(screen.getByLabelText("달성 단계 C")).toBeInTheDocument();
  });

  it("레이팅 상수 난이도가 있으면 달성률을 입력하는 동안 점수를 바로 계산해 티어 색으로 보여 준다", () => {
    renderForm({ ...chart, tier: 6.0 }); // R=15
    expect(screen.getByText("예상 점수")).toBeInTheDocument();
    expect(screen.queryByText("304.00")).toBeNull(); // 아직 입력 전: 점수 대신 –

    fireEvent.change(rateInput(), { target: { value: "9500" } });
    const top = screen.getByText("304.00"); // 15×0.8 + 3.2 = 15.2, ×20
    expect(top).toHaveAttribute("data-tier", "HSB"); // 304는 287.5 이상

    fireEvent.change(rateInput(), { target: { value: "8000" } });
    expect(screen.getByText("240.00")).toHaveAttribute("data-tier", "IRIDESCENT"); // 237.5 이상 250 미만

    fireEvent.change(rateInput(), { target: { value: "5000" } }); // 15×0.5×20 = 150 -> Red
    const low = screen.getByText("150.00");
    expect(low).toHaveAttribute("data-tier", "RED");
  });

  it("달성률이 범위 밖이면 점수를 계산하지 않고, 레이팅 상수 난이도가 없으면 점수 칸을 그리지 않는다", () => {
    const first = renderForm({ ...chart, tier: 6.0 });
    fireEvent.change(rateInput(), { target: { value: "10001" } });
    expect(document.querySelector(".tier-score")).toBeNull(); // 큰 숫자(100.01)는 무엇을 쳤는지 보여 줄 뿐이다
    first.unmount();

    renderForm({ ...chart, tier: null });
    fireEvent.change(rateInput(), { target: { value: "9500" } });
    expect(screen.queryByText(/예상 점수/)).toBeNull();
  });

  it("풀콤보를 체크하면 FC, 달성률 100.00이면 EXC로 보이고 풀콤보가 자동으로 켜진다", () => {
    renderForm();
    fireEvent.change(rateInput(), { target: { value: "9700" } });
    fireEvent.click(screen.getByLabelText("Full Combo"));
    expect(screen.getByLabelText("달성 단계 FC")).toBeInTheDocument();

    fireEvent.change(rateInput(), { target: { value: "10000" } });
    expect(screen.getByLabelText("달성 단계 EXC")).toBeInTheDocument();
    const fc = screen.getByLabelText("Full Combo");
    expect(fc).toBeChecked();
    expect(fc).toBeDisabled();
  });

  it("검사에 실패하면 서버에 보내지 않고 입력칸 아래에 문구를 보여 준다", async () => {
    renderForm();
    fireEvent.change(rateInput(), { target: { value: "10001" } });
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    expect(await screen.findByText("달성률은 0 이상 10000 이하여야 합니다.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("소수점·글자는 입력칸에 들어가지 못하고, 입력한 정수가 어떤 달성률로 저장되는지 안내한다", () => {
    renderForm();
    expect(screen.getByText(/소수점은 자동으로 찍힙니다/)).toBeInTheDocument();
    expect(rateInput()).toHaveAttribute("inputmode", "numeric");
    fireEvent.change(rateInput(), { target: { value: "99.7a1" } });
    expect(rateInput()).toHaveValue("9971");
    expect(screen.getByText("달성률 99.71(으)로 저장됩니다")).toBeInTheDocument();
    fireEvent.change(rateInput(), { target: { value: "1234567" } }); // 5자리까지만
    expect(rateInput()).toHaveValue("12345");
    fireEvent.change(rateInput(), { target: { value: "10000" } });
    expect(screen.getByText("달성률 MAX(으)로 저장됩니다")).toBeInTheDocument();
  });

  it("한 손 모드 토글이 없고 달성률 칸은 항상 직접 입력할 수 있다", () => {
    renderForm();
    expect(screen.queryByRole("button", { name: /한 손/ })).toBeNull();
    expect(screen.queryByRole("group", { name: /한 손/ })).toBeNull();
    expect(rateInput()).not.toHaveAttribute("readonly");
    expect(rateInput()).toHaveAttribute("inputmode", "numeric");
    expect(screen.getByLabelText("플레이 날짜")).toBeVisible();
  });

  it("세 자리를 치면 끝에 0이 붙은 달성률로 안내한다 (965 → 96.50, 100 → MAX, 0965 → 9.65)", () => {
    renderForm();
    fireEvent.change(rateInput(), { target: { value: "965" } });
    expect(rateInput()).toHaveValue("965"); // 칸의 글자는 그대로 두고 안내만 읽는 값을 보여 준다
    expect(screen.getByText("달성률 96.50(으)로 저장됩니다")).toBeInTheDocument();
    fireEvent.change(rateInput(), { target: { value: "100" } });
    expect(screen.getByText("달성률 MAX(으)로 저장됩니다")).toBeInTheDocument();
    fireEvent.change(rateInput(), { target: { value: "0965" } });
    expect(screen.getByText("달성률 9.65(으)로 저장됩니다")).toBeInTheDocument();
  });

  it("비어 있으면 필수 문구를 보여 준다", async () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    expect(await screen.findByText("달성률은 필수입니다.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("저장하면 SRN+ 기록으로 POST하고 서열표 캐시를 무효화한 뒤 onSaved를 부른다", async () => {
    fetchMock.mockResolvedValueOnce(json({ id: 1, stage: "SS" }, 201));
    const invalidate = vi.spyOn(client, "invalidateQueries");
    renderForm();
    fireEvent.change(rateInput(), { target: { value: "9650" } });
    fireEvent.click(screen.getByRole("button", { name: /^메모/ })); // 접힌 메모를 펼친다
    fireEvent.change(screen.getByLabelText("메모 (선택)"), { target: { value: " 메모 " } });
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/records");
    expect(init?.method).toBe("POST");
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({
      songDifficultyId: 42,
      noteOption: "SUPER_RANDOM_PLUS",
      achievementRate: 96.5,
      fullCombo: false,
      memo: "메모",
    });
    expect(body.playedAt).toMatch(/Z$/); // UTC 시각으로 보낸다
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["difficulty-tables"] });
  });

  it("서버의 필드 오류는 해당 입력칸 아래에 보여 주고 창은 닫지 않는다", async () => {
    fetchMock.mockResolvedValueOnce(
      json(
        {
          code: "VALIDATION_ERROR",
          message: "입력값을 확인해 주세요.",
          timestamp: "t",
          fieldErrors: { achievementRate: "서버: 달성률을 확인해 주세요." },
        },
        400,
      ),
    );
    renderForm();
    fireEvent.change(rateInput(), { target: { value: "9650" } });
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    expect(await screen.findByText("서버: 달성률을 확인해 주세요.")).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("필드가 없는 서버 오류는 서버 문구를 그대로 보여 준다", async () => {
    fetchMock.mockResolvedValueOnce(json({ code: "NOT_FOUND", message: "찾을 수 없습니다.", timestamp: "t" }, 404));
    renderForm();
    fireEvent.change(rateInput(), { target: { value: "90" } });
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    expect(await screen.findByText("찾을 수 없습니다.")).toBeInTheDocument();
  });

  it("저장이 실패하면 입력값은 그대로이고, 빨강 ! 와 [다시 시도]가 나오며 누르면 같은 값으로 다시 보낸다", async () => {
    fetchMock.mockResolvedValueOnce(json({ code: "INTERNAL", message: "일시적인 오류입니다.", timestamp: "t" }, 500));
    fetchMock.mockResolvedValueOnce(json({ id: 1, stage: "SS" }, 201));
    renderForm();
    fireEvent.change(rateInput(), { target: { value: "9650" } });
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("일시적인 오류입니다.");
    expect(alert).toHaveTextContent("!");
    expect(rateInput()).toHaveValue("9650"); // 입력값을 지우지 않는다
    expect(onSaved).not.toHaveBeenCalled();

    fireEvent.click(within(alert).getByRole("button", { name: "다시 시도" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)));
    expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
  });

  it("칸별 서버 오류(값을 고쳐야 하는 오류)에는 [다시 시도]를 주지 않는다", async () => {
    fetchMock.mockResolvedValueOnce(
      json({ code: "VALIDATION_ERROR", message: "입력값을 확인해 주세요.", timestamp: "t", fieldErrors: { achievementRate: "서버: 달성률을 확인해 주세요." } }, 400),
    );
    renderForm();
    fireEvent.change(rateInput(), { target: { value: "9650" } });
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    await screen.findByText("서버: 달성률을 확인해 주세요.");
    expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
  });

  it("레이팅 설정 개수와 속성으로 정한 그룹(단일 2 / 그 외)을 결과 값에 담는다", async () => {
    const entryOf = (id: number, score: number) => ({ rank: 1, songDifficultyId: id, songId: id, title: "x", score, pattern: "단일", tier: 6 });
    fetchMock.mockImplementation((_input, init) =>
      Promise.resolve(
        init?.method === "POST"
          ? json({ id: 1, stage: "SS", ratingChange: { totalBefore: 500, totalAfter: 604, change: 104, entered: true, inList: true } }, 201)
          : json({ single: [entryOf(1, 300), entryOf(2, 200)], other: [], singleLimit: 2, otherLimit: 3, totalScore: 500, singleScore: 500, otherScore: 0, tier: {}, noteOption: "SUPER_RANDOM_PLUS" }),
      ),
    );
    const view = render(
      <QueryClientProvider client={client}>
        <RecordForm chart={{ ...chart, tier: 6.0, pattern: "단일" }} userId={1} onSaved={onSaved} />
      </QueryClientProvider>,
    );
    fireEvent.change(rateInput(), { target: { value: "9500" } });
    await screen.findByText("예상 레이팅 +104.00 · NEW"); // 내 레이팅 목록이 캐시에 들어온 뒤
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(onSaved.mock.calls[0][1]).toMatchObject({ entry: { group: "single", limit: 2 } });
    view.unmount();

    onSaved.mockReset();
    render(
      <QueryClientProvider client={client}>
        <RecordForm chart={{ ...chart, tier: 6.0, pattern: "복합" }} userId={1} onSaved={onSaved} />
      </QueryClientProvider>,
    );
    fireEvent.change(rateInput(), { target: { value: "9500" } });
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(onSaved.mock.calls[0][1]).toMatchObject({ entry: { group: "other", limit: 3 } });
  });

  it("저장 전·후 레이팅으로 결과 시트 값(ratingSheet)을 만들고, 목록이 안 바뀌면 만들지 않는다(D119)", async () => {
    const entryOf = (id: number, score: number) => ({ rank: 1, songDifficultyId: id, songId: id, title: `곡${id}`, part: "GUITAR", score, pattern: "단일", tier: 6 });
    const tierOf = { key: "PURPLE", displayName: "Purple", minScore: 5000, nextDisplayName: "Purple Gradient", nextMinScore: 5500 };
    const skillOf = (total: number, single: ReturnType<typeof entryOf>[]) => ({
      single,
      other: [],
      singleLimit: 2,
      otherLimit: 3,
      totalScore: total,
      singleScore: total,
      otherScore: 0,
      tier: tierOf,
      noteOption: "SUPER_RANDOM_PLUS",
    });
    let saved = false;
    const change = { totalBefore: 500, totalAfter: 604, change: 104, entered: true, inList: true, group: "SINGLE" };
    fetchMock.mockImplementation((_input, init) => {
      if (init?.method === "POST") {
        saved = true;
        return Promise.resolve(json({ id: 1, stage: "SS", achievementRate: 95, ratingChange: change }, 201));
      }
      return Promise.resolve(json(saved ? skillOf(604, [entryOf(42, 304), entryOf(1, 300)]) : skillOf(500, [entryOf(1, 300), entryOf(2, 200)])));
    });
    render(
      <QueryClientProvider client={client}>
        <RecordForm chart={{ ...chart, tier: 6.0, pattern: "단일" }} userId={1} onSaved={onSaved} />
      </QueryClientProvider>,
    );
    fireEvent.change(rateInput(), { target: { value: "9500" } });
    await screen.findByText("예상 레이팅 +104.00 · NEW");
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    const sheet = onSaved.mock.calls[0][1].ratingSheet;
    expect(sheet).toMatchObject({ group: "single", delta: 104, tierUp: false, totalBefore: 500, totalAfter: 604 });
    expect(sheet.list.some((r: { kind: string; motion?: string }) => r.kind === "row" && r.motion === "new")).toBe(true);
  });

  it("저장 전 레이팅 캐시가 없으면 결과 시트 값은 없다(기존 결과 카드만)", async () => {
    fetchMock.mockResolvedValueOnce(json({ id: 1, stage: "SS", ratingChange: { totalBefore: 500, totalAfter: 604, change: 104, entered: true, inList: true, group: "SINGLE" } }, 201));
    renderForm();
    fireEvent.change(rateInput(), { target: { value: "9500" } });
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onSaved.mock.calls[0][1].ratingSheet).toBeNull();
  });

  it("속성을 모르면 그룹을 정하지 못해 entry는 null이다", async () => {
    fetchMock.mockResolvedValueOnce(json({ id: 1, stage: "SS" }, 201));
    renderForm();
    fireEvent.change(rateInput(), { target: { value: "9500" } });
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onSaved.mock.calls[0][1].entry).toBeNull();
  });

  it("userId가 있으면 입력 중에 예상 레이팅(+점수, 새로 들어가면 NEW)을 보여 준다", async () => {
    const entryOf = (id: number, score: number) => ({ rank: 1, songDifficultyId: id, songId: id, title: "x", score, pattern: "단일", tier: 6 });
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        json({
          single: [entryOf(1, 300), entryOf(2, 200)], other: [], singleLimit: 2, otherLimit: 2,
          totalScore: 500, singleScore: 500, otherScore: 0, tier: {}, noteOption: "SUPER_RANDOM_PLUS",
        }),
      ),
    );
    render(
      <QueryClientProvider client={client}>
        <RecordForm chart={{ ...chart, tier: 6.0, pattern: "단일" }} userId={1} onSaved={onSaved} />
      </QueryClientProvider>,
    );
    fireEvent.change(rateInput(), { target: { value: "9500" } }); // 304.00점 > 맨 아래 200
    expect(await screen.findByText("예상 레이팅 +104.00 · NEW")).toBeInTheDocument();
    fireEvent.change(rateInput(), { target: { value: "5000" } }); // 150점 < 200: 목록에 못 든다
    expect(await screen.findByText(/레이팅 변화 없음 · 아직 레이팅 목록에는 들지 못합니다/)).toBeInTheDocument();
  });

  describe("입력칸 표시", () => {
    const shown = () => screen.getByTestId("rate-shown").textContent;
    const type = (value: string) => fireEvent.change(rateInput(), { target: { value } });

    // 해석 규칙(rateFromInput)은 그대로이고, 크게 보이는 값이 저장되는 값과 같은지 본다
    it.each([
      ["0", "0.00", "C"],
      ["1", "0.01", "C"],
      ["96", "0.96", "C"],
      ["100", "100.00", "EXC"],
      ["965", "96.50", "SS"],
      ["9650", "96.50", "SS"],
      ["9999", "99.99", "SS"],
      ["10000", "100.00", "EXC"],
    ])("%s을 치면 %s와 단계 %s를 보여 주고 그 값을 보낸다", async (typed, big, stage) => {
      fetchMock.mockResolvedValueOnce(json({ id: 1, stage }, 201));
      renderForm();
      type(typed);
      expect(rateInput()).toHaveValue(typed); // 칸의 글자는 친 그대로다
      expect(shown()).toBe(big);
      expect(screen.getByText(typed, { selector: "b" })).toBeInTheDocument(); // `입력 9650`
      expect(screen.getByLabelText(`달성 단계 ${stage}`)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).achievementRate).toBe(Number(big));
    });

    it("빈칸은 `0 ~ 10000`과 치는 방법을 보여 준다", () => {
      renderForm();
      expect(shown()).toBe("0 ~ 10000");
      expect(screen.getByText("숫자만 입력")).toBeInTheDocument();
      expect(screen.queryByLabelText(/^달성 단계/)).toBeNull();
    });

    it("10001은 칸을 벗어나지 않아도 바로 범위 오류를 알리고 단계를 보이지 않는다", () => {
      renderForm();
      type("10001");
      expect(shown()).toBe("100.01");
      expect(screen.getByRole("alert")).toHaveTextContent("달성률은 0 이상 10000 이하여야 합니다.");
      expect(rateInput()).toHaveAttribute("aria-invalid", "true");
      expect(screen.queryByLabelText(/^달성 단계/)).toBeNull();
      type("1000"); // 한 자리 지우면 오류가 사라진다
      expect(screen.queryByRole("alert")).toBeNull();
      expect(shown()).toBe("10.00");
    });

    it.each(["96.5", "96.50%", " 96.50 "])("`%s`를 붙여 넣으면 96.50이다", (pasted) => {
      renderForm();
      type(pasted);
      expect(shown()).toBe("96.50");
    });

    it("지우는 동안에도 저장될 값을 그대로 보여 준다 (9650 → 965 → 96 → 9 → 빈칸)", () => {
      renderForm();
      const seen = ["9650", "965", "96", "9", ""].map((value) => {
        type(value);
        return shown();
      });
      expect(seen).toEqual(["96.50", "96.50", "0.96", "0.09", "0 ~ 10000"]);
    });

    it("글자를 지워도 커서가 맨 뒤로 튀지 않고, 큰 숫자의 같은 자리에 커서를 그린다", () => {
      renderForm();
      const input = rateInput() as HTMLInputElement;
      input.focus();
      // `9650`의 `9` 뒤에 점을 친 상태
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "9.650");
      input.setSelectionRange(2, 2);
      fireEvent.input(input);
      expect(input).toHaveValue("9650");
      expect(input.selectionStart).toBe(1);
      expect(screen.getByTestId("rate-caret").previousSibling?.textContent).toBe("9");
      fireEvent.blur(input);
      expect(screen.queryByTestId("rate-caret")).toBeNull();
    });

    it("다음 단계까지 남은 값을 보여 준다. 100.00이면 없다", () => {
      renderForm();
      type("9650");
      expect(screen.getByText(/EXC까지/)).toHaveTextContent("EXC까지 3.50%");
      type("9410");
      expect(screen.getByText(/SS까지/)).toHaveTextContent("SS까지 0.90%");
      type("10000");
      expect(screen.queryByText(/까지/)).toBeNull();
    });

    it("S+ 설명은 S+ 구간에서만 `?` 안에 있다", () => {
      renderForm();
      type("9650");
      expect(screen.queryByRole("button", { name: "S+ 설명 보기" })).toBeNull();
      type("9410");
      expect(screen.queryByText(/이 사이트가 따로 정한 단계/)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "S+ 설명 보기" }));
      expect(screen.getByText(/이 사이트가 따로 정한 단계/)).toBeInTheDocument();
      // 설명이 열려 있을 때의 Esc는 바깥 기록 창으로 가지 않는다
      expect(fireEvent.keyDown(screen.getByRole("button", { name: "S+ 설명 보기" }), { key: "Escape" })).toBe(false);
    });
  });

  it("Full Combo와 저장 버튼을 눌러도 초점이 달성률 칸에 남는다(키보드가 닫히지 않는다)", async () => {
    renderForm();
    await waitFor(() => expect(rateInput()).toHaveFocus());
    // mousedown의 기본 동작이 초점 이동이다. 막았으면 false를 돌려준다
    expect(fireEvent.mouseDown(screen.getByRole("switch", { name: "Full Combo" }))).toBe(false);
    expect(fireEvent.mouseDown(screen.getByRole("button", { name: "새 기록 등록" }))).toBe(false);
  });

  it("Full Combo를 켜고 끈 값이 요청에 담긴다", async () => {
    fetchMock.mockResolvedValueOnce(json({ id: 1, stage: "FC" }, 201));
    const onDirtyChange = vi.fn();
    render(
      <QueryClientProvider client={client}>
        <RecordForm chart={chart} onSaved={onSaved} onDirtyChange={onDirtyChange} />
      </QueryClientProvider>,
    );
    const fc = screen.getByRole("switch", { name: "Full Combo" });
    fireEvent.click(fc);
    expect(fc).toBeChecked();
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(fc);
    expect(fc).not.toBeChecked();
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    fireEvent.click(fc);
    fireEvent.change(rateInput(), { target: { value: "9740" } });
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({ achievementRate: 97.4, fullCombo: true });
  });

  it("저장 버튼은 잠겨 있지 않고, 빠진 칸이 있으면 알려 주고 그 칸으로 간다", async () => {
    renderForm();
    const submit = screen.getByRole("button", { name: "새 기록 등록" });
    expect(submit).toBeEnabled();
    screen.getByRole("switch", { name: "Full Combo" }).focus();
    fireEvent.click(submit);
    expect(await screen.findByText("달성률은 필수입니다.")).toBeInTheDocument();
    expect(rateInput()).toHaveFocus();

    fireEvent.change(rateInput(), { target: { value: "9650" } });
    fireEvent.change(screen.getByLabelText("플레이 날짜"), { target: { value: "" } });
    fireEvent.click(submit);
    expect(await screen.findByText("플레이 날짜를 입력해 주세요.")).toBeInTheDocument();
    expect(screen.getByLabelText("플레이 날짜")).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("저장을 빠르게 두 번 눌러도 한 번만 보낸다", async () => {
    fetchMock.mockResolvedValue(json({ id: 1, stage: "SS" }, 201));
    renderForm();
    fireEvent.change(rateInput(), { target: { value: "9650" } });
    const submit = screen.getByRole("button", { name: "새 기록 등록" });
    fireEvent.click(submit);
    fireEvent.click(submit);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(fetchMock.mock.calls.filter((c) => c[1]?.method === "POST")).toHaveLength(1);
  });

  it("저장이 끝나기 전에 폼이 사라지면 결과를 띄우지 않는다", async () => {
    let answer: (response: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const view = renderForm();
    fireEvent.change(rateInput(), { target: { value: "9650" } });
    fireEvent.click(screen.getByRole("button", { name: "새 기록 등록" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    view.unmount();
    answer(json({ id: 1, stage: "SS" }, 201));
    await waitFor(() => expect(invalidate).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("날짜는 오늘이면 `오늘`을 붙이고, 본인만 등록한다는 문구는 없다", () => {
    renderForm();
    expect(screen.getByText(/^오늘/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("플레이 날짜"), { target: { value: "2026-01-02" } });
    expect(screen.getByText("2026-01-02")).toBeInTheDocument();
    expect(screen.queryByText(/^오늘/)).toBeNull();
    expect(screen.queryByText(/본인만/)).toBeNull();
  });
});
