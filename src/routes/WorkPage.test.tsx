import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { toast } from "sonner";
import { AuthProvider } from "@/auth/AuthProvider";
import type { CollectionApi } from "@/collection/api";
import { CollectionApiProvider } from "@/collection/CollectionApiContext";
import { platforms } from "@/collection/testHelpers";
import type { Collection, Copy } from "@/collection/types";
import { Toaster } from "@/components/ui/sonner";
import type { RelayApi } from "@/relay/client";
import { RelayApiProvider } from "@/relay/RelayApiContext";
import { fakeSigningRelay } from "@/test/fakeRelay";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";
import WorkPage from "./WorkPage";

const at = "2026-01-01T00:00:00Z";
const pkg = (
  id: string,
  editionId: string,
  condition: Copy["condition"],
  hasBox: boolean,
  hasManual: boolean,
  memo = "",
): Copy => ({
  id,
  editionId,
  format: "package",
  condition,
  hasBox,
  hasManual,
  memo,
  createdAt: at,
});

const sample: Collection = {
  platforms,
  wishlistEditionIds: [],
  consoleModels: [],
  works: [
    {
      id: "w1",
      title: "星のレーサー",
      createdAt: at,
      editions: [
        {
          id: "e1",
          workId: "w1",
          platformId: "sw",
          editionName: "通常版",
          jan: "4902370551234",
          copies: [
            pkg("c1", "e1", 4, true, false, "初回特典つき"),
            pkg("c2", "e1", 2, false, true),
          ],
        },
        {
          id: "e2",
          workId: "w1",
          platformId: "steam",
          editionName: null,
          jan: null,
          copies: [
            {
              id: "c3",
              editionId: "e2",
              format: "download",
              condition: null,
              hasBox: null,
              hasManual: null,
              memo: "",
              createdAt: at,
            },
          ],
        },
      ],
    },
    {
      id: "w2",
      title: "ドラゴンの冒険",
      createdAt: at,
      editions: [
        {
          id: "e3",
          workId: "w2",
          platformId: "sw",
          editionName: null,
          jan: null,
          copies: [pkg("c4", "e3", 5, true, true)],
        },
      ],
    },
  ],
};

// sonner は出ている知らせを次に描いた Toaster にも渡すので、テストごとに消す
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
    updateWorkTitle: vi.fn(async () => {}),
    addCopy: vi.fn(async () => {}),
    updateCopy: vi.fn(async () => {}),
    deleteCopy: vi.fn(async () => "copy" as const),
    updateEdition: vi.fn(async () => {}),
    addEdition: vi.fn(async () => "e-new"),
    moveEdition: vi.fn(async (_id: string, target: string | null) => target ?? "w-new"),
    ...overrides,
  } as unknown as CollectionApi;
}

function renderWork(
  workId: string,
  {
    collection = sample,
    api = fakeApi({ fetchCollection: vi.fn(async () => collection) }),
    listSearch,
    relay = null,
  }: {
    api?: CollectionApi;
    listSearch?: string;
    collection?: Collection;
    relay?: RelayApi | null;
  } = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(["collection", "user-1"], collection);
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={createFakeClient(fakeSession()).client}>
        <CollectionApiProvider api={api}>
          <RelayApiProvider api={relay}>
            <MemoryRouter
              initialEntries={[
                {
                  pathname: `/works/${workId}`,
                  state: listSearch === undefined ? null : { listSearch },
                },
              ]}
            >
              <Routes>
                <Route path="/" element={<p>一覧</p>} />
                <Route path="/works/:workId" element={<WorkPage />} />
              </Routes>
              <LocationProbe />
            </MemoryRouter>
          </RelayApiProvider>
        </CollectionApiProvider>
      </AuthProvider>
      <Toaster />
    </QueryClientProvider>,
  );
  return api;
}

const url = () => screen.getByTestId("url").textContent;
const section = (name: string) => screen.getByRole("region", { name });
const rows = (name: string) => within(section(name)).getAllByRole("listitem");

