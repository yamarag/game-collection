import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Link, Route, Routes, useLocation } from "react-router";
import { TestRouter } from "@/test/TestRouter";
import type { LookupResponse } from "../../relay/src/api-types";
import { AuthProvider, useAuth } from "@/auth/AuthProvider";
import { NotFoundError, type CollectionApi } from "@/collection/api";
import { CollectionApiProvider } from "@/collection/CollectionApiContext";
import { makeCopy, makeEdition, makeWork, platforms } from "@/collection/testHelpers";
import type { Collection } from "@/collection/types";
import { Toaster } from "@/components/ui/sonner";
import { RelayError, type RelayApi } from "@/relay/client";
import { RelayApiProvider } from "@/relay/RelayApiContext";
import {
  SettingsApiProvider,
  sourcePriorityQuery,
  useSaveSourcePriority,
} from "@/settings/SettingsApiContext";
import type { SourceId } from "@/settings/sources";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";
import { deferred, fakeSettingsApi } from "@/test/settingsProviders";
import RegisterPage from "./RegisterPage";

// カメラの読み取りは偽物にする（wasm を読まない）
vi.mock("@/register/barcodeReader", () => ({
  createBarcodeReader: async () => ({ detect: async () => ["4902370548495"] }),
}));

// jsdom には画像の縮小がないので、縮小は偽物にする
vi.mock("@/images/resize", async (orig) => ({
  ...(await orig<typeof import("@/images/resize")>()),
  prepareImage: async () => ({
    original: new Blob(["o"], { type: "image/jpeg" }),
    thumb: new Blob(["t"], { type: "image/jpeg" }),
  }),
}));

const empty: Collection = { platforms, works: [], consoleModels: [], wishlistEditionIds: [] };

const found: LookupResponse = {
  candidates: [
    {
      source: "yahoo",
      sourceRef: "shop_123",
      title: "星降る丘 -Switch",
      rawTitle: "【新品】星降る丘 -Switch",
      platformName: "Nintendo Switch",
      rawPlatform: null,
      jan: "4902370548495",
      imageUrl: "https://item-shopping.c.yimg.jp/i/a.jpg",
      itemUrl: "https://store.shopping.yahoo.co.jp/x",
    },
  ],
  attempts: [
    { source: "rakuten", status: "empty" },
    { source: "yahoo", status: "found" },
  ],
};

function fakeApi(collection: Collection = empty) {
  return {
    fetchCollection: vi.fn(async () => collection),
    registerSoftware: vi.fn(async () => ({ workId: "w-new", editionId: "e-new" })),
    registerConsole: vi.fn(async () => ({ modelId: "m-new" })),
    addWishlistItem: vi.fn(async () => ({ itemId: "i-new", already: false })),
    registerPurchase: vi.fn(async () => ({ workId: "w1", editionId: "w1-e0" })),
  } as unknown as CollectionApi & {
    fetchCollection: ReturnType<typeof vi.fn>;
    registerSoftware: ReturnType<typeof vi.fn>;
    registerConsole: ReturnType<typeof vi.fn>;
    addWishlistItem: ReturnType<typeof vi.fn>;
    registerPurchase: ReturnType<typeof vi.fn>;
  };
}

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function fakeRelay(lookup: RelayApi["lookup"] = async () => found) {
  return {
    lookup: vi.fn(lookup),
    fetchImage: vi.fn(async () => new Blob(["img"], { type: "image/jpeg" })),
    uploadImage: vi.fn(async () => "key"),
    signImages: vi.fn(async () => ({ expiresAt: "2099-01-01T00:00:00Z", urls: {} })),
    backupStatus: vi.fn(),
  };
}

