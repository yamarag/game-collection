import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Candidate } from "../../../relay/src/api-types";
import type { CollectionApi } from "@/collection/api";
import { CollectionApiProvider } from "@/collection/CollectionApiContext";
import { collection, work } from "@/collection/testHelpers";
import type { Collection, Work } from "@/collection/types";
import { Toaster } from "@/components/ui/sonner";
import type { LookupRequest, RelayApi } from "@/relay/client";
import { RelayApiProvider } from "@/relay/RelayApiContext";
import { FormStep } from "./FormStep";

const candidate: Candidate = {
  source: "yahoo",
  sourceRef: "shop_123",
  title: "星降る丘 -Switch",
  rawTitle: "【新品】星降る丘 -Switch",
  platformName: "Nintendo Switch",
  rawPlatform: null,
  jan: "4902370548495",
  imageUrl: "https://item-shopping.c.yimg.jp/i/a.jpg",
  itemUrl: null,
};

function fakeApi() {
  return {
    registerPurchase: vi.fn(async () => ({ workId: "w-new", editionId: "e-new" })),
    registerSoftware: vi.fn(async () => ({ workId: "w-new", editionId: "e-new" })),
    registerConsole: vi.fn(async () => ({ modelId: "m-new" })),
  };
}

function fakeRelay() {
  return {
    lookup: vi.fn(),
    fetchImage: vi.fn(async () => new Blob(["img"], { type: "image/jpeg" })),
    uploadImage: vi.fn(async () => "key"),
    signImages: vi.fn(),
    backupStatus: vi.fn(),
  } satisfies RelayApi;
}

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

function renderForm({
  data = collection([]),
  cand = candidate as Candidate | null,
  searched = null,
  api = fakeApi(),
  relay = fakeRelay() as RelayApi | null,
  onSaved = vi.fn(),
  purchase,
}: {
  data?: Collection;
  cand?: Candidate | null;
  searched?: LookupRequest | null;
  api?: ReturnType<typeof fakeApi>;
  relay?: RelayApi | null;
  onSaved?: () => void;
  purchase?: { itemId: string; editionId: string };
} = {}) {
  render(
    <CollectionApiProvider api={api as unknown as CollectionApi}>
      <RelayApiProvider api={relay}>
        <FormStep
          candidate={cand}
          searched={searched}
          collection={data}
          onSaved={onSaved}
          onBack={() => {}}
          purchase={purchase}
        />
        <Toaster />
      </RelayApiProvider>
    </CollectionApiProvider>,
  );
  return { api, relay, onSaved, user: userEvent.setup() };
}

// 1つ目の版の JAN を候補と同じにする
const withJan = (w: Work): Work => ({
  ...w,
  editions: w.editions.map((e, i) => (i === 0 ? { ...e, jan: candidate.jan } : e)),
});

const save = () => screen.getByRole("button", { name: "保存" });

test("候補のタイトルから機種の語を除き、機種マスターの機種を選んでおく", async () => {
  renderForm();
  expect(screen.getByLabelText("タイトル")).toHaveValue("星降る丘");
  expect(screen.getByRole("combobox", { name: "機種" })).toHaveTextContent("Nintendo Switch");
  expect(screen.getByLabelText("JAN")).toHaveValue("4902370548495");
  expect(screen.getByRole("img", { name: "パッケージ画像" })).toHaveAttribute(
    "src",
    candidate.imageUrl,
  );
});

test("状態を選んで保存すると、新しい作品として登録して知らせる", async () => {
  const { api, relay, onSaved, user } = renderForm();
  expect(save()).toBeDisabled();
  await user.click(screen.getByRole("radio", { name: "4 良い" }));
  await user.click(save());
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(relay?.fetchImage).toHaveBeenCalledWith(candidate.imageUrl);
  expect(api.registerSoftware).toHaveBeenCalledWith({
    target: {
      kind: "new",
      title: "星降る丘",
      edition: {
        platformId: "sw",
        editionName: null,
        jan: "4902370548495",
        imageKey: "key",
        source: "yahoo",
        sourceRef: "shop_123",
      },
    },
    copy: { format: "package", condition: 4, hasBox: false, hasManual: false, memo: "" },
    photoKeys: [],
  });
  expect(await screen.findByText("登録しました")).toBeInTheDocument();
});