test("版ごとに1本ずつ、状態メーターと箱・説明書を出す", async () => {
  renderWork("w1");
  expect(await screen.findByRole("heading", { name: "星のレーサー" })).toBeInTheDocument();
  expect(screen.getByText("合計 3本")).toBeInTheDocument();

  const sw = section("Nintendo Switch 通常版");
  expect(within(sw).getByText("JAN 4902370551234")).toBeInTheDocument();
  const [first, second] = rows("Nintendo Switch 通常版");
  expect(rows("Nintendo Switch 通常版")).toHaveLength(2);
  expect(within(first).getByText("パッケージ")).toBeInTheDocument();
  expect(within(first).getByText("4 良い")).toBeInTheDocument();
  expect(within(first).getByText(/^箱/)).toHaveTextContent("箱 あり 説明書 なし");
  expect(within(first).getByText("初回特典つき")).toBeInTheDocument();
  expect(within(second).getByText("2 傷・汚れあり")).toBeInTheDocument();
  expect(within(second).getByText(/^箱/)).toHaveTextContent("箱 なし 説明書 あり");

  const [download] = rows("Steam");
  expect(within(download).getByText("ダウンロード")).toBeInTheDocument();
  expect(within(download).getByText("状態・付属なし")).toBeInTheDocument();
});

