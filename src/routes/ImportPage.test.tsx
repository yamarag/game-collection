import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import type { Candidate, LookupResponse } from "../../relay/src/api-types";
import { AuthProvider } from "@/auth/AuthProvider";
import type { CollectionApi, SoftwareRegistration } from "@/collection/api";
import { CollectionApiProvider } from "@/collection/CollectionApiContext";
import { makeCopy, makeEdition, makeWork } from "@/collection/testHelpers";
import type { Collection, Platform } from "@/collection/types";
import { ImportSessionProvider } from "@/import/ImportSessionContext";
import type { LookupRequest, RelayApi } from "@/relay/client";
import { RelayApiProvider } from "@/relay/RelayApiContext";
import { SettingsApiProvider } from "@/settings/SettingsApiContext";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";
import { fakeSettingsApi } from "@/test/settingsProviders";
import ImportPage from "./ImportPage";

const platforms: Platform[] = [
  { id: "ds", name: "ニンテンドーDS", shortLabel: "DS", color: "red", sortOrder: 1 },
  { id: "3ds", name: "ニンテンドー3DS", shortLabel: "3DS", color: "blue", sortOrder: 2 },
];
const empty: Collection = { platforms, works: [], consoleModels: [], wishlistEditionIds: [] };

const CSV = "ds/3ds,タイトル,パッケージ,本数,備考\nDS,星,○,2,美品\n3DS,月,,,\nDS,雲,×,1,\n";

const candidate = (
  title: string,
  sourceRef: string,
  platformName = "ニンテンドーDS",
): Candidate => ({
  source: "yahoo",
  sourceRef,
  title,
  rawTitle: title,
  platformName,
  rawPlatform: null,
  jan: null,
  imageUrl: null,
  itemUrl: null,
});

// 星は見つかる、月は候補が複数、雲は見つからない
function lookupByTitle(req: LookupRequest): LookupResponse {
  const title = "title" in req ? req.title : "";
  const attempts: LookupResponse["attempts"] = [{ source: "yahoo", status: "found" }];
  if (title === "星") return { candidates: [candidate("星 公式", "s1")], attempts };
  if (title === "月") {
    return {
      candidates: [
        candidate("月の物語", "m1", "ニンテンドー3DS"),
        candidate("月の物語2", "m2", "ニンテンドー3DS"),
      ],
      attempts,
    };
  }
  return { candidates: [], attempts: [{ source: "yahoo", status: "empty" }] };
}

function setup(
  opts: {
    collection?: Collection;
    registerSoftware?: (
      input: SoftwareRegistration,
    ) => Promise<{ workId: string; editionId: string }>;
    lookup?: (req: LookupRequest) => LookupResponse;
  } = {},
) {
  let n = 0;
  const api = {
    fetchCollection: vi.fn(async () => opts.collection ?? empty),
    registerSoftware: vi.fn(
      opts.registerSoftware ?? (async () => ({ workId: `w${++n}`, editionId: `e${n}` })),
    ),
    registerPurchase: vi.fn(async (_itemId: string, input: SoftwareRegistration) => ({
      workId: "w",
      editionId: input.target.kind === "edition" ? input.target.editionId : "x",
    })),
  };
  const relay = {
    lookup: vi.fn(async (req: LookupRequest) => (opts.lookup ?? lookupByTitle)(req)),
    fetchImage: vi.fn(),
    uploadImage: vi.fn(),
    signImages: vi.fn(),
    backupStatus: vi.fn(),
  } satisfies RelayApi;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={createFakeClient(fakeSession()).client}>
        <CollectionApiProvider api={api as unknown as CollectionApi}>
          <SettingsApiProvider api={fakeSettingsApi(["yahoo", "rakuten", "igdb"]).api}>
            <RelayApiProvider api={relay}>
              <ImportSessionProvider>
                <MemoryRouter>
                  <ImportPage />
                </MemoryRouter>
              </ImportSessionProvider>
            </RelayApiProvider>
          </SettingsApiProvider>
        </CollectionApiProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  return { api, relay, user };
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

async function choose(user: ReturnType<typeof userEvent.setup>, label: string, option: string) {
  await user.click(screen.getByRole("combobox", { name: label }));
  await user.click(await screen.findByRole("option", { name: option }));
}

async function upload(user: ReturnType<typeof userEvent.setup>, csv = CSV) {
  await user.upload(
    await screen.findByLabelText("CSV ファイルを選ぶ"),
    new File([csv], "games.csv"),
  );
  await screen.findByRole("heading", { name: "列の対応づけ" });
}

async function startLookups(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "問い合わせを始める" }));
  await act(() => vi.advanceTimersByTimeAsync(3000));
}