test("同じ JAN の版があると登録先を選ぶまで保存できず、選ぶと既存の版に追加する", async () => {
  const { api, user } = renderForm({
    data: collection([withJan(work("w1", "星降る丘", [{ pf: "sw", copies: 1 }]))]),
  });
  const targets = screen.getByRole("group", { name: "登録先" });
  expect(
    within(targets)
      .getAllByRole("radio")
      .map((r) => r.closest("label")?.textContent),
  ).toEqual(["「星降る丘」Nintendo Switchに2本目として追加", "新しい作品として登録"]);
  await user.click(screen.getByRole("radio", { name: "4 良い" }));
  expect(save()).toBeDisabled();
  await user.click(
    screen.getByRole("radio", { name: "「星降る丘」Nintendo Switchに2本目として追加" }),
  );
  // 既存の版に足すので、作品と版の欄は出さない
  expect(screen.queryByLabelText("タイトル")).not.toBeInTheDocument();
  await user.click(save());
  await waitFor(() => expect(api.registerSoftware).toHaveBeenCalled());
  expect(api.registerSoftware.mock.calls[0]).toMatchObject([
    { target: { kind: "edition", editionId: "w1-e0" }, photoKeys: [] },
  ]);
});

test("購入予定にだけある版は、その版として登録する文言にする", async () => {
  const wished = withJan(work("w1", "星降る丘", [{ pf: "sw", copies: 0 }]));
  renderForm({ data: { ...collection([wished]), wishlistEditionIds: ["w1-e0"] } });
  expect(
    screen.getByRole("radio", {
      name: "「星降る丘」Nintendo Switch（購入予定にある版）として登録",
    }),
  ).toBeInTheDocument();
});

test("似たタイトルの作品があれば、別の版として追加できる", async () => {
  const { api, user } = renderForm({
    data: collection([work("w2", "星降る丘", [{ pf: "ps4", copies: 1 }])]),
  });
  await user.click(screen.getByRole("radio", { name: "「星降る丘」の別の版として追加" }));
  await user.click(screen.getByRole("radio", { name: "4 良い" }));
  await user.click(save());
  await waitFor(() => expect(api.registerSoftware).toHaveBeenCalled());
  expect(api.registerSoftware.mock.calls[0]).toMatchObject([
    { target: { kind: "work", workId: "w2", edition: { platformId: "sw", imageKey: "key" } } },
  ]);
});

test("機種がマスターにないと未選択で、選ぶまで保存できない", async () => {
  const { user } = renderForm({
    cand: { ...candidate, title: "星降る丘", platformName: "PlayStation 5", rawPlatform: "PS5" },
  });
  const platform = screen.getByRole("combobox", { name: "機種" });
  expect(platform).toHaveTextContent("機種を選んでください");
  await user.click(screen.getByRole("radio", { name: "4 良い" }));
  expect(save()).toBeDisabled();
  await user.click(platform);
  await user.click(await screen.findByRole("option", { name: "PlayStation 4" }));
  expect(save()).toBeEnabled();
});

describe("保存を押せない理由", () => {
  const missing = () => screen.queryByText(/^足りないもの：/);

  test("手入力では、足りないものを画面の順に1行で出し、保存ボタンの説明にする", async () => {
    const { user } = renderForm({ cand: null });
    expect(missing()).toHaveTextContent("足りないもの：タイトル・機種・状態");
    expect(save()).toHaveAccessibleDescription("足りないもの：タイトル・機種・状態");
    await user.type(screen.getByLabelText("タイトル"), "星降る丘");
    expect(missing()).toHaveTextContent("足りないもの：機種・状態");
    await user.click(screen.getByRole("combobox", { name: "機種" }));
    await user.click(await screen.findByRole("option", { name: "PlayStation 4" }));
    expect(missing()).toHaveTextContent("足りないもの：状態");
    await user.click(screen.getByRole("radio", { name: "4 良い" }));
    expect(missing()).not.toBeInTheDocument();
    expect(save()).toBeEnabled();
  });

  test("JAN の形が違えば「正しい JAN」を出す", async () => {
    const { user } = renderForm();
    await user.click(screen.getByRole("radio", { name: "4 良い" }));
    await user.clear(screen.getByLabelText("JAN"));
    await user.type(screen.getByLabelText("JAN"), "123");
    expect(missing()).toHaveTextContent("足りないもの：正しいJAN");
  });

  test("登録先を選んでいなければ「登録先」を出す", async () => {
    renderForm({
      data: collection([withJan(work("w1", "星降る丘", [{ pf: "sw", copies: 1 }]))]),
    });
    expect(missing()).toHaveTextContent("足りないもの：登録先・状態");
  });

  test("ゲーム機では、1台の状態が足りないと出す", async () => {
    const { user } = renderForm();
    await user.click(screen.getByRole("radio", { name: "ゲーム機" }));
    expect(missing()).toHaveTextContent("足りないもの：状態");
    await user.click(screen.getByRole("radio", { name: "5 新品同様" }));
    expect(missing()).not.toBeInTheDocument();
  });
});