test("ダウンロードに切り替えると状態と付属を押せず、そのまま保存できる", async () => {
  const user = userEvent.setup();
  const api = renderWork("w1");
  await screen.findByRole("heading", { name: "星のレーサー" });

  await user.click(within(rows("Nintendo Switch 通常版")[0]).getByRole("button", { name: "編集" }));
  const dialog = screen.getByRole("dialog", { name: "この1本を編集" });
  expect(within(dialog).getByRole("radio", { name: "4 良い" })).toBeChecked();
  expect(within(dialog).getByRole("button", { name: "箱あり" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await user.click(within(dialog).getByRole("radio", { name: "ダウンロード" }));
  expect(within(dialog).getByRole("radio", { name: "5 新品同様" })).toBeDisabled();
  expect(within(dialog).getByRole("button", { name: "箱あり" })).toBeDisabled();
  expect(within(dialog).getByRole("button", { name: "説明書あり" })).toBeDisabled();

  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  expect(api.updateCopy).toHaveBeenCalledWith(
    "c1",
    { format: "download", memo: "初回特典つき" },
    { removeIds: [], addKeys: [] },
  );
  expect(await screen.findByText("保存しました")).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("パッケージで状態を選ぶまで保存を押せない", async () => {
  const user = userEvent.setup();
  const api = renderWork("w1");
  await screen.findByRole("heading", { name: "星のレーサー" });

  await user.click(
    within(section("Nintendo Switch 通常版")).getByRole("button", { name: "もう1本追加" }),
  );
  const dialog = screen.getByRole("dialog", { name: "もう1本追加" });
  expect(within(dialog).getByRole("button", { name: "保存" })).toBeDisabled();

  await user.click(within(dialog).getByRole("radio", { name: "3 普通" }));
  await user.click(within(dialog).getByRole("button", { name: "箱あり" }));
  await user.type(within(dialog).getByRole("textbox", { name: "メモ" }), "中古");
  await user.click(within(dialog).getByRole("button", { name: "保存" }));

  expect(api.addCopy).toHaveBeenCalledWith("e1", {
    format: "package",
    condition: 3,
    hasBox: true,
    hasManual: false,
    memo: "中古",
  });
  expect(await screen.findByText("追加しました")).toBeInTheDocument();
});

test("保存に失敗したらダイアログを閉じずにエラー文を出す", async () => {
  const user = userEvent.setup();
  renderWork("w1", {
    api: fakeApi({
      updateCopy: vi.fn(async () => Promise.reject(new Error("保存できませんでした：だめ"))),
    }),
  });
  await screen.findByRole("heading", { name: "星のレーサー" });

  await user.click(within(rows("Nintendo Switch 通常版")[1]).getByRole("button", { name: "編集" }));
  const dialog = screen.getByRole("dialog", { name: "この1本を編集" });
  await user.click(within(dialog).getByRole("button", { name: "保存" }));

  expect(await within(dialog).findByRole("alert")).toHaveTextContent("保存できませんでした：だめ");
  expect(screen.getByRole("dialog", { name: "この1本を編集" })).toBeInTheDocument();
});

test("作品の最後の1本を消すと確認文に作品も消えると出し、消したら一覧へ戻る", async () => {
  const user = userEvent.setup();
  const api = renderWork("w2", {
    api: fakeApi({ deleteCopy: vi.fn(async () => "work" as const) }),
    listSearch: "?platform=sw",
  });
  await screen.findByRole("heading", { name: "ドラゴンの冒険" });

  await user.click(within(rows("Nintendo Switch")[0]).getByRole("button", { name: "削除" }));
  const dialog = screen.getByRole("alertdialog", { name: "この1本を削除しますか" });
  expect(dialog).toHaveTextContent("最後の1本なので、作品「ドラゴンの冒険」も一覧から消えます。");
  expect(dialog).toHaveTextContent("元には戻せません。");

  await user.click(within(dialog).getByRole("button", { name: "削除する" }));
  expect(api.deleteCopy).toHaveBeenCalledWith("c4");
  await waitFor(() => expect(url()).toBe("/?platform=sw"));
  expect(await screen.findByText("削除しました")).toBeInTheDocument();
});

test("版の最後の1本と、残る1本の確認文", async () => {
  const user = userEvent.setup();
  renderWork("w1");
  await screen.findByRole("heading", { name: "星のレーサー" });

  await user.click(within(rows("Steam")[0]).getByRole("button", { name: "削除" }));
  expect(screen.getByRole("alertdialog")).toHaveTextContent(
    "この版の最後の1本なので、版（Steam）も消えます。",
  );
  await user.click(screen.getByRole("button", { name: "やめる" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

  await user.click(within(rows("Nintendo Switch 通常版")[0]).getByRole("button", { name: "削除" }));
  expect(screen.getByRole("alertdialog")).toHaveTextContent("この1本の記録を消します。");
});

test("最後の所持品を消すと作品が一覧から消えることを、購入予定に残る場合も確認文に出す", async () => {
  const user = userEvent.setup();
  renderWork("w2", { collection: { ...sample, wishlistEditionIds: ["e3"] } });
  await screen.findByRole("heading", { name: "ドラゴンの冒険" });

  await user.click(within(rows("Nintendo Switch")[0]).getByRole("button", { name: "削除" }));
  const dialog = screen.getByRole("alertdialog");
  expect(dialog).toHaveTextContent("この1本の記録を消します。");
  expect(dialog).toHaveTextContent(
    "所持品がなくなるので、この作品は一覧から消えます（購入予定には残ります）。",
  );

  await user.click(within(dialog).getByRole("button", { name: "削除する" }));
  await waitFor(() => expect(url()).toBe("/"));
});

test("所持品が2本以上あれば、作品が一覧から消えるとは出さない", async () => {
  const user = userEvent.setup();
  renderWork("w1", { collection: { ...sample, wishlistEditionIds: ["e1"] } });
  await screen.findByRole("heading", { name: "星のレーサー" });

  await user.click(within(rows("Nintendo Switch 通常版")[0]).getByRole("button", { name: "削除" }));
  expect(screen.getByRole("alertdialog")).not.toHaveTextContent("一覧から消えます");
});

test("削除中は削除ボタンを押せない", async () => {
  const user = userEvent.setup();
  const deleteCopy = vi.fn(() => new Promise<"copy">(() => {}));
  renderWork("w1", { api: fakeApi({ deleteCopy }) });
  await screen.findByRole("heading", { name: "星のレーサー" });

  await user.click(within(rows("Nintendo Switch 通常版")[0]).getByRole("button", { name: "削除" }));
  const dialog = screen.getByRole("alertdialog");
  await user.click(within(dialog).getByRole("button", { name: "削除する" }));

  expect(deleteCopy).toHaveBeenCalledTimes(1);
  expect(within(dialog).getByRole("button", { name: "削除する" })).toBeDisabled();
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
});

test("タイトルを空白だけにすると保存できない", async () => {
  const user = userEvent.setup();
  const api = renderWork("w1");
  await screen.findByRole("heading", { name: "星のレーサー" });

  await user.click(screen.getByRole("button", { name: "タイトルを直す" }));
  const dialog = screen.getByRole("dialog", { name: "タイトルを直す" });
  const input = within(dialog).getByRole("textbox", { name: "タイトル" });
  expect(input).toHaveValue("星のレーサー");

  await user.clear(input);
  await user.type(input, "   ");
  expect(within(dialog).getByRole("button", { name: "保存" })).toBeDisabled();

  await user.type(input, "銀河のレーサー ");
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  expect(api.updateWorkTitle).toHaveBeenCalledWith("w1", "銀河のレーサー");
  expect(await screen.findByText("保存しました")).toBeInTheDocument();
});

test("一覧へ戻るで、来たときの条件のURLに戻る", async () => {
  const user = userEvent.setup();
  renderWork("w1", { listSearch: "?platform=sw&q=%E3%81%BB" });
  await screen.findByRole("heading", { name: "星のレーサー" });

  await user.click(screen.getByRole("link", { name: /一覧へ戻る/ }));
  await waitFor(() => expect(url()).toBe("/?platform=sw&q=%E3%81%BB"));
});

test("条件を持たずに来たら、一覧へ戻るは条件なしの一覧", async () => {
  renderWork("w1");
  await screen.findByRole("heading", { name: "星のレーサー" });
  expect(screen.getByRole("link", { name: /一覧へ戻る/ })).toHaveAttribute("href", "/");
});

test("存在しない作品IDなら見つかりませんでしたと出す", async () => {
  renderWork("nope", { listSearch: "?kind=soft" });
  expect(await screen.findByText("見つかりませんでした")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /一覧へ戻る/ })).toHaveAttribute("href", "/?kind=soft");
});

test("版を直すと updateEdition を呼ぶ", async () => {
  const user = userEvent.setup();
  const api = renderWork("w1");
  await screen.findByRole("heading", { name: "星のレーサー" });

  await user.click(
    within(section("Nintendo Switch 通常版")).getByRole("button", { name: "版を直す" }),
  );
  const dialog = screen.getByRole("dialog", { name: "版を直す" });
  const name = within(dialog).getByRole("textbox", { name: "版の名前" });
  await user.clear(name);
  await user.type(name, "限定版");
  await user.click(within(dialog).getByRole("button", { name: "保存" }));

  expect(api.updateEdition).toHaveBeenCalledWith(
    "e1",
    { platformId: "sw", editionName: "限定版", jan: "4902370551234" },
    { kind: "keep" },
    null,
  );
  expect(await screen.findByText("保存しました")).toBeInTheDocument();
});

test("別の機種の版を追加すると addEdition を呼ぶ", async () => {
  const user = userEvent.setup();
  const api = renderWork("w1");
  await screen.findByRole("heading", { name: "星のレーサー" });

  await user.click(screen.getByRole("button", { name: "別の機種の版を追加" }));
  const dialog = screen.getByRole("dialog", { name: "別の機種の版を追加" });
  await user.click(within(dialog).getByRole("combobox", { name: "機種" }));
  await user.click(await screen.findByRole("option", { name: "PlayStation 4" }));
  await user.click(within(dialog).getByRole("radio", { name: "3 普通" }));
  await user.click(within(dialog).getByRole("button", { name: "保存" }));

  expect(api.addEdition).toHaveBeenCalledWith(
    "w1",
    { platformId: "ps4", editionName: null, jan: null },
    { format: "package", condition: 3, hasBox: false, hasManual: false, memo: "" },
  );
  expect(await screen.findByText("追加しました")).toBeInTheDocument();
});

test("別の作品へ移すと、移し先の詳細へ進み、一覧へ戻る条件も残る", async () => {
  const user = userEvent.setup();
  const api = renderWork("w1", { listSearch: "?platform=sw" });
  await screen.findByRole("heading", { name: "星のレーサー" });

  await user.click(within(section("Steam")).getByRole("button", { name: "別の作品へ移す" }));
  const dialog = screen.getByRole("dialog", { name: "別の作品へ移す" });
  expect(within(dialog).queryByText("移すと、この作品は消えます。")).toBeNull();
  await user.type(within(dialog).getByRole("textbox", { name: "移し先の作品" }), "どらごん");
  await user.click(within(dialog).getByRole("button", { name: "ドラゴンの冒険" }));
  await user.click(within(dialog).getByRole("button", { name: "移す" }));

  expect(api.moveEdition).toHaveBeenCalledWith("e2", "w2");
  await waitFor(() => expect(url()).toBe("/works/w2"));
  expect(screen.getByRole("link", { name: /一覧へ戻る/ })).toHaveAttribute("href", "/?platform=sw");
});

test("新しい作品として独立させると、返ったIDの詳細へ進む", async () => {
  const user = userEvent.setup();
  const api = renderWork("w1");
  await screen.findByRole("heading", { name: "星のレーサー" });

  await user.click(within(section("Steam")).getByRole("button", { name: "別の作品へ移す" }));
  await user.click(screen.getByRole("button", { name: "新しい作品として独立させる" }));
  expect(api.moveEdition).toHaveBeenCalledWith("e2", null);
  await waitFor(() => expect(url()).toBe("/works/w-new"));
});

test("版が1つだけの作品では、移すと作品が消えると出す", async () => {
  const user = userEvent.setup();
  renderWork("w2");
  await screen.findByRole("heading", { name: "ドラゴンの冒険" });
  await user.click(screen.getByRole("button", { name: "別の作品へ移す" }));
  expect(screen.getByText("移すと、この作品は消えます。")).toBeInTheDocument();
});

test("所持品のある版を移すと作品が一覧から消えるとき、移す前に出す", async () => {
  const user = userEvent.setup();
  const wishOnly: Collection = {
    ...sample,
    wishlistEditionIds: ["e-wish"],
    works: sample.works.map((w) =>
      w.id === "w2"
        ? {
            ...w,
            editions: [
              ...w.editions,
              {
                id: "e-wish",
                workId: "w2",
                platformId: "steam",
                editionName: null,
                jan: null,
                copies: [],
              },
            ],
          }
        : w,
    ),
  };
  renderWork("w2", { collection: wishOnly });
  await screen.findByRole("heading", { name: "ドラゴンの冒険" });
  await user.click(
    within(section("Nintendo Switch")).getByRole("button", { name: "別の作品へ移す" }),
  );
  const dialog = screen.getByRole("dialog", { name: "別の作品へ移す" });
  expect(dialog).toHaveTextContent(
    "所持品がなくなるので、この作品は一覧から消えます（購入予定には残ります）。",
  );
  expect(dialog).not.toHaveTextContent("ほかの版はこの作品に残ります。");
});

test("1本の編集ダイアログは画面の高さを超えず、中でスクロールできる", async () => {
  const user = userEvent.setup();
  renderWork("w1");
  await screen.findByRole("heading", { name: "星のレーサー" });

  await user.click(within(rows("Nintendo Switch 通常版")[0]).getByRole("button", { name: "編集" }));
  const dialog = screen.getByRole("dialog", { name: "この1本を編集" });
  // 長いメモで高くなっても、保存ボタンまでスクロールで届くようにする
  expect(dialog).toHaveClass("max-h-[calc(100dvh-2rem)]", "overflow-y-auto");
});

test("表紙に版の画像を出し、1本の行に写真を並べて、押すと元画像を出す", async () => {
  const relay = fakeSigningRelay();
  const [w1, ...rest] = sample.works;
  const [e1, e2] = w1!.editions;
  const withImages: Collection = {
    ...sample,
    works: [
      {
        ...w1!,
        editions: [
          {
            ...e1!,
            imageKey: "cover-e1",
            copies: [
              { ...e1!.copies[0]!, photos: [{ id: "ph1", imageKey: "photo-1" }] },
              e1!.copies[1]!,
            ],
          },
          e2!,
        ],
      },
      ...rest,
    ],
  };
  renderWork("w1", { collection: withImages, relay });
  const header = (await screen.findByRole("heading", { level: 2, name: "星のレーサー" }))
    .parentElement!.parentElement!;
  await waitFor(() =>
    expect(header.querySelector("img")).toHaveAttribute("src", "https://r2.test/cover-e1"),
  );
  const row = screen.getByText("初回特典つき").closest("li")!;
  expect(within(row).getByRole("img", { name: "写真1" })).toHaveAttribute(
    "src",
    "https://r2.test/t/photo-1",
  );
  await userEvent.click(within(row).getByRole("button", { name: "写真1を大きく見る" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByRole("img", { name: "写真1" })).toHaveAttribute(
    "src",
    "https://r2.test/photo-1",
  );
});

// 1本目（c1）に写真ph1が1枚ある見本
function withPhoto(): Collection {
  const [w1, ...rest] = sample.works;
  const [e1, e2] = w1!.editions;
  return {
    ...sample,
    works: [
      {
        ...w1!,
        editions: [
          {
            ...e1!,
            copies: [
              { ...e1!.copies[0]!, photos: [{ id: "ph1", imageKey: "photo-1" }] },
              e1!.copies[1]!,
            ],
          },
          e2!,
        ],
      },
      ...rest,
    ],
  };
}

async function openCopyEdit(index = 0) {
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "星のレーサー" });
  await user.click(
    within(rows("Nintendo Switch 通常版")[index]).getByRole("button", { name: "編集" }),
  );
  return { user, dialog: screen.getByRole("dialog", { name: "この1本を編集" }) };
}

test("1本の編集で、保存済みの写真を小さい画像で出し、外して保存すると removeIds で渡す", async () => {
  const relay = fakeSigningRelay();
  const api = renderWork("w1", { collection: withPhoto(), relay });
  const { user, dialog } = await openCopyEdit();
  expect(within(dialog).getByRole("group", { name: "写真（1/5）" })).toBeInTheDocument();
  await waitFor(() =>
    expect(within(dialog).getByRole("img", { name: "写真1" })).toHaveAttribute(
      "src",
      "https://r2.test/t/photo-1",
    ),
  );
  await user.click(within(dialog).getByRole("button", { name: "写真1を外す" }));
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  await waitFor(() =>
    expect(api.updateCopy).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ format: "package" }),
      {
        removeIds: ["ph1"],
        addKeys: [],
      },
    ),
  );
  expect(relay.uploadImage).not.toHaveBeenCalled();
});

test("新しい写真を選んで保存すると、アップロードのあとに addKeys で渡す", async () => {
  const relay = fakeSigningRelay();
  relay.uploadImage.mockResolvedValue("key");
  const api = renderWork("w1", { collection: withPhoto(), relay });
  const { user, dialog } = await openCopyEdit();
  await user.upload(
    within(dialog).getByLabelText("写真を選ぶ"),
    new File(["x"], "a.jpg", { type: "image/jpeg" }),
  );
  expect(within(dialog).getByRole("group", { name: "写真（2/5）" })).toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  await waitFor(() =>
    expect(api.updateCopy).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ format: "package" }),
      {
        removeIds: [],
        addKeys: ["key"],
      },
    ),
  );
  expect(relay.uploadImage).toHaveBeenCalledTimes(1);
});