function renderPage({
  api = fakeApi(),
  relay = fakeRelay() as RelayApi | null,
  settings = fakeSettingsApi(["yahoo", "rakuten", "igdb"]).api,
  entry = "/register",
  purpose = "own",
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
}: {
  api?: ReturnType<typeof fakeApi>;
  relay?: RelayApi | null;
  settings?: ReturnType<typeof fakeSettingsApi>["api"];
  entry?: string;
  purpose?: "own" | "wish";
  queryClient?: QueryClient;
} = {}) {
  const view = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={createFakeClient(fakeSession()).client}>
        <CollectionApiProvider api={api}>
          <SettingsApiProvider api={settings}>
            <RelayApiProvider api={relay}>
              <TestRouter initialEntries={[entry]}>
                <Routes>
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/wishlist/new" element={<RegisterPage purpose={purpose} />} />
                  <Route path="*" element={<p>ほかの画面</p>} />
                </Routes>
                <Where />
                <Link to="/register">メニューの登録</Link>
              </TestRouter>
            </RelayApiProvider>
          </SettingsApiProvider>
        </CollectionApiProvider>
      </AuthProvider>
      <Toaster />
    </QueryClientProvider>,
  );
  return { api, relay, settings, queryClient, view };
}

async function searchJan(text: string) {
  const user = userEvent.setup();
  const input = await screen.findByLabelText("JAN（バーコードの数字）");
  await user.type(input, `${text}{Enter}`);
  return user;
}

test("番号を入れて Enter で、優先順の sources と直した JAN で探す", async () => {
  const { settings, relay } = renderPage();
  await waitFor(() => expect(settings.fetchSourcePriority).toHaveBeenCalled());
  await searchJan("４９０２３７０５４８４９５");
  await waitFor(() =>
    expect(relay!.lookup).toHaveBeenCalledWith({
      jan: "4902370548495",
      sources: ["yahoo", "rakuten", "igdb"],
    }),
  );
});

test("取得元の順を読み込む前に探したら、読み込んでからその順で探す", async () => {
  const settings = fakeSettingsApi().api;
  let resolve: (v: SourceId[]) => void = () => {};
  settings.fetchSourcePriority.mockImplementation(() => new Promise((r) => (resolve = r)));
  const { relay } = renderPage({ settings });
  await searchJan("4902370548495");
  expect(relay!.lookup).not.toHaveBeenCalled();
  resolve(["igdb", "yahoo", "rakuten"]);
  await waitFor(() =>
    expect(relay!.lookup).toHaveBeenCalledWith({
      jan: "4902370548495",
      sources: ["igdb", "yahoo", "rakuten"],
    }),
  );
});

test("取得元の順を読めなければ、既定の順で探す", async () => {
  const settings = fakeSettingsApi(["igdb", "yahoo", "rakuten"]).api;
  settings.fetchSourcePriority.mockRejectedValue(new Error("network"));
  const { relay } = renderPage({ settings });
  await searchJan("4902370548495");
  await waitFor(() =>
    expect(relay!.lookup).toHaveBeenCalledWith({
      jan: "4902370548495",
      sources: ["rakuten", "yahoo", "igdb"],
    }),
  );
});

test("設定画面で変えた順は、登録画面を開き直すとすぐ効く", async () => {
  const { api: settings, state } = fakeSettingsApi(["yahoo", "rakuten", "igdb"]);
  const first = renderPage({ settings });
  await waitFor(() => expect(settings.fetchSourcePriority).toHaveBeenCalledTimes(1));
  first.view.unmount();
  // 設定画面で並べ替えて保存した
  state.sourcePriority = ["igdb", "rakuten", "yahoo"];
  const { relay } = renderPage({ settings, queryClient: first.queryClient });
  await waitFor(() => expect(settings.fetchSourcePriority).toHaveBeenCalledTimes(2));
  await searchJan("4902370548495");
  await waitFor(() =>
    expect(relay!.lookup).toHaveBeenCalledWith({
      jan: "4902370548495",
      sources: ["igdb", "rakuten", "yahoo"],
    }),
  );
});