const tab = (name: RegExp) => screen.getByRole("tab", { name });

test("持ち主の形の CSV を選ぶと、列が推測され、問い合わせを始められる", async () => {
  const { user } = setup();
  await upload(user);
  expect(screen.getByRole("combobox", { name: "タイトルの列" })).toHaveTextContent("タイトル");
  expect(screen.getByRole("combobox", { name: "機種の列" })).toHaveTextContent("ds/3ds");
  expect(screen.getByRole("combobox", { name: "箱の列" })).toHaveTextContent("パッケージ");
  expect(screen.getByRole("combobox", { name: "本数の列" })).toHaveTextContent("本数");
  expect(screen.getByRole("combobox", { name: "メモの列" })).toHaveTextContent("備考");
  expect(screen.getByRole("combobox", { name: "「DS」の機種" })).toHaveTextContent(
    "ニンテンドーDS",
  );
  expect(screen.getByRole("button", { name: "問い合わせを始める" })).toBeEnabled();
});

test("箱・説明書の値は、一度選んでも初期値に戻せる", async () => {
  const { user } = setup();
  await upload(user);
  const box = screen.getByRole("combobox", { name: "「○」の箱" });
  expect(box).toHaveTextContent("あり");
  await choose(user, "「○」の箱", "初期値（なし）");
  expect(box).toHaveTextContent("初期値（なし）");
  await choose(user, "箱の初期値", "あり");
  expect(box).toHaveTextContent("初期値（あり）");
});

test("推測できない機種の値があると、選ぶまで問い合わせを始められない", async () => {
  const { user } = setup();
  await upload(user, "ds/3ds,タイトル\nDS,星\nGB,雲\n");
  const start = screen.getByRole("button", { name: "問い合わせを始める" });
  expect(start).toBeDisabled();
  await choose(user, "「GB」の機種", "この値の行は取り込まない");
  expect(start).toBeEnabled();
});

test("問い合わせの結果を、見つかった・候補が複数・見つからないに分けて出す", async () => {
  const { user, relay } = setup();
  await upload(user);
  await startLookups(user);
  expect(relay.lookup).toHaveBeenCalledTimes(3);
  expect(tab(/見つかった/)).toHaveTextContent("1");
  expect(tab(/候補が複数/)).toHaveTextContent("1");
  expect(tab(/見つからない/)).toHaveTextContent("1");
  await user.click(tab(/候補が複数/));
  expect(screen.getAllByRole("row")).toHaveLength(2); // 見出しと月の行
});

test("失敗した行は、失敗の理由を画面に出す", async () => {
  const { user } = setup({
    lookup: (req) =>
      "title" in req && req.title === "雲"
        ? { candidates: [], attempts: [{ source: "yahoo", status: "rate_limited" }] }
        : lookupByTitle(req),
  });
  await upload(user);
  await startLookups(user);
  await act(() => vi.advanceTimersByTimeAsync(30000));
  expect(
    screen.getByText(
      "Yahoo!が回数の制限にかかりました。少し待ってから、失敗した行をもう一度問い合わせてください",
    ),
  ).toBeVisible();
});

test("候補が複数の行は、ダイアログで選ぶまで登録できない", async () => {
  const { user } = setup();
  await upload(user);
  await startLookups(user);
  expect(screen.getByRole("button", { name: /本を登録する/ })).toBeDisabled();
  expect(screen.getByText("候補を選んでいない行が1行あります")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "3行目の候補を選ぶ" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("radio", { name: /月の物語2/ }));
  await user.click(within(dialog).getByRole("button", { name: "決める" }));
  expect(screen.getByRole("button", { name: "4本を登録する" })).toBeEnabled();
});