test("写真は5枚まで、ダウンロードでは付けられない", async () => {
  const { user } = renderForm();
  const files = Array.from(
    { length: 6 },
    (_, i) => new File([`p${i}`], `p${i}.jpg`, { type: "image/jpeg" }),
  );
  await user.upload(screen.getByLabelText("写真を選ぶ"), files);
  expect(screen.getAllByRole("button", { name: /^写真\d+を外す$/ })).toHaveLength(5);
  expect(screen.getByText("写真は5枚までです")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "写真1を外す" }));
  expect(screen.getAllByRole("button", { name: /^写真\d+を外す$/ })).toHaveLength(4);

  await user.click(screen.getByRole("radio", { name: "ダウンロード" }));
  expect(screen.getByText("ダウンロード版には写真を付けられません")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "写真を選ぶ" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "撮影する" })).toBeDisabled();
});

test("写真を付けて保存すると、写真を保存してから登録する", async () => {
  const { api, relay, user } = renderForm();
  await user.upload(screen.getByLabelText("写真を選ぶ"), [
    new File(["p"], "p.jpg", { type: "image/jpeg" }),
  ]);
  await user.click(screen.getByRole("radio", { name: "4 良い" }));
  await user.click(save());
  await waitFor(() => expect(api.registerSoftware).toHaveBeenCalled());
  expect(relay?.uploadImage).toHaveBeenCalledTimes(2);
  expect(api.registerSoftware.mock.calls[0]).toMatchObject([{ photoKeys: ["key"] }]);
});

test("保存に失敗したら入力を残して理由を出す", async () => {
  const api = fakeApi();
  api.registerSoftware.mockRejectedValueOnce(new Error("保存できませんでした：timeout"));
  const { onSaved, user } = renderForm({ api });
  await user.click(screen.getByRole("radio", { name: "4 良い" }));
  await user.click(save());
  expect(await screen.findByRole("alert")).toHaveTextContent("保存できませんでした：timeout");
  expect(onSaved).not.toHaveBeenCalled();
  expect(screen.getByLabelText("タイトル")).toHaveValue("星降る丘");
  expect(save()).toBeEnabled();
});

test("中継役がないと画像と写真の欄を押せない", async () => {
  renderForm({ relay: null, cand: null });
  expect(
    screen.getByText("中継役のURLが設定されていないので、画像は付けられません"),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "ファイルを選ぶ" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "写真を選ぶ" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "撮影する" })).toBeDisabled();
});

test("ゲーム機に切り替えると、機種の情報と1台の欄で登録する", async () => {
  const { api, user } = renderForm({
    cand: {
      ...candidate,
      title: "Nintendo Switch（有機ELモデル） ホワイト",
      jan: "4902370548501",
    },
  });
  await user.click(screen.getByRole("radio", { name: "ゲーム機" }));
  expect(screen.getByLabelText("色・エディション")).toHaveValue("（有機ELモデル） ホワイト");
  await user.type(screen.getByLabelText("型番"), "HEG-S-KAAAA");
  await user.click(screen.getByRole("radio", { name: "5 新品同様" }));
  await user.click(screen.getByRole("button", { name: "付属品あり" }));
  await user.click(save());
  await waitFor(() => expect(api.registerConsole).toHaveBeenCalled());
  expect(api.registerConsole.mock.calls[0]).toMatchObject([
    {
      target: {
        kind: "new",
        model: {
          platformId: "sw",
          modelNumber: "HEG-S-KAAAA",
          colorEdition: "（有機ELモデル） ホワイト",
          jan: "4902370548501",
          imageKey: "key",
        },
      },
      unit: { condition: 5, hasAccessories: true },
    },
  ]);
});

test("候補に JAN がなければ、探した JAN を入れておく", () => {
  renderForm({ cand: { ...candidate, jan: null }, searched: { jan: "4902370548495" } });
  expect(screen.getByLabelText("JAN")).toHaveValue("4902370548495");
});

test("登録先の候補が変わったら、前の選択を外して選び直してもらう", async () => {
  const other = withJan(work("w2", "別の作品", [{ pf: "sw", copies: 1 }]));
  const { user } = renderForm({
    cand: { ...candidate, jan: null },
    data: collection([work("w1", "星降る丘", [{ pf: "ps4", copies: 1 }]), other]),
  });
  await user.click(screen.getByRole("radio", { name: "新しい作品として登録" }));
  await user.click(screen.getByRole("radio", { name: "4 良い" }));
  expect(save()).toBeEnabled();
  await user.type(screen.getByLabelText("JAN"), "4902370548495");
  expect(
    screen.getByRole("radio", { name: "「別の作品」Nintendo Switchに2本目として追加" }),
  ).not.toBeChecked();
  expect(screen.getByRole("radio", { name: "新しい作品として登録" })).not.toBeChecked();
  expect(save()).toBeDisabled();
});