// 設定画面の「下へ」などと同じ保存を、別の画面（同じ QueryClient）から始める
function startSave(
  queryClient: QueryClient,
  settings: ReturnType<typeof fakeSettingsApi>["api"],
  order: SourceId[],
) {
  function Saver() {
    const save = useSaveSourcePriority();
    const { session } = useAuth();
    // 設定画面と同じく、ログインの状態を読み終えてから保存する
    useEffect(() => {
      if (session) save.mutate(order);
    }, [session]); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
  }
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={createFakeClient(fakeSession()).client}>
        <SettingsApiProvider api={settings}>
          <Saver />
        </SettingsApiProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

test("設定画面の保存が終わる前に開いても、並べ替えた順で探す", async () => {
  const { api: settings, state } = fakeSettingsApi(["yahoo", "rakuten", "igdb"]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // 設定画面で読み込んでから並べ替え、保存がまだ終わっていない
  await queryClient.fetchQuery(sourcePriorityQuery(settings, "user-1"));
  const save = deferred();
  settings.saveSourcePriority.mockImplementation(async (order: SourceId[]) => {
    await save.promise;
    state.sourcePriority = [...order];
  });
  const saver = startSave(queryClient, settings, ["igdb", "rakuten", "yahoo"]);
  await waitFor(() => expect(settings.saveSourcePriority).toHaveBeenCalled());
  saver.unmount();

  const { relay } = renderPage({ settings, queryClient });
  await searchJan("4902370548495");
  await waitFor(() =>
    expect(relay!.lookup).toHaveBeenCalledWith({
      jan: "4902370548495",
      sources: ["igdb", "rakuten", "yahoo"],
    }),
  );
  // 保存前の順を読み直して、並べ替えた順を上書きしない
  expect(settings.fetchSourcePriority).toHaveBeenCalledTimes(1);

  // 保存が終わったら読み直す
  save.resolve();
  await waitFor(() => expect(settings.fetchSourcePriority).toHaveBeenCalledTimes(2));
  expect(queryClient.getQueryData(sourcePriorityQuery(settings, "user-1").queryKey)).toEqual([
    "igdb",
    "rakuten",
    "yahoo",
  ]);
});

test("JAN の桁が違うと探さずに理由を出す", async () => {
  const { relay } = renderPage();
  await searchJan("12345");
  expect(screen.getByText("JANは8桁か13桁の数字で入れてください")).toBeInTheDocument();
  expect(relay!.lookup).not.toHaveBeenCalled();
});

test("候補と、取得元ごとの結果と、クレジットを出す", async () => {
  renderPage();
  await searchJan("4902370548495");
  const list = await screen.findByRole("list", { name: "候補" });
  expect(within(list).getByText("星降る丘 -Switch")).toBeInTheDocument();
  expect(within(list).getByText(/Yahoo!/)).toBeInTheDocument();
  // 画像はタイトルの隣の飾りなので alt は空。取得元へ参照元を送らない
  expect(list.querySelector("img")).toHaveAttribute("referrerpolicy", "no-referrer");
  expect(screen.getByText("楽天：見つかりませんでした")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Webサービス by Yahoo! JAPAN" })).toHaveAttribute(
    "href",
    "https://developer.yahoo.co.jp/sitemap/",
  );
  expect(screen.getByRole("link", { name: "Supported by Rakuten Developers" })).toBeInTheDocument();
});

test("他の取得元で探すと、その取得元だけで探し直す。JAN では IGDB を押せない", async () => {
  const { relay } = renderPage();
  const user = await searchJan("4902370548495");
  const others = await screen.findByRole("group", { name: "他の取得元で探す" });
  expect(within(others).getByRole("button", { name: "IGDB" })).toBeDisabled();
  await user.click(within(others).getByRole("button", { name: "楽天" }));
  await waitFor(() =>
    expect(relay!.lookup).toHaveBeenLastCalledWith({ jan: "4902370548495", sources: ["rakuten"] }),
  );
});

test("タイトルと機種で探す", async () => {
  const { relay } = renderPage();
  const user = userEvent.setup();
  await user.click(await screen.findByRole("radio", { name: "タイトル" }));
  await user.type(screen.getByLabelText("タイトル"), "星降る丘");
  await user.click(screen.getByRole("combobox", { name: "機種（任意）" }));
  await user.click(await screen.findByRole("option", { name: "Nintendo Switch" }));
  await user.click(screen.getByRole("button", { name: "探す" }));
  await waitFor(() =>
    expect(relay!.lookup).toHaveBeenCalledWith({
      title: "星降る丘",
      platform: "Nintendo Switch",
      sources: ["yahoo", "rakuten", "igdb"],
    }),
  );
});

test("中継役がないと手入力だけを出し、理由を出す", async () => {
  renderPage({ relay: null });
  expect(
    await screen.findByText(
      "中継役のURL（VITE_RELAY_URL）が設定されていないので、取得元で探せません",
    ),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("JAN（バーコードの数字）")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "手入力で登録する" }));
  expect(await screen.findByRole("heading", { name: "登録する内容" })).toBeInTheDocument();
});