test("見つからない行も、1行だけ取り込まないにできる", async () => {
  const { user } = setup();
  await upload(user);
  await startLookups(user);
  await user.click(screen.getByRole("button", { name: "4行目の候補を選ぶ" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).queryAllByRole("radio")).toHaveLength(2);
  await user.click(within(dialog).getByRole("radio", { name: "この行は取り込まない" }));
  await user.click(within(dialog).getByRole("button", { name: "決める" }));
  await user.click(screen.getByRole("button", { name: "未選択の行をCSVの内容で登録" }));
  // 星2本と月1本だけ（雲の1本は登録しない）
  expect(screen.getByRole("button", { name: "3本を登録する" })).toBeEnabled();
});

test("重なる行は初期値で飛ばし、「すべて追加」で登録の本数が増える", async () => {
  const owned: Collection = {
    ...empty,
    works: [
      makeWork({
        id: "w0",
        title: "雲",
        editions: [
          makeEdition({
            id: "e0",
            workId: "w0",
            platformId: "ds",
            copies: [makeCopy({ id: "c0", editionId: "e0", hasManual: true })],
          }),
        ],
      }),
    ],
  };
  const { user } = setup({ collection: owned });
  await upload(user);
  await startLookups(user);
  await user.click(screen.getByRole("button", { name: "未選択の行をCSVの内容で登録" }));
  expect(tab(/すでに持っている/)).toHaveTextContent("1");
  expect(screen.getByRole("button", { name: "3本を登録する" })).toBeEnabled();
  await user.click(screen.getByRole("button", { name: "重なる行をすべて追加" }));
  expect(screen.getByRole("button", { name: "4本を登録する" })).toBeEnabled();
});

test("登録すると結果に登録した本数と失敗した行を出し、もう一度登録できる", async () => {
  let failMoon = true;
  const { user, api } = setup({
    registerSoftware: async (input) => {
      if (input.target.kind === "new" && input.target.title === "月" && failMoon) {
        throw new Error("保存できませんでした：だめ");
      }
      return { workId: "w", editionId: `e-${api.registerSoftware.mock.calls.length}` };
    },
  });
  await upload(user);
  await startLookups(user);
  await user.click(screen.getByRole("button", { name: "未選択の行をCSVの内容で登録" }));
  await user.click(screen.getByRole("button", { name: "4本を登録する" }));
  expect(await screen.findByText("3本を登録しました")).toBeInTheDocument();
  const failed = screen.getByRole("list", { name: "登録できなかった行" });
  expect(failed).toHaveTextContent("3行目");
  expect(failed).toHaveTextContent("保存できませんでした：だめ");

  failMoon = false;
  await user.click(screen.getByRole("button", { name: "失敗した行をもう一度登録" }));
  expect(await screen.findByText("4本を登録しました")).toBeInTheDocument();
  expect(screen.queryByRole("list", { name: "登録できなかった行" })).not.toBeInTheDocument();
});

test("パッケージ画像を保存できなかった行を、行番号とタイトルで出す", async () => {
  const { user, relay } = setup({
    lookup: (req) => {
      const res = lookupByTitle(req);
      return {
        ...res,
        candidates: res.candidates.map((c) => ({ ...c, imageUrl: "https://img.test/1.jpg" })),
      };
    },
  });
  relay.fetchImage.mockRejectedValue(new Error("取り込めません"));
  await upload(user);
  await startLookups(user);
  await user.click(screen.getByRole("button", { name: "未選択の行をCSVの内容で登録" }));
  await user.click(screen.getByRole("button", { name: "4本を登録する" }));
  expect(await screen.findByText("4本を登録しました")).toBeInTheDocument();
  const rows = screen.getByRole("list", { name: "パッケージ画像を保存できなかった行" });
  expect(within(rows).getAllByRole("listitem")).toHaveLength(1);
  expect(rows).toHaveTextContent("2行目");
  expect(rows).toHaveTextContent("星 公式");
});

// 星（DS）と雲（DS）は購入予定にだけある版
const wished: Collection = {
  ...empty,
  works: ["星", "雲"].map((title, i) =>
    makeWork({
      id: `w${i}`,
      title,
      editions: [makeEdition({ id: `e${i}`, workId: `w${i}`, platformId: "ds", copies: [] })],
    }),
  ),
  wishlistEditionIds: ["e0", "e1"],
  wishlist: [
    { id: "i0", editionId: "e0", memo: "", createdAt: "2026-12-01T00:00:00Z" },
    { id: "i1", editionId: "e1", memo: "", createdAt: "2026-12-01T00:00:00Z" },
  ],
};

async function decideCandidate(
  user: ReturnType<typeof userEvent.setup>,
  rowNumber: number,
  name: string | RegExp,
) {
  await user.click(screen.getByRole("button", { name: `${rowNumber}行目の候補を選ぶ` }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("radio", { name }));
  await user.click(within(dialog).getByRole("button", { name: "決める" }));
}

const rowOf = (rowNumber: number) =>
  screen.getAllByRole("row").find((r) => r.querySelector("td")?.textContent === String(rowNumber))!;

test("購入予定にだけある版に登録する行には「購入予定から外します」と出し、登録先が変わると消す", async () => {
  const { user } = setup({ collection: wished });
  await upload(user);
  await startLookups(user);
  // 星は候補（星 公式）が選ばれていて、購入予定の版には登録しない
  expect(within(rowOf(2)).queryByText("購入予定から外します")).not.toBeInTheDocument();
  await decideCandidate(user, 2, /CSV の内容/);
  expect(within(rowOf(2)).getByText("購入予定から外します")).toBeInTheDocument();
  await decideCandidate(user, 2, /星 公式/);
  expect(within(rowOf(2)).queryByText("購入予定から外します")).not.toBeInTheDocument();
  await decideCandidate(user, 2, /CSV の内容/);
  await decideCandidate(user, 2, "この行は取り込まない");
  expect(within(rowOf(2)).queryByText("購入予定から外します")).not.toBeInTheDocument();
});

test("購入予定の版に登録すると購入予定から外し、外した本数を結果に出す", async () => {
  const { user, api } = setup({ collection: wished });
  await upload(user);
  await startLookups(user);
  await user.click(screen.getByRole("button", { name: "未選択の行をCSVの内容で登録" }));
  // 雲（4行目）は見つからないので CSV の内容になり、購入予定の版に登録する
  expect(within(rowOf(4)).getByText("購入予定から外します")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "4本を登録する" }));
  expect(await screen.findByText("4本を登録しました")).toBeInTheDocument();
  expect(api.registerPurchase).toHaveBeenCalledTimes(1);
  expect(api.registerPurchase).toHaveBeenCalledWith(
    "i1",
    expect.objectContaining({ target: { kind: "edition", editionId: "e1" } }),
  );
  expect(screen.getByText(/購入予定から外した 1本/)).toBeInTheDocument();
});