test("写真のある1本をダウンロード版にすると、理由を出して写真の欄を押せず、保存では何も送らない", async () => {
  const relay = fakeSigningRelay();
  const api = renderWork("w1", { collection: withPhoto(), relay });
  const { user, dialog } = await openCopyEdit();
  await user.click(within(dialog).getByRole("radio", { name: "ダウンロード" }));
  expect(within(dialog).getByText("保存すると写真はすべて外れます")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "写真1を外す" })).toBeDisabled();
  expect(within(dialog).getByRole("button", { name: "写真を選ぶ" })).toBeDisabled();
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  await waitFor(() =>
    expect(api.updateCopy).toHaveBeenCalledWith(
      "c1",
      { format: "download", memo: "初回特典つき" },
      { removeIds: [], addKeys: [] },
    ),
  );
  expect(relay.uploadImage).not.toHaveBeenCalled();
});

test("新しい写真を選んだあとダウンロード版にして保存すると、アップロードせず何も送らない", async () => {
  const relay = fakeSigningRelay();
  const api = renderWork("w1", { collection: withPhoto(), relay });
  const { user, dialog } = await openCopyEdit();
  await user.upload(
    within(dialog).getByLabelText("写真を選ぶ"),
    new File(["x"], "a.jpg", { type: "image/jpeg" }),
  );
  await user.click(within(dialog).getByRole("radio", { name: "ダウンロード" }));
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  await waitFor(() =>
    expect(api.updateCopy).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ format: "download" }),
      { removeIds: [], addKeys: [] },
    ),
  );
  expect(relay.uploadImage).not.toHaveBeenCalled();
});