test("中継役が 503 を返したらメッセージを出し、手入力にできる", async () => {
  renderPage({
    relay: fakeRelay(async () => {
      throw new RelayError("auth_unavailable", "ログインを確かめられませんでした", 503);
    }),
  });
  const user = await searchJan("4902370548495");
  expect(await screen.findByRole("alert")).toHaveTextContent("ログインを確かめられませんでした");
  await user.click(screen.getByRole("button", { name: "手入力にする" }));
  expect(await screen.findByRole("heading", { name: "登録する内容" })).toBeInTheDocument();
});

test("候補から手入力にすると、探した JAN を入れておく", async () => {
  renderPage({ relay: fakeRelay(async () => ({ candidates: [], attempts: [] })) });
  const user = await searchJan("4902370548495");
  await user.click(await screen.findByRole("button", { name: "手入力にする" }));
  expect(await screen.findByLabelText("JAN")).toHaveValue("4902370548495");
});

test("タイトルで探してから手入力にすると、タイトルと機種を入れておく", async () => {
  renderPage({ relay: fakeRelay(async () => ({ candidates: [], attempts: [] })) });
  const user = userEvent.setup();
  await user.click(await screen.findByRole("radio", { name: "タイトル" }));
  await user.type(screen.getByLabelText("タイトル"), "星降る丘");
  await user.click(screen.getByRole("combobox", { name: "機種（任意）" }));
  await user.click(await screen.findByRole("option", { name: "Nintendo Switch" }));
  await user.click(screen.getByRole("button", { name: "探す" }));
  await user.click(await screen.findByRole("button", { name: "手入力にする" }));
  expect(await screen.findByLabelText("タイトル")).toHaveValue("星降る丘");
  expect(screen.getByRole("combobox", { name: "機種" })).toHaveTextContent("Nintendo Switch");
  expect(screen.getByLabelText("JAN")).toHaveValue("");
});

test("候補から戻ると探す段に戻る", async () => {
  renderPage();
  const user = await searchJan("4902370548495");
  await screen.findByRole("list", { name: "候補" });
  await user.click(screen.getByRole("button", { name: "探し直す" }));
  expect(await screen.findByLabelText("JAN（バーコードの数字）")).toBeInTheDocument();
});

async function registerFirstCandidate(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "これを登録" }));
  await user.click(await screen.findByRole("radio", { name: "4 良い" }));
  await user.click(screen.getByRole("button", { name: "保存" }));
}

test("保存すると番号の欄に戻り、入力は空になる", async () => {
  const { api } = renderPage();
  const user = await searchJan("4902370548495");
  await registerFirstCandidate(user);
  expect(await screen.findByLabelText("JAN（バーコードの数字）")).toHaveValue("");
  expect(api.registerSoftware).toHaveBeenCalledTimes(1);
  expect(await screen.findByText("登録しました")).toBeInTheDocument();
  // 次の登録の候補のために、持っているものを読み直している
  expect(api.fetchCollection).toHaveBeenCalledTimes(2);
});