test("購入予定から外さなかったときは、結果に外した本数を出さない", async () => {
  const { user, api } = setup();
  await upload(user);
  await startLookups(user);
  await user.click(screen.getByRole("button", { name: "未選択の行をCSVの内容で登録" }));
  await user.click(screen.getByRole("button", { name: "4本を登録する" }));
  expect(await screen.findByText("4本を登録しました")).toBeInTheDocument();
  expect(api.registerPurchase).not.toHaveBeenCalled();
  expect(screen.queryByText(/購入予定から外した/)).not.toBeInTheDocument();
});

test("段が変わったら画面の上に戻す", async () => {
  const scrollTo = vi.fn();
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
  const { user } = setup();
  await upload(user);
  scrollTo.mockClear();
  await user.click(screen.getByRole("button", { name: "問い合わせを始める" }));
  expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
});

// 版の目印（イシュー #77）
describe("同じ作品の通常版と限定版", () => {
  const EDITIONS_CSV = "ds/3ds,タイトル\nDS,星降る丘\nDS,星降る丘 限定版\n";

  test("作品名に版の目印を入れず、1つの作品の2つの版として登録する", async () => {
    const { user, api } = setup();
    await upload(user, EDITIONS_CSV);
    await startLookups(user);
    const limited = screen.getAllByRole("row")[2];
    expect(within(limited).getByText("版：限定版")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "3行目の登録先" })).toHaveTextContent(
      "2行目の作品の別の版",
    );
    await user.click(screen.getByRole("button", { name: "2本を登録する" }));
    expect(await screen.findByText("2本を登録しました")).toBeInTheDocument();
    expect(api.registerSoftware.mock.calls.map(([input]) => input.target)).toEqual([
      {
        kind: "new",
        title: "星降る丘",
        edition: expect.objectContaining({ editionName: null }),
      },
      {
        kind: "work",
        workId: "w1",
        edition: expect.objectContaining({ editionName: "限定版" }),
      },
    ]);
  });

  test("登録先を「新しい作品」に変え、また戻せる", async () => {
    const { user, api } = setup();
    await upload(user, EDITIONS_CSV);
    await startLookups(user);
    await choose(user, "3行目の登録先", "新しい作品");
    await choose(user, "3行目の登録先", "2行目の作品の別の版");
    await choose(user, "3行目の登録先", "新しい作品");
    await user.click(screen.getByRole("button", { name: "2本を登録する" }));
    expect(await screen.findByText("2本を登録しました")).toBeInTheDocument();
    expect(api.registerSoftware.mock.calls[1][0].target).toMatchObject({
      kind: "new",
      title: "星降る丘",
      edition: { editionName: "限定版" },
    });
  });

  test("登録済みの作品があれば、初期値をその作品の別の版にする", async () => {
    const owned: Collection = {
      ...empty,
      works: [
        makeWork({
          id: "w0",
          title: "星降る丘",
          editions: [
            makeEdition({
              id: "e0",
              workId: "w0",
              platformId: "ds",
              copies: [makeCopy({ id: "c0", editionId: "e0", hasManual: true })],
            }),
          ],
        }),
      ],
    };
    const { user } = setup({ collection: owned });
    await upload(user, "ds/3ds,タイトル\nDS,星降る丘 限定版\n");
    await startLookups(user);
    const target = screen.getByRole("combobox", { name: "2行目の登録先" });
    expect(target).toHaveTextContent("「星降る丘」の別の版");
    await choose(user, "2行目の登録先", "新しい作品");
    expect(target).toHaveTextContent("新しい作品");
  });
});