test("写真のアップロードに失敗すると、ダイアログを閉じず、理由を出して何も保存しない", async () => {
  const relay = fakeSigningRelay();
  relay.uploadImage.mockRejectedValueOnce(new Error("test-upload-failed"));
  const api = renderWork("w1", { collection: withPhoto(), relay });
  const { user, dialog } = await openCopyEdit();
  await user.upload(
    within(dialog).getByLabelText("写真を選ぶ"),
    new File(["x"], "a.jpg", { type: "image/jpeg" }),
  );
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  expect(await within(dialog).findByRole("alert")).toHaveTextContent(
    /^画像を保存できませんでした：/,
  );
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(api.updateCopy).not.toHaveBeenCalled();
});

test("写真のない1本をダウンロード版にすると、付けられない理由を出す", async () => {
  renderWork("w1", { relay: fakeSigningRelay() });
  const { user, dialog } = await openCopyEdit();
  await user.click(within(dialog).getByRole("radio", { name: "ダウンロード" }));
  expect(within(dialog).getByText("ダウンロード版には写真を付けられません")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "写真を選ぶ" })).toBeDisabled();
});

test("パッケージ版に戻すと、外していない写真と新しい写真がそのまま戻る", async () => {
  const relay = fakeSigningRelay();
  renderWork("w1", { collection: withPhoto(), relay });
  const { user, dialog } = await openCopyEdit();
  await user.upload(
    within(dialog).getByLabelText("写真を選ぶ"),
    new File(["x"], "a.jpg", { type: "image/jpeg" }),
  );
  expect(within(dialog).getByRole("group", { name: "写真（2/5）" })).toBeInTheDocument();
  await user.click(within(dialog).getByRole("radio", { name: "ダウンロード" }));
  await user.click(within(dialog).getByRole("radio", { name: "パッケージ" }));
  expect(within(dialog).getByRole("group", { name: "写真（2/5）" })).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "写真1を外す" })).toBeEnabled();
});