test("保存の後の読み直しに失敗したら注意を出し、読み直せたら消す", async () => {
  const api = fakeApi();
  api.fetchCollection
    .mockResolvedValueOnce(empty)
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValue(empty);
  renderPage({ api });
  const user = await searchJan("4902370548495");
  await registerFirstCandidate(user);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(
    "持っているものを読み直せませんでした。このまま同じものを登録すると、2本目として追加できず別の作品になることがあります",
  );
  // 次の登録には進める
  expect(screen.getByLabelText("JAN（バーコードの数字）")).toBeInTheDocument();
  await user.click(within(alert).getByRole("button", { name: "もう一度読み込む" }));
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  expect(api.fetchCollection).toHaveBeenCalledTimes(3);
});

test("保存の後の読み直しがオフラインで止まっている間も注意を出し、つながって読み直せたら消す", async () => {
  const { api } = renderPage();
  const user = await searchJan("4902370548495");
  await user.click(await screen.findByRole("button", { name: "これを登録" }));
  await user.click(await screen.findByRole("radio", { name: "4 良い" }));
  onlineManager.setOnline(false);
  try {
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "持っているものを読み直せませんでした",
    );
    expect(api.fetchCollection).toHaveBeenCalledTimes(1);
  } finally {
    act(() => onlineManager.setOnline(true));
  }
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  expect(api.fetchCollection).toHaveBeenCalledTimes(2);
});

test("購入予定の追加では、読み直しに失敗したら購入予定に合った注意を出す", async () => {
  const api = fakeApi();
  api.fetchCollection.mockResolvedValueOnce(empty).mockRejectedValue(new Error("network"));
  const { queryClient } = renderPage({ api, entry: "/wishlist/new", purpose: "wish" });
  expect(await screen.findByRole("heading", { name: "購入予定に追加" })).toBeInTheDocument();
  await waitFor(() => expect(api.fetchCollection).toHaveBeenCalledTimes(1));
  await act(() => queryClient.invalidateQueries({ queryKey: ["collection"] }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "持っているものを読み直せませんでした。このまま追加すると、すでにある版が候補に出ないことがあります",
  );
});

test("同じ JAN を続けて登録すると、2本目では1本目の版への追加が候補に出る", async () => {
  const api = fakeApi();
  const registered: Collection = {
    ...empty,
    works: [
      makeWork({
        id: "w-new",
        title: "星降る丘",
        createdAt: "2026-12-04T00:00:00Z",
        editions: [
          makeEdition({
            id: "e-new",
            workId: "w-new",
            platformId: "sw",
            jan: "4902370548495",
            copies: [
              makeCopy({
                id: "c1",
                editionId: "e-new",
                condition: 4,
                hasBox: false,
                createdAt: "2026-12-04T00:00:00Z",
              }),
            ],
          }),
        ],
      }),
    ],
  };
  api.fetchCollection.mockResolvedValueOnce(empty).mockResolvedValue(registered);
  renderPage({ api });
  const user = await searchJan("4902370548495");
  await registerFirstCandidate(user);
  await user.type(await screen.findByLabelText("JAN（バーコードの数字）"), "4902370548495{Enter}");
  await user.click(await screen.findByRole("button", { name: "これを登録" }));
  expect(
    await screen.findByRole("radio", { name: "「星降る丘」Nintendo Switchに2本目として追加" }),
  ).toBeInTheDocument();
});

describe("カメラ", () => {
  beforeEach(() => {
    HTMLMediaElement.prototype.play = vi.fn(async () => {});
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: vi.fn() }] })) },
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, "mediaDevices");
  });

  test("カメラで読めた JAN で探す", async () => {
    const { relay } = renderPage();
    await userEvent.click(await screen.findByRole("radio", { name: "カメラ" }));
    await waitFor(
      () =>
        expect(relay!.lookup).toHaveBeenCalledWith(
          expect.objectContaining({ jan: "4902370548495" }),
        ),
      { timeout: 2000 },
    );
  });
});

