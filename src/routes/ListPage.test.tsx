import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Routes, useLocation } from "react-router";
import { rapidly, typeNative } from "@/test/rapid";
import { TestRouter } from "@/test/TestRouter";
import { AuthProvider } from "@/auth/AuthProvider";
import type { CollectionApi } from "@/collection/api";
import { CollectionApiProvider } from "@/collection/CollectionApiContext";
import { collection, makeConsoleModel, makeConsoleUnit, work } from "@/collection/testHelpers";
import type { Collection } from "@/collection/types";
import type { RelayApi } from "@/relay/client";
import { RelayApiProvider } from "@/relay/RelayApiContext";
import { fakeSigningRelay } from "@/test/fakeRelay";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";
import ListPage from "./ListPage";

const whiteSwitch = makeConsoleModel({
  id: "m1",
  platformId: "sw",
  modelNumber: "HEG-001",
  colorEdition: "ホワイト",
  units: [
    makeConsoleUnit({
      id: "u1",
      consoleModelId: "m1",
      condition: 4,
      hasManual: true,
      hasAccessories: true,
      createdAt: "2026-01-15T00:00:00Z",
    }),
  ],
});

const sample = collection(
  [
    work("w1", "ドラゴンの冒険", [
      { pf: "sw", copies: [{ condition: 5, at: "2026-01-10T00:00:00Z" }] },
    ]),
    work("w2", "あおぞらパズル", [{ pf: "ps4", copies: [{ at: "2026-03-01T00:00:00Z" }, {}] }]),
    work("w3", "星のレーサー", [
      { pf: "sw", copies: [{ at: "2026-02-01T00:00:00Z" }] },
      { pf: "steam", copies: [{ format: "download", at: "2026-02-02T00:00:00Z" }] },
    ]),
  ],
  [whiteSwitch],
);

function LocationProbe() {
  const location = useLocation();
  return (
    <>
      <output data-testid="url">{location.pathname + location.search}</output>
      <output data-testid="state">{JSON.stringify(location.state)}</output>
    </>
  );
}

function renderList(
  path = "/",
  fetchCollection: CollectionApi["fetchCollection"] | null = null,
  { data = sample, relay = null }: { data?: Collection; relay?: RelayApi | null } = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (!fetchCollection) queryClient.setQueryData(["collection", "user-1"], data);
  const api = {
    fetchCollection: vi.fn(fetchCollection ?? (async () => data)),
  } as unknown as CollectionApi;
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={createFakeClient(fakeSession()).client}>
        <CollectionApiProvider api={api}>
          <RelayApiProvider api={relay}>
            <TestRouter initialEntries={[path]}>
              <Routes>
                <Route path="/" element={<ListPage />} />
                <Route path="/works/:id" element={<p>作品の詳細</p>} />
              </Routes>
              <LocationProbe />
            </TestRouter>
          </RelayApiProvider>
        </CollectionApiProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const shelfTitles = () =>
  within(screen.getByRole("list", { name: "棚" }))
    .getAllByRole("listitem")
    .map((li) => li.querySelector("[data-slot='shelf-title']")?.textContent);

const sidebar = () => screen.getByRole("complementary", { name: "絞り込み" });
const countOf = (name: string) =>
  within(sidebar())
    .getByRole("checkbox", { name })
    .closest("label")
    ?.querySelector("[data-slot='facet-count']")?.textContent;
const url = () => screen.getByTestId("url").textContent;

test("機種を選ぶと、その機種を持つ作品だけが残り、上に条件が並ぶ", async () => {
  const user = userEvent.setup();
  renderList();
  await screen.findByRole("list", { name: "棚" });
  expect(screen.getByText("4作品")).toBeInTheDocument();
  expect(
    screen.getByText("左の条件で絞り込めます。ひらがな・カタカナ、全角・半角は区別しません"),
  ).toBeInTheDocument();
  // 600px 未満には左メニューがないので、案内の文を変える（どちらを見せるかは CSS で決める）
  expect(
    screen.getByText(
      "「絞り込み」で条件をえらべます。ひらがな・カタカナ、全角・半角は区別しません",
    ),
  ).toBeInTheDocument();

  await user.click(within(sidebar()).getByRole("checkbox", { name: "PlayStation 4" }));

  expect(shelfTitles()).toEqual(["あおぞらパズル"]);
  expect(screen.getByText("1作品")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "PlayStation 4を外す" })).toHaveTextContent(
    "機種：PlayStation 4",
  );
  expect(within(sidebar()).getByRole("checkbox", { name: "PlayStation 4" })).toBeChecked();
  expect(screen.queryByText(/左の条件で絞り込めます/)).toBeNull();
  expect(screen.queryByText(/「絞り込み」で条件をえらべます/)).toBeNull();
  expect(screen.queryByRole("button", { name: "すべて外す" })).toBeNull();
});

