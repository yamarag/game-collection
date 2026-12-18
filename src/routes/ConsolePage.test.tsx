import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Routes, useLocation } from "react-router";
import { TestRouter } from "@/test/TestRouter";
import { toast } from "sonner";
import { AuthProvider } from "@/auth/AuthProvider";
import type { CollectionApi } from "@/collection/api";
import { CollectionApiProvider } from "@/collection/CollectionApiContext";
import { makeConsoleModel, makeConsoleUnit, platforms } from "@/collection/testHelpers";
import type { Collection, ConsoleUnit } from "@/collection/types";
import { Toaster } from "@/components/ui/sonner";
import type { RelayApi } from "@/relay/client";
import { RelayApiProvider } from "@/relay/RelayApiContext";
import { fakeSigningRelay } from "@/test/fakeRelay";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";
import ConsolePage from "./ConsolePage";

const at = "2026-01-01T00:00:00Z";
const unit = (
  id: string,
  modelId: string,
  condition: ConsoleUnit["condition"],
  hasBox: boolean,
  hasManual: boolean,
  hasAccessories: boolean,
  memo = "",
): ConsoleUnit =>
  makeConsoleUnit({
    id,
    consoleModelId: modelId,
    condition,
    hasBox,
    hasManual,
    hasAccessories,
    memo,
    createdAt: at,
  });

const sample: Collection = {
  platforms,
  wishlistEditionIds: [],
  works: [],
  consoleModels: [
    makeConsoleModel({
      id: "m1",
      platformId: "sw",
      modelNumber: "HEG-001",
      colorEdition: "ホワイト",
      jan: "4902370548495",
      units: [
        unit("u1", "m1", 4, true, true, false, "付属品はそろっている"),
        unit("u2", "m1", 2, false, false, true),
      ],
    }),
    makeConsoleModel({
      id: "m2",
      platformId: "ps4",
      units: [unit("u3", "m2", 5, true, true, true)],
    }),
  ],
};

afterEach(() => toast.dismiss());

// jsdom には画像の縮小がないので、縮小は偽物にする
vi.mock("@/images/resize", async (orig) => ({
  ...(await orig<typeof import("@/images/resize")>()),
  prepareImage: async () => ({
    original: new Blob(["o"], { type: "image/jpeg" }),
    thumb: new Blob(["t"], { type: "image/jpeg" }),
  }),
}));

beforeAll(() => {
  // jsdom には URL.createObjectURL がない
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="url">{location.pathname + location.search}</output>;
}

function fakeApi(overrides: Partial<CollectionApi> = {}) {
  return {
    fetchCollection: vi.fn(async () => sample),
    updateConsoleModel: vi.fn(async () => {}),
    addConsoleUnit: vi.fn(async () => {}),
    updateConsoleUnit: vi.fn(async () => {}),
    deleteConsoleUnit: vi.fn(async () => "unit" as const),
    ...overrides,
  } as unknown as CollectionApi;
}

function renderConsole(
  modelId: string,
  {
    data = sample,
    api = fakeApi({ fetchCollection: vi.fn(async () => data) }),
    listSearch,
    relay = null,
  }: { api?: CollectionApi; listSearch?: string; data?: Collection; relay?: RelayApi | null } = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(["collection", "user-1"], data);
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={createFakeClient(fakeSession()).client}>
        <CollectionApiProvider api={api}>
          <RelayApiProvider api={relay}>
            <TestRouter
              initialEntries={[
                {
                  pathname: `/consoles/${modelId}`,
                  state: listSearch === undefined ? null : { listSearch },
                },
              ]}
            >
              <Routes>
                <Route path="/" element={<p>一覧</p>} />
                <Route path="/consoles/:modelId" element={<ConsolePage />} />
              </Routes>
              <LocationProbe />
            </TestRouter>
          </RelayApiProvider>
        </CollectionApiProvider>
      </AuthProvider>
      <Toaster />
    </QueryClientProvider>,
  );
  return api;
}

const url = () => screen.getByTestId("url").textContent;
const rows = () => within(screen.getByRole("list")).getAllByRole("listitem");