describe("検索からの引き継ぎと購入予定の追加", () => {
  test("?jan= で開くと、その JAN で取得元に問い合わせる", async () => {
    const { relay } = renderPage({ entry: "/register?jan=4902370548495" });
    await waitFor(() =>
      expect(relay!.lookup).toHaveBeenCalledWith({
        jan: "4902370548495",
        sources: ["yahoo", "rakuten", "igdb"],
      }),
    );
    expect(relay!.lookup).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: "これを登録" })).toBeInTheDocument();
  });

  test("?title= で開くと、そのタイトルで取得元に問い合わせる", async () => {
    const { relay } = renderPage({ entry: `/register?title=${encodeURIComponent("星降る丘")}` });
    await waitFor(() =>
      expect(relay!.lookup).toHaveBeenCalledWith(expect.objectContaining({ title: "星降る丘" })),
    );
  });

  test("中継役がなく ?title= で開くと、タイトルを入れた手入力の段になる", async () => {
    renderPage({ relay: null, entry: `/register?title=${encodeURIComponent("星降る丘")}` });
    expect(await screen.findByLabelText("タイトル")).toHaveValue("星降る丘");
  });

  test("中継役がなく ?jan= で開くと、JAN は最初の入力の段にだけ入る", async () => {
    const { api } = renderPage({ relay: null, entry: "/register?jan=4902370548495" });
    const user = userEvent.setup();
    expect(await screen.findByLabelText("JAN")).toHaveValue("4902370548495");
    await user.type(screen.getByLabelText("タイトル"), "星降る丘");
    await user.click(screen.getByRole("combobox", { name: "機種" }));
    await user.click(await screen.findByRole("option", { name: "Nintendo Switch" }));
    await user.click(screen.getByRole("radio", { name: "4 良い" }));
    await user.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(api.registerSoftware).toHaveBeenCalled());
    await user.click(await screen.findByRole("button", { name: "手入力で登録する" }));
    expect(await screen.findByLabelText("JAN")).toHaveValue("");
  });

  test("中継役がなく ?title= で開いても、戻ってから手入力にするとタイトルは入らない", async () => {
    renderPage({ relay: null, entry: `/register?title=${encodeURIComponent("星降る丘")}` });
    const user = userEvent.setup();
    expect(await screen.findByLabelText("タイトル")).toHaveValue("星降る丘");
    await user.click(screen.getByRole("button", { name: "戻る" }));
    await user.click(await screen.findByRole("button", { name: "手入力で登録する" }));
    expect(await screen.findByLabelText("タイトル")).toHaveValue("");
  });

  test("purpose=wish では ?wishlist= を読まず、購入予定の追加の画面になる", async () => {
    const wishedApi = fakeApi({
      ...empty,
      wishlist: [{ id: "i1", editionId: "e1", memo: "", createdAt: "2026-02-01T00:00:00Z" }],
    });
    renderPage({
      api: wishedApi,
      relay: null,
      entry: "/wishlist/new?wishlist=i1",
      purpose: "wish",
    });
    expect(await screen.findByRole("heading", { name: "購入予定に追加" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "手入力で追加する" })).toBeInTheDocument();
    expect(screen.queryByText(/購入予定が見つかりません/)).not.toBeInTheDocument();
  });

  test("purpose=wish では購入予定の入力の段になり、保存すると /wishlist へ進む", async () => {
    const { api } = renderPage({ entry: "/wishlist/new?jan=4902370548495", purpose: "wish" });
    expect(await screen.findByRole("heading", { name: "購入予定に追加" })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "これを追加" }));
    await userEvent.click(await screen.findByRole("button", { name: "購入予定に追加" }));
    await waitFor(() => expect(api.addWishlistItem).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/wishlist$/));
  });
});