test("×で条件を1つ外し、すべて外すでまとめて外す", async () => {
  const user = userEvent.setup();
  renderList();
  await screen.findByRole("list", { name: "棚" });

  await user.click(within(sidebar()).getByRole("checkbox", { name: "Nintendo Switch" }));
  await user.click(within(sidebar()).getByRole("checkbox", { name: "ソフト" }));
  await user.click(within(sidebar()).getByRole("checkbox", { name: "5 新品同様" }));
  expect(shelfTitles()).toEqual(["ドラゴンの冒険"]);

  await user.click(screen.getByRole("button", { name: "5 新品同様を外す" }));
  expect(shelfTitles()).toEqual(["ドラゴンの冒険", "星のレーサー"]);
  expect(within(sidebar()).getByRole("checkbox", { name: "5 新品同様" })).not.toBeChecked();

  await user.click(screen.getByRole("button", { name: "すべて外す" }));
  expect(shelfTitles()).toHaveLength(4);
  expect(screen.queryByRole("button", { name: /を外す$/ })).toBeNull();
  expect(screen.getByText(/左の条件で絞り込めます/)).toBeInTheDocument();
});

test("各項目の横に件数を出し、0件の項目も残す", async () => {
  const user = userEvent.setup();
  renderList();
  await screen.findByRole("list", { name: "棚" });

  expect(countOf("ソフト")).toBe("3");
  expect(countOf("ゲーム機")).toBe("1");
  expect(countOf("Nintendo Switch")).toBe("3");
  expect(countOf("PlayStation 4")).toBe("1");
  expect(countOf("Steam")).toBe("1");
  expect(countOf("ダウンロード")).toBe("1");
  expect(countOf("1 難あり")).toBe("0");

  await user.click(within(sidebar()).getByRole("checkbox", { name: "ゲーム機" }));

  expect(countOf("PlayStation 4")).toBe("0");
  expect(countOf("Steam")).toBe("0");
  expect(countOf("Nintendo Switch")).toBe("1");
  // 機種は並び順（sortOrder）どおり
  const platformNames = within(sidebar())
    .getAllByRole("checkbox")
    .map((c) => c.getAttribute("aria-label"))
    .filter((n) => ["Nintendo Switch", "PlayStation 4", "Steam"].includes(n ?? ""));
  expect(platformNames).toEqual(["Nintendo Switch", "PlayStation 4", "Steam"]);
});

test("ひらがなで検索するとカタカナの題名が残る", async () => {
  const user = userEvent.setup();
  renderList();
  await screen.findByRole("list", { name: "棚" });

  const search = screen.getByRole("searchbox", { name: "タイトルで探す" });
  await user.type(search, "どらごん");

  expect(search).toHaveValue("どらごん");
  expect(search).toHaveFocus();
  expect(shelfTitles()).toEqual(["ドラゴンの冒険"]);
  expect(url()).toBe(`/?q=${encodeURIComponent("どらごん")}`);
});

test("URL の条件で開くと、その条件が選ばれた状態になる", async () => {
  renderList("/?platform=sw&kind=console&q=%E3%81%BB");
  await screen.findByRole("list", { name: "棚" });

  expect(within(sidebar()).getByRole("checkbox", { name: "Nintendo Switch" })).toBeChecked();
  expect(within(sidebar()).getByRole("checkbox", { name: "ゲーム機" })).toBeChecked();
  expect(within(sidebar()).getByRole("checkbox", { name: "ソフト" })).not.toBeChecked();
  expect(screen.getByRole("searchbox", { name: "タイトルで探す" })).toHaveValue("ほ");
  expect(shelfTitles()).toEqual(["Nintendo Switch ホワイト"]);
  expect(screen.getByRole("button", { name: "ゲーム機を外す" })).toHaveTextContent(
    "種類：ゲーム機",
  );
});