test("1台ごとに状態と箱・説明書・付属品を出す", async () => {
  renderConsole("m1");
  expect(
    await screen.findByRole("heading", { name: "Nintendo Switch ホワイト" }),
  ).toBeInTheDocument();
  expect(screen.getByText("合計 2台")).toBeInTheDocument();
  expect(screen.getByText("型番 HEG-001")).toBeInTheDocument();
  expect(screen.getByText("JAN 4902370548495")).toBeInTheDocument();

  const [first, second] = rows();
  expect(rows()).toHaveLength(2);
  expect(within(first).getByText("4 良い")).toBeInTheDocument();
  expect(within(first).getByText(/^箱/)).toHaveTextContent("箱 あり 説明書 あり 付属品 なし");
  expect(within(first).getByText("付属品はそろっている")).toBeInTheDocument();
  expect(within(second).getByText("2 傷・汚れあり")).toBeInTheDocument();
  expect(within(second).getByText(/^箱/)).toHaveTextContent("箱 なし 説明書 なし 付属品 あり");
});

test("もう1台追加は状態を選ぶまで保存できない", async () => {
  const user = userEvent.setup();
  const api = renderConsole("m1");
  await screen.findByRole("heading", { name: "Nintendo Switch ホワイト" });

  await user.click(screen.getByRole("button", { name: "もう1台追加" }));
  const dialog = screen.getByRole("dialog", { name: "もう1台追加" });
  expect(within(dialog).getByRole("button", { name: "保存" })).toBeDisabled();

  await user.click(within(dialog).getByRole("radio", { name: "3 普通" }));
  await user.click(within(dialog).getByRole("button", { name: "付属品あり" }));
  await user.type(within(dialog).getByRole("textbox", { name: "メモ" }), "中古");
  await user.click(within(dialog).getByRole("button", { name: "保存" }));

  expect(api.addConsoleUnit).toHaveBeenCalledWith("m1", {
    condition: 3,
    hasBox: false,
    hasManual: false,
    hasAccessories: true,
    memo: "中古",
  });
  expect(await screen.findByText("追加しました")).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("編集は今の値を入れて開き、変えた分を送る", async () => {
  const user = userEvent.setup();
  const api = renderConsole("m1");
  await screen.findByRole("heading", { name: "Nintendo Switch ホワイト" });

  await user.click(within(rows()[0]).getByRole("button", { name: "編集" }));
  const dialog = screen.getByRole("dialog", { name: "この1台を編集" });
  expect(within(dialog).getByRole("radio", { name: "4 良い" })).toBeChecked();
  expect(within(dialog).getByRole("button", { name: "箱あり" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(within(dialog).getByRole("button", { name: "付属品あり" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await user.click(within(dialog).getByRole("button", { name: "付属品あり" }));
  await user.click(within(dialog).getByRole("button", { name: "保存" }));

  expect(api.updateConsoleUnit).toHaveBeenCalledWith(
    "u1",
    {
      condition: 4,
      hasBox: true,
      hasManual: true,
      hasAccessories: true,
      memo: "付属品はそろっている",
    },
    { removeIds: [], addKeys: [] },
  );
  expect(await screen.findByText("保存しました")).toBeInTheDocument();
});

test("機種の情報を直すと、型番と色・エディションの空は null で送る", async () => {
  const user = userEvent.setup();
  const api = renderConsole("m1");
  await screen.findByRole("heading", { name: "Nintendo Switch ホワイト" });

  await user.click(screen.getByRole("button", { name: "機種の情報を直す" }));
  const dialog = screen.getByRole("dialog", { name: "機種の情報を直す" });
  expect(within(dialog).getByRole("combobox", { name: "機種" })).toHaveTextContent(
    "Nintendo Switch",
  );
  expect(within(dialog).getByRole("textbox", { name: "型番" })).toHaveValue("HEG-001");
  await user.clear(within(dialog).getByRole("textbox", { name: "型番" }));
  await user.type(within(dialog).getByRole("textbox", { name: "型番" }), "  ");
  await user.clear(within(dialog).getByRole("textbox", { name: "色・エディション" }));
  await user.click(within(dialog).getByRole("combobox", { name: "機種" }));
  await user.click(await screen.findByRole("option", { name: "PlayStation 4" }));
  await user.click(within(dialog).getByRole("button", { name: "保存" }));

  expect(api.updateConsoleModel).toHaveBeenCalledWith(
    "m1",
    {
      platformId: "ps4",
      modelNumber: null,
      colorEdition: null,
      jan: "4902370548495",
    },
    { kind: "keep" },
  );
  expect(await screen.findByText("保存しました")).toBeInTheDocument();
});

test("JANが不正なら機種の情報を保存できない", async () => {
  const user = userEvent.setup();
  renderConsole("m1");
  await screen.findByRole("heading", { name: "Nintendo Switch ホワイト" });

  await user.click(screen.getByRole("button", { name: "機種の情報を直す" }));
  const dialog = screen.getByRole("dialog", { name: "機種の情報を直す" });
  await user.type(within(dialog).getByRole("textbox", { name: "JAN" }), "1");
  expect(within(dialog).getByText("JANは8桁か13桁の数字で入れてください")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "保存" })).toBeDisabled();
});

test("残る1台の確認文", async () => {
  const user = userEvent.setup();
  renderConsole("m1");
  await screen.findByRole("heading", { name: "Nintendo Switch ホワイト" });

  await user.click(within(rows()[0]).getByRole("button", { name: "削除" }));
  const dialog = screen.getByRole("alertdialog", { name: "この1台を削除しますか" });
  expect(dialog).toHaveTextContent("この1台の記録を消します。");
  expect(dialog).toHaveTextContent("元には戻せません。");
});

test("最後の1台を消すと確認文に一覧から消えると出し、消したら一覧へ戻る", async () => {
  const user = userEvent.setup();
  const api = renderConsole("m2", {
    api: fakeApi({ deleteConsoleUnit: vi.fn(async () => "model" as const) }),
    listSearch: "?kind=console",
  });
  await screen.findByRole("heading", { name: "PlayStation 4" });

  await user.click(within(rows()[0]).getByRole("button", { name: "削除" }));
  const dialog = screen.getByRole("alertdialog", { name: "この1台を削除しますか" });
  expect(dialog).toHaveTextContent("最後の1台なので、「PlayStation 4」も一覧から消えます。");
  expect(dialog).toHaveTextContent("元には戻せません。");

  await user.click(within(dialog).getByRole("button", { name: "削除する" }));
  expect(api.deleteConsoleUnit).toHaveBeenCalledWith("u3");
  await waitFor(() => expect(url()).toBe("/?kind=console"));
  expect(screen.queryByText("見つかりませんでした")).toBeNull();
});

test("保存に失敗したらダイアログを閉じずにエラー文を出す", async () => {
  const user = userEvent.setup();
  renderConsole("m1", {
    api: fakeApi({
      updateConsoleUnit: vi.fn(async () => Promise.reject(new Error("保存できませんでした：だめ"))),
    }),
  });
  await screen.findByRole("heading", { name: "Nintendo Switch ホワイト" });

  await user.click(within(rows()[1]).getByRole("button", { name: "編集" }));
  const dialog = screen.getByRole("dialog", { name: "この1台を編集" });
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("保存できませんでした：だめ");
});

test("一覧へ戻るで来たときの条件に戻る。存在しないIDは見つかりませんでした", async () => {
  const user = userEvent.setup();
  renderConsole("nope", { listSearch: "?kind=console" });
  expect(await screen.findByText("見つかりませんでした")).toBeInTheDocument();
  await user.click(screen.getByRole("link", { name: /一覧へ戻る/ }));
  await waitFor(() => expect(url()).toBe("/?kind=console"));
});

test("1台の編集ダイアログは画面の高さを超えず、中でスクロールできる", async () => {
  const user = userEvent.setup();
  renderConsole("m1");
  await screen.findByRole("heading", { name: "Nintendo Switch ホワイト" });

  await user.click(within(rows()[0]).getByRole("button", { name: "編集" }));
  const dialog = screen.getByRole("dialog", { name: "この1台を編集" });
  // 長いメモで高くなっても、保存ボタンまでスクロールで届くようにする
  expect(dialog).toHaveClass("max-h-[calc(100dvh-2rem)]", "overflow-y-auto");
});

test("ゲーム機の詳細に機種の情報の画像と1台ごとの写真を出す", async () => {
  const relay = fakeSigningRelay();
  const [m1, m2] = sample.consoleModels;
  renderConsole("m1", {
    relay,
    data: {
      ...sample,
      consoleModels: [
        {
          ...m1!,
          imageKey: "model-1",
          units: [
            { ...m1!.units[0]!, photos: [{ id: "ph1", imageKey: "unit-photo-1" }] },
            m1!.units[1]!,
          ],
        },
        m2!,
      ],
    },
  });
  const heading = await screen.findByRole("heading", { level: 2 });
  const header = heading.parentElement!.parentElement!;
  await waitFor(() =>
    expect(header.querySelector("img")).toHaveAttribute("src", "https://r2.test/model-1"),
  );
  const row = screen.getByText("付属品はそろっている").closest("li")!;
  expect(within(row).getByRole("img", { name: "写真1" })).toHaveAttribute(
    "src",
    "https://r2.test/t/unit-photo-1",
  );
});

function withUnitPhoto(): Collection {
  const [m1, m2] = sample.consoleModels;
  return {
    ...sample,
    consoleModels: [
      {
        ...m1!,
        imageKey: "model-1",
        units: [
          { ...m1!.units[0]!, photos: [{ id: "ph1", imageKey: "unit-photo-1" }] },
          m1!.units[1]!,
        ],
      },
      m2!,
    ],
  };
}

test("1台の編集で、写真を1枚外して1枚足すと removeIds と addKeys で渡す", async () => {
  const user = userEvent.setup();
  const relay = fakeSigningRelay();
  relay.uploadImage.mockResolvedValue("key");
  const api = renderConsole("m1", { data: withUnitPhoto(), relay });
  await screen.findByRole("heading", { name: "Nintendo Switch ホワイト" });

  await user.click(
    within(screen.getByText("付属品はそろっている").closest("li")!).getByRole("button", {
      name: "編集",
    }),
  );
  const dialog = screen.getByRole("dialog", { name: "この1台を編集" });
  expect(within(dialog).getByRole("group", { name: "写真（1/5）" })).toBeInTheDocument();
  await waitFor(() =>
    expect(within(dialog).getByRole("img", { name: "写真1" })).toHaveAttribute(
      "src",
      "https://r2.test/t/unit-photo-1",
    ),
  );
  await user.click(within(dialog).getByRole("button", { name: "写真1を外す" }));
  await user.upload(
    within(dialog).getByLabelText("写真を選ぶ"),
    new File(["x"], "a.jpg", { type: "image/jpeg" }),
  );
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  await waitFor(() =>
    expect(api.updateConsoleUnit).toHaveBeenCalledWith(
      "u1",
      expect.objectContaining({ condition: 4 }),
      {
        removeIds: ["ph1"],
        addKeys: ["key"],
      },
    ),
  );
  expect(relay.uploadImage).toHaveBeenCalledTimes(1);
});

test("中継役がないと、1台の写真の欄は押せない。もう1台追加には写真の欄が出ない", async () => {
  const user = userEvent.setup();
  renderConsole("m1");
  await screen.findByRole("heading", { name: "Nintendo Switch ホワイト" });

  await user.click(within(rows()[0]).getByRole("button", { name: "編集" }));
  const edit = screen.getByRole("dialog", { name: "この1台を編集" });
  expect(within(edit).getByRole("button", { name: "写真を選ぶ" })).toBeDisabled();
  expect(
    within(edit).getByText("中継役のURLが設定されていないので、画像は付けられません"),
  ).toBeInTheDocument();
  await user.click(within(edit).getByRole("button", { name: "やめる" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  await user.click(screen.getByRole("button", { name: "もう1台追加" }));
  const add = screen.getByRole("dialog", { name: "もう1台追加" });
  expect(within(add).queryByRole("button", { name: "写真を選ぶ" })).toBeNull();
});

test("機種の情報を直すで、今の画像を見本に出し、画像なしで保存すると画像を外す", async () => {
  const user = userEvent.setup();
  const api = renderConsole("m1", { data: withUnitPhoto(), relay: fakeSigningRelay() });
  await screen.findByRole("heading", { name: "Nintendo Switch ホワイト" });

  await user.click(screen.getByRole("button", { name: "機種の情報を直す" }));
  const dialog = screen.getByRole("dialog", { name: "機種の情報を直す" });
  await waitFor(() =>
    expect(within(dialog).getByRole("img", { name: "パッケージ画像" })).toHaveAttribute(
      "src",
      "https://r2.test/model-1",
    ),
  );
  await user.click(within(dialog).getByRole("button", { name: "画像なし" }));
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  await waitFor(() =>
    expect(api.updateConsoleModel).toHaveBeenCalledWith(
      "m1",
      expect.objectContaining({ platformId: "sw" }),
      { kind: "set", imageKey: null },
    ),
  );
});

test("機種の情報を直すで中継役がないと、画像の欄は押せず理由を出す", async () => {
  const user = userEvent.setup();
  renderConsole("m1");
  await screen.findByRole("heading", { name: "Nintendo Switch ホワイト" });

  await user.click(screen.getByRole("button", { name: "機種の情報を直す" }));
  const dialog = screen.getByRole("dialog", { name: "機種の情報を直す" });
  expect(
    within(dialog).getByText("中継役のURLが設定されていないので、画像は付けられません"),
  ).toBeInTheDocument();
});