// イシュー #101
describe("作品名が同じで機種が違う行", () => {
  const PLATFORMS_CSV = "ds/3ds,タイトル\nDS,星降る丘\n3DS,星降る丘\nDS,雲\n";
  const crossTab = () => screen.getByRole("tab", { name: /^機種違い/ });

  test("1つの作品の2つの版として登録する", async () => {
    const { user, api } = setup();
    await upload(user, PLATFORMS_CSV);
    await startLookups(user);
    expect(screen.getByRole("combobox", { name: "3行目の登録先" })).toHaveTextContent(
      "2行目の作品の別の版",
    );
    await user.click(screen.getByRole("button", { name: "3本を登録する" }));
    expect(await screen.findByText("3本を登録しました")).toBeInTheDocument();
    expect(api.registerSoftware.mock.calls.map(([input]) => input.target)).toEqual([
      expect.objectContaining({ kind: "new", title: "星降る丘" }),
      {
        kind: "work",
        workId: "w1",
        edition: expect.objectContaining({ platformId: "3ds" }),
      },
      expect.objectContaining({ kind: "new", title: "雲" }),
    ]);
  });

  test("「機種違い」のタブで相手を見ながら、「新しい作品」に変えられる", async () => {
    const { user, api } = setup();
    await upload(user, PLATFORMS_CSV);
    await startLookups(user);
    expect(crossTab()).toHaveTextContent("機種違い1");
    await user.click(crossTab());
    // 見出しの行と、3行目だけ
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(within(rowOf(3)).getByText("機種違い：DS「星降る丘」")).toBeInTheDocument();
    await choose(user, "3行目の登録先", "新しい作品");
    expect(crossTab()).toHaveTextContent("機種違い1");
    expect(within(rowOf(3)).getByText("機種違い：DS「星降る丘」")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "3本を登録する" }));
    expect(await screen.findByText("3本を登録しました")).toBeInTheDocument();
    expect(api.registerSoftware.mock.calls[1][0].target).toMatchObject({
      kind: "new",
      title: "星降る丘",
      edition: { platformId: "3ds" },
    });
  });

  const owned = (id: string, platformId: string, title = "星降る丘") =>
    makeWork({
      id,
      title,
      editions: [
        makeEdition({
          id: `${id}-e`,
          workId: id,
          platformId,
          copies: [makeCopy({ id: `${id}-c`, editionId: `${id}-e` })],
        }),
      ],
    });

  test("登録済みの作品があれば、初期値をその作品の別の版にして、相手の機種を出す", async () => {
    const { user } = setup({ collection: { ...empty, works: [owned("w0", "ds")] } });
    await upload(user, "ds/3ds,タイトル\n3DS,星降る丘\n");
    await startLookups(user);
    expect(screen.getByRole("combobox", { name: "2行目の登録先" })).toHaveTextContent(
      "「星降る丘」の別の版",
    );
    expect(within(rowOf(2)).getByText("機種違い：DS「星降る丘」")).toBeInTheDocument();
  });

  test("分けて登録した同じ名前の作品は、候補の機種で見分けて選べる", async () => {
    const sw: Platform = { id: "sw", name: "Switch", shortLabel: "SW", color: "red", sortOrder: 3 };
    const { user, api } = setup({
      collection: {
        ...empty,
        platforms: [...platforms, sw],
        // 空白だけが違う作品名も、同じ名前
        works: [owned("w8", "ds"), owned("w9", "sw", "星降る 丘")],
      },
    });
    await upload(user, "ds/3ds,タイトル\n3DS,星降る丘\n");
    await startLookups(user);
    expect(screen.getByRole("combobox", { name: "2行目の登録先" })).toHaveTextContent("新しい作品");
    expect(within(rowOf(2)).getByText("機種違い：DS「星降る丘」")).toBeInTheDocument();
    expect(within(rowOf(2)).getByText("機種違い：SW「星降る 丘」")).toBeInTheDocument();
    await choose(user, "2行目の登録先", "「星降る 丘」の別の版（SW）");
    await user.click(screen.getByRole("button", { name: "1本を登録する" }));
    expect(await screen.findByText("1本を登録しました")).toBeInTheDocument();
    expect(api.registerSoftware.mock.calls[0][0].target).toMatchObject({
      kind: "work",
      workId: "w9",
    });
  });
});