test("並び順を切り替えると順番が変わり、URL に sort=newest が入る", async () => {
  const user = userEvent.setup();
  renderList();
  await screen.findByRole("list", { name: "棚" });
  expect(shelfTitles()).toEqual([
    "Nintendo Switch ホワイト",
    "あおぞらパズル",
    "ドラゴンの冒険",
    "星のレーサー",
  ]);

  await user.click(screen.getByRole("radio", { name: "登録が新しい順" }));

  expect(shelfTitles()).toEqual([
    "あおぞらパズル",
    "星のレーサー",
    "Nintendo Switch ホワイト",
    "ドラゴンの冒険",
  ]);
  expect(url()).toBe("/?sort=newest");
  expect(screen.getByRole("radio", { name: "登録が新しい順" })).toBeChecked();
});

test("作品を開くと、今の条件をリンクの state に渡す", async () => {
  const user = userEvent.setup();
  renderList("/?platform=ps4");
  await screen.findByRole("list", { name: "棚" });

  const link = screen.getByRole("link", { name: /あおぞらパズル/ });
  expect(link).toHaveAttribute("href", "/works/w2");
  await user.click(link);

  expect(await screen.findByText("作品の詳細")).toBeInTheDocument();
  expect(JSON.parse(screen.getByTestId("state").textContent ?? "null")).toEqual({
    listSearch: "?platform=ps4",
  });
});

test("ゲーム機は機種の情報の詳細へのリンクで、台で数える", async () => {
  renderList("/?kind=console");
  await screen.findByRole("list", { name: "棚" });

  const link = screen.getByRole("link", { name: /Nintendo Switch ホワイト/ });
  expect(link).toHaveAttribute("href", "/consoles/m1");
  expect(within(link).getByText("1台")).toBeInTheDocument();
});

test("読み込みに失敗したら知らせ、もう一度読み込める", async () => {
  const user = userEvent.setup();
  const fetchCollection = vi
    .fn<CollectionApi["fetchCollection"]>()
    .mockRejectedValueOnce(new Error("読み込めませんでした：network"))
    .mockResolvedValue(sample);
  renderList("/", fetchCollection);

  expect(screen.getByLabelText("読み込み中")).toBeInTheDocument();
  expect(await screen.findByText("読み込めませんでした")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "もう一度読み込む" }));

  expect(await screen.findByRole("list", { name: "棚" })).toBeInTheDocument();
  expect(fetchCollection).toHaveBeenCalledTimes(2);
});

test("画面の更新を待たずに続けて選んでも、前に選んだ条件が消えない", async () => {
  renderList();
  await screen.findByRole("list", { name: "棚" });
  await rapidly([
    () => within(sidebar()).getByRole("checkbox", { name: "Nintendo Switch" }).click(),
    () => within(sidebar()).getByRole("checkbox", { name: "ソフト" }).click(),
  ]);
  await waitFor(() => expect(url()).toBe("/?kind=soft&platform=sw"));
  await waitFor(() => expect(shelfTitles()).toEqual(["ドラゴンの冒険", "星のレーサー"]));
});

test("探す欄に続けて打っても、打った文字が URL に残る", async () => {
  renderList();
  await screen.findByRole("list", { name: "棚" });
  const search = screen.getByRole("searchbox", { name: "タイトルで探す" }) as HTMLInputElement;
  await rapidly(["ど", "どら", "どらご"].map((text) => () => typeNative(search, text)));
  await waitFor(() => expect(url()).toBe(`/?q=${encodeURIComponent("どらご")}`));
  expect(search).toHaveValue("どらご");
  await waitFor(() => expect(shelfTitles()).toEqual(["ドラゴンの冒険"]));
});