describe("「買った」から登録", () => {
  const wished: Collection = {
    platforms,
    works: [
      makeWork({
        id: "w1",
        title: "星降る丘",
        editions: [makeEdition({ id: "w1-e0", workId: "w1", platformId: "sw" })],
      }),
    ],
    consoleModels: [],
    wishlistEditionIds: ["w1-e0"],
    wishlist: [{ id: "i1", editionId: "w1-e0", memo: "", createdAt: "2026-02-01T00:00:00Z" }],
  };

  test("?wishlist= で開くと入力の段になり、保存すると registerPurchase を呼んで /wishlist へ進む", async () => {
    const { api } = renderPage({ api: fakeApi(wished), entry: "/register?wishlist=i1" });
    const option = await screen.findByRole("radio", {
      name: "「星降る丘」Nintendo Switch（購入予定にある版）として登録",
    });
    expect(option).toBeChecked();
    await userEvent.click(screen.getByRole("radio", { name: "4 良い" }));
    await userEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() =>
      expect(api.registerPurchase).toHaveBeenCalledWith(
        "i1",
        expect.objectContaining({ target: { kind: "edition", editionId: "w1-e0" } }),
      ),
    );
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/wishlist$/));
    expect(
      (await screen.findAllByText("登録しました。購入予定から外しました")).length,
    ).toBeGreaterThan(0);
  });

  test("保存せずにメニューの登録へ移ると、ふつうの登録に戻り、購入予定から外さない", async () => {
    const { api } = renderPage({ api: fakeApi(wished), entry: "/register?wishlist=i1" });
    await screen.findByRole("radio", {
      name: "「星降る丘」Nintendo Switch（購入予定にある版）として登録",
    });
    await userEvent.click(screen.getByRole("link", { name: "メニューの登録" }));
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/register$/);
    expect(await screen.findByLabelText("JAN（バーコードの数字）")).toBeInTheDocument();
    expect(
      screen.queryByRole("radio", {
        name: "「星降る丘」Nintendo Switch（購入予定にある版）として登録",
      }),
    ).not.toBeInTheDocument();
    expect(api.registerPurchase).not.toHaveBeenCalled();
  });

  test("購入予定が消されていたら理由を出す", async () => {
    renderPage({ api: fakeApi(wished), entry: "/register?wishlist=gone" });
    expect(
      await screen.findByText("購入予定が見つかりません。ほかの画面で消された可能性があります。"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "購入予定に戻る" })).toHaveAttribute(
      "href",
      "/wishlist",
    );
  });

  test("購入予定の行はあっても版が読めていなければ、見つからない旨を出し、ふつうの登録にしない", async () => {
    // 作品と購入予定を別々に読むので、ほかの端末が足した直後にまれに起こる
    const api = fakeApi({
      ...wished,
      wishlist: [{ id: "i2", editionId: "e-later", memo: "", createdAt: "2026-02-02T00:00:00Z" }],
    });
    renderPage({ api, entry: "/register?wishlist=i2" });
    expect(
      await screen.findByText("購入予定が見つかりません。ほかの画面で消された可能性があります。"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "種類" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "保存" })).not.toBeInTheDocument();
  });

  test("registerPurchase が失敗したら、入力を残して理由を出す", async () => {
    const api = fakeApi(wished);
    api.registerPurchase.mockRejectedValue(new Error("保存できませんでした：timeout"));
    renderPage({ api, entry: "/register?wishlist=i1" });
    await userEvent.click(await screen.findByRole("radio", { name: "4 良い" }));
    await userEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("保存できませんでした：timeout");
    expect(screen.getByRole("radio", { name: "4 良い" })).toBeChecked();
  });

  test("registerPurchase が見つからないで失敗したら、読み直して購入予定に戻れるようにする", async () => {
    const api = fakeApi(wished);
    api.registerPurchase.mockRejectedValue(new NotFoundError());
    renderPage({ api, entry: "/register?wishlist=i1" });
    await userEvent.click(await screen.findByRole("radio", { name: "4 良い" }));
    const loads = api.fetchCollection.mock.calls.length;
    await userEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(
      await screen.findByText("購入予定が見つかりません。ほかの画面で消された可能性があります。"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "購入予定に戻る" })).toHaveAttribute(
      "href",
      "/wishlist",
    );
    await waitFor(() => expect(api.fetchCollection.mock.calls.length).toBeGreaterThan(loads));
  });
});