// イシュー #107
describe("CSV の内容で登録する行の機種の語", () => {
  const wiiu: Platform = {
    id: "wiiu",
    name: "Wii U",
    shortLabel: "Wii U",
    color: "blue",
    sortOrder: 3,
  };
  const SMASH_CSV =
    "ds/3ds,タイトル\n3DS,大乱闘スマッシュブラザーズ for Nintendo 3DS\nWii U,大乱闘スマッシュブラザーズ for Wii U\nDS,雲\n";

  test("作品名から機種の語を除いて別の機種の版とまとめ、除いたことを出す", async () => {
    const { user, api } = setup({ collection: { ...empty, platforms: [...platforms, wiiu] } });
    await upload(user, SMASH_CSV);
    await startLookups(user);
    // CSV の列は書いたまま
    expect(
      within(rowOf(2)).getByText("大乱闘スマッシュブラザーズ for Nintendo 3DS"),
    ).toBeInTheDocument();
    expect(within(rowOf(2)).getByText("大乱闘スマッシュブラザーズ")).toBeInTheDocument();
    expect(within(rowOf(2)).getByText("CSV の内容（機種の語を除く）")).toBeInTheDocument();
    expect(within(rowOf(3)).getByText("CSV の内容（機種の語を除く）")).toBeInTheDocument();
    // 機種の語がない行は今までどおり
    expect(within(rowOf(4)).getByText("CSV の内容")).toBeInTheDocument();
    expect(
      within(rowOf(3)).getByText("機種違い：3DS「大乱闘スマッシュブラザーズ」"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "3本を登録する" }));
    expect(await screen.findByText("3本を登録しました")).toBeInTheDocument();
    expect(api.registerSoftware.mock.calls.map(([input]) => input.target)).toEqual([
      expect.objectContaining({ kind: "new", title: "大乱闘スマッシュブラザーズ" }),
      {
        kind: "work",
        workId: "w1",
        edition: expect.objectContaining({ platformId: "wiiu" }),
      },
      expect.objectContaining({ kind: "new", title: "雲" }),
    ]);
  });
});

// イシュー #106
describe("同じ名前で機種が違う作品が2つ以上", () => {
  const wii: Platform = { id: "wii", name: "Wii", shortLabel: "Wii", color: "blue", sortOrder: 3 };
  const A_CSV = "ds/3ds,タイトル\nWii,A作品\nDS,A作品\n3DS,A作品\n";

  test("Wii・DS・3DS のうち Wii だけ別の作品：DS を分けると、3DS を DS の作品に入れられる", async () => {
    const { user, api } = setup({ collection: { ...empty, platforms: [...platforms, wii] } });
    await upload(user, A_CSV);
    await startLookups(user);
    const target4 = screen.getByRole("combobox", { name: "4行目の登録先" });
    expect(target4).toHaveTextContent("2行目の作品の別の版");
    await choose(user, "3行目の登録先", "新しい作品");
    expect(target4).toHaveTextContent("新しい作品");
    expect(within(rowOf(4)).getByText("機種違い：Wii「A作品」")).toBeInTheDocument();
    expect(within(rowOf(4)).getByText("機種違い：DS「A作品」")).toBeInTheDocument();
    await choose(user, "4行目の登録先", "3行目の作品の別の版（DS）");
    expect(target4).toHaveTextContent("3行目の作品の別の版（DS）");
    await user.click(screen.getByRole("button", { name: "3本を登録する" }));
    expect(await screen.findByText("3本を登録しました")).toBeInTheDocument();
    expect(api.registerSoftware.mock.calls.map(([input]) => input.target)).toEqual([
      expect.objectContaining({ kind: "new", title: "A作品" }),
      expect.objectContaining({ kind: "new", title: "A作品" }),
      {
        kind: "work",
        workId: "w2",
        edition: expect.objectContaining({ platformId: "3ds" }),
      },
    ]);
  });
});