test("棚の作品に代表画像があれば小さい画像を出し、なければ機種の色の表紙を出す", async () => {
  const relay = fakeSigningRelay();
  const [w1, ...rest] = sample.works;
  renderList("/", null, {
    data: { ...sample, works: [{ ...w1!, coverImageKey: "cover-1" }, ...rest] },
    relay,
  });
  const shelf = await screen.findByRole("list", { name: "棚" });
  const item = within(shelf).getByRole("link", { name: /ドラゴンの冒険/ });
  await waitFor(() =>
    expect(item.querySelector("img")).toHaveAttribute("src", "https://r2.test/t/cover-1"),
  );
  expect(relay.signImages).toHaveBeenCalledWith(["cover-1"]);
  expect(
    within(shelf)
      .getByRole("link", { name: /あおぞらパズル/ })
      .querySelector("img"),
  ).toBeNull();
});

describe("幅の狭い画面の絞り込みのシート", () => {
  const sheet = () => screen.getByRole("dialog", { name: "絞り込み" });
  // シートが開いている間、後ろの画面は支援技術から隠れる（aria-hidden）ので hidden を付けて探す
  const shelfTitlesBehind = () =>
    within(screen.getByRole("list", { name: "棚", hidden: true }))
      .getAllByRole("listitem", { hidden: true })
      .map((li) => li.querySelector("[data-slot='shelf-title']")?.textContent);

  test("絞り込みボタンでシートが開き、チェックするとすぐ棚が変わり、シートは開いたまま", async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole("list", { name: "棚" });
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(screen.getByRole("button", { name: "絞り込み" }));
    expect(within(sheet()).getByRole("button", { name: "4作品を見る" })).toBeInTheDocument();
    expect(within(sheet()).queryByRole("button", { name: "すべて外す" })).toBeNull();

    await user.click(within(sheet()).getByRole("checkbox", { name: "PlayStation 4" }));

    expect(shelfTitlesBehind()).toEqual(["あおぞらパズル"]);
    expect(url()).toBe("/?platform=ps4");
    expect(within(sheet()).getByRole("checkbox", { name: "PlayStation 4" })).toBeChecked();
    expect(within(sheet()).getByRole("button", { name: "1作品を見る" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "絞り込み（1件）", hidden: true }),
    ).toBeInTheDocument();
  });

  test("シートの「N作品を見る」で閉じ、ボタンに戻る", async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole("list", { name: "棚" });

    await user.click(screen.getByRole("button", { name: "絞り込み" }));
    await user.click(within(sheet()).getByRole("button", { name: "4作品を見る" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "絞り込み" })).toHaveFocus();
  });

  test("シートのすべて外すは条件だけを外し、探す欄の文字は残す", async () => {
    const user = userEvent.setup();
    renderList(`/?platform=sw&q=${encodeURIComponent("どら")}`);
    await screen.findByRole("list", { name: "棚" });

    await user.click(screen.getByRole("button", { name: "絞り込み（1件）" }));
    await user.click(within(sheet()).getByRole("button", { name: "すべて外す" }));

    expect(url()).toBe(`/?q=${encodeURIComponent("どら")}`);
    expect(screen.getByRole("searchbox", { name: "タイトルで探す", hidden: true })).toHaveValue(
      "どら",
    );
    expect(within(sheet()).getByRole("checkbox", { name: "Nintendo Switch" })).not.toBeChecked();
    expect(within(sheet()).queryByRole("button", { name: "すべて外す" })).toBeNull();
  });

  test("シートを開いたまま画面が 600px 以上になったら閉じる", async () => {
    const listeners: ((e: { matches: boolean }) => void)[] = [];
    const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: false,
          media: query,
          addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => {
            listeners.push(fn);
          },
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    try {
      const user = userEvent.setup();
      renderList();
      await screen.findByRole("list", { name: "棚" });
      await user.click(screen.getByRole("button", { name: "絞り込み" }));
      expect(sheet()).toBeInTheDocument();
      expect(matchMedia).toHaveBeenCalledWith("(min-width: 600px)");

      act(() => listeners.forEach((fn) => fn({ matches: true })));

      expect(screen.queryByRole("dialog")).toBeNull();
    } finally {
      matchMedia.mockRestore();
    }
  });

  test("読み込み中は絞り込みボタンを押せない", async () => {
    renderList("/", () => new Promise(() => {}));
    expect(await screen.findByRole("button", { name: "絞り込み" })).toBeDisabled();
  });
});