test("外した写真は、ダウンロード版を経由してもパッケージ版に戻したときに外れたまま", async () => {
  renderWork("w1", { collection: withPhoto(), relay: fakeSigningRelay() });
  const { user, dialog } = await openCopyEdit();
  await user.click(within(dialog).getByRole("button", { name: "写真1を外す" }));
  await user.click(within(dialog).getByRole("radio", { name: "ダウンロード" }));
  expect(within(dialog).getByText("ダウンロード版には写真を付けられません")).toBeInTheDocument();
  await user.click(within(dialog).getByRole("radio", { name: "パッケージ" }));
  expect(within(dialog).getByRole("group", { name: "写真（0/5）" })).toBeInTheDocument();
});

test("中継役がなくても、写真が残っているダウンロード版には外れる警告を出す", async () => {
  renderWork("w1", { collection: withPhoto() });
  const { user, dialog } = await openCopyEdit();
  await user.click(within(dialog).getByRole("radio", { name: "ダウンロード" }));
  expect(within(dialog).getByText("保存すると写真はすべて外れます")).toBeInTheDocument();
});

test("中継役がないと、写真の欄に理由を出して押せない", async () => {
  renderWork("w1", { collection: withPhoto() });
  const { dialog } = await openCopyEdit();
  expect(
    within(dialog).getByText("中継役のURLが設定されていないので、画像は付けられません"),
  ).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "写真を選ぶ" })).toBeDisabled();
  expect(within(dialog).getByRole("button", { name: "写真1を外す" })).toBeDisabled();
});

