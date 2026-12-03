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
    ...overrides,
  } as unknown as CollectionApi;
}

function renderWork(
  workId: string,
  { api = fakeApi(), listSearch }: { api?: CollectionApi; listSearch?: string } = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(["collection", "user-1"], sample);
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={createFakeClient(fakeSession()).client}>
        <CollectionApiProvider api={api}>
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
  expect(api.updateCopy).toHaveBeenCalledWith("c1", { format: "download", memo: "初回特典つき" });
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