test("候補から来たときは取得元のクレジットを出す", () => {
  renderForm();
  expect(screen.getByRole("link", { name: "Webサービス by Yahoo! JAPAN" })).toBeInTheDocument();
});

test("手入力では取得元のクレジットを出さない", () => {
  renderForm({ cand: null });
  expect(
    screen.queryByRole("link", { name: "Webサービス by Yahoo! JAPAN" }),
  ).not.toBeInTheDocument();
});

test("登録先の候補は、作品と版の欄の後に出す（入力中に欄が動かない）", () => {
  renderForm({ data: collection([work("w2", "星降る丘", [{ pf: "ps4", copies: 1 }])]) });
  const title = screen.getByLabelText("タイトル");
  const targets = screen.getByRole("group", { name: "登録先" });
  expect(title.compareDocumentPosition(targets) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("purchase では購入予定の版を選んだ状態で、別の版も選べ、新しい作品は出さない", async () => {
  const data = collection([work("w1", "星降る丘", [{ pf: "ps4", copies: 0 }])]);
  data.wishlistEditionIds = ["w1-e0"];
  const { api, user } = renderForm({
    data,
    cand: null,
    purchase: { itemId: "i1", editionId: "w1-e0" },
  });
  expect(screen.queryByRole("radio", { name: "ゲーム機" })).not.toBeInTheDocument();
  expect(screen.queryByRole("radio", { name: "新しい作品として登録" })).not.toBeInTheDocument();
  expect(
    screen.getByRole("radio", { name: "「星降る丘」PlayStation 4（購入予定にある版）として登録" }),
  ).toBeChecked();
  await user.click(screen.getByRole("radio", { name: "4 良い" }));
  await user.click(save());
  await waitFor(() =>
    expect(api.registerPurchase).toHaveBeenCalledWith(
      "i1",
      expect.objectContaining({ target: { kind: "edition", editionId: "w1-e0" } }),
    ),
  );
  expect(api.registerSoftware).not.toHaveBeenCalled();
});

test("purchase で別の版を選ぶと、購入予定の版の機種を初期値にする", async () => {
  const data = collection([work("w1", "星降る丘", [{ pf: "ps4", copies: 0 }])]);
  data.wishlistEditionIds = ["w1-e0"];
  const { user } = renderForm({ data, cand: null, purchase: { itemId: "i1", editionId: "w1-e0" } });
  await user.click(screen.getByRole("radio", { name: "「星降る丘」の別の版として追加" }));
  expect(screen.getByRole("combobox", { name: "機種" })).toHaveTextContent("PlayStation 4");
  expect(screen.getByLabelText("JAN")).toHaveValue("");
});

// 版の目印（イシュー #77）
const limited: Candidate = {
  ...candidate,
  title: "【初回限定版】星降る丘 -Switch",
  rawTitle: "【新品】【初回限定版】星降る丘 -Switch",
  jan: "4902370548501",
};

test("候補の版の目印は、タイトルではなく版の名前に入れて登録する", async () => {
  const { api, onSaved, user } = renderForm({ cand: limited });
  expect(screen.getByLabelText("タイトル")).toHaveValue("星降る丘");
  expect(screen.getByLabelText("版の名前")).toHaveValue("初回限定版");
  await user.click(screen.getByRole("radio", { name: "4 良い" }));
  await user.click(save());
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(api.registerSoftware).toHaveBeenCalledWith(
    expect.objectContaining({
      target: {
        kind: "new",
        title: "星降る丘",
        edition: expect.objectContaining({ editionName: "初回限定版", jan: "4902370548501" }),
      },
    }),
  );
});

test("通常版を持っていると、限定版はその作品の別の版として登録できる", async () => {
  const { api, onSaved, user } = renderForm({
    data: collection([withJan(work("w1", "星降る丘", [{ pf: "sw", copies: 1 }]))]),
    cand: limited,
  });
  await user.click(screen.getByRole("radio", { name: "「星降る丘」の別の版として追加" }));
  await user.click(screen.getByRole("radio", { name: "4 良い" }));
  await user.click(save());
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(api.registerSoftware).toHaveBeenCalledWith(
    expect.objectContaining({
      target: {
        kind: "work",
        workId: "w1",
        edition: expect.objectContaining({ editionName: "初回限定版" }),
      },
    }),
  );
});