test("「もう1本追加」には写真の欄を出さない", async () => {
  renderWork("w1", { relay: fakeSigningRelay() });
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "星のレーサー" });
  await user.click(
    within(section("Nintendo Switch 通常版")).getByRole("button", { name: "もう1本追加" }),
  );
  const dialog = screen.getByRole("dialog", { name: "もう1本追加" });
  expect(within(dialog).queryByText(/^写真/)).toBeNull();
});

// e1 に画像、購入予定にだけある版 e9 にも画像がある作品
function withEditionImages(coverImageKey: string | null): Collection {
  const [w1, ...rest] = sample.works;
  const [e1, e2] = w1!.editions;
  return {
    ...sample,
    works: [
      {
        ...w1!,
        coverImageKey,
        editions: [
          { ...e1!, imageKey: "cover-e1" },
          e2!,
          {
            id: "e9",
            workId: "w1",
            platformId: "ps4",
            editionName: null,
            jan: null,
            imageKey: "cover-e9",
            copies: [],
          },
        ],
      },
      ...rest,
    ],
  };
}

test("版を直すで、今のパッケージ画像を見本に出し、画像なしで保存すると画像を外す", async () => {
  const user = userEvent.setup();
  const relay = fakeSigningRelay();
  const api = renderWork("w1", { collection: withEditionImages("cover-e1"), relay });
  await screen.findByRole("heading", { name: "星のレーサー" });
  await user.click(
    within(section("Nintendo Switch 通常版")).getByRole("button", { name: "版を直す" }),
  );
  const dialog = screen.getByRole("dialog", { name: "版を直す" });
  await waitFor(() =>
    expect(within(dialog).getByRole("img", { name: "パッケージ画像" })).toHaveAttribute(
      "src",
      "https://r2.test/cover-e1",
    ),
  );
  // 購入予定にだけある版 e9 の画像も数えるので、チェックが出る。e1 は代表なので入っている
  expect(within(dialog).getByRole("checkbox", { name: "作品の代表画像にする" })).toBeChecked();
  await user.click(within(dialog).getByRole("button", { name: "画像なし" }));
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  expect(api.updateEdition).toHaveBeenCalledWith(
    "e1",
    { platformId: "sw", editionName: "通常版", jan: "4902370551234" },
    { kind: "set", imageKey: null },
    null,
  );
});

test("代表のチェックを外して保存すると、makeCover に false を渡す", async () => {
  const user = userEvent.setup();
  const api = renderWork("w1", {
    collection: withEditionImages("cover-e1"),
    relay: fakeSigningRelay(),
  });
  await screen.findByRole("heading", { name: "星のレーサー" });
  await user.click(
    within(section("Nintendo Switch 通常版")).getByRole("button", { name: "版を直す" }),
  );
  const dialog = screen.getByRole("dialog", { name: "版を直す" });
  await user.click(within(dialog).getByRole("checkbox", { name: "作品の代表画像にする" }));
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  expect(api.updateEdition).toHaveBeenCalledWith(
    "e1",
    { platformId: "sw", editionName: "通常版", jan: "4902370551234" },
    { kind: "keep" },
    false,
  );
});
