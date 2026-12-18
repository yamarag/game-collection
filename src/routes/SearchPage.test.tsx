import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Routes, useLocation } from "react-router";
import { rapidly, typeNative } from "@/test/rapid";
import { TestRouter } from "@/test/TestRouter";
import { AuthProvider } from "@/auth/AuthProvider";
import type { CollectionApi } from "@/collection/api";
import { CollectionApiProvider } from "@/collection/CollectionApiContext";
import { collection, work } from "@/collection/testHelpers";
import type { Collection, Work } from "@/collection/types";
import { RelayApiProvider } from "@/relay/RelayApiContext";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";
import SearchPage from "./SearchPage";

// カメラの読み取りは偽物にする（wasm を読まない）
vi.mock("@/register/barcodeReader", () => ({
  createBarcodeReader: async () => ({ detect: async () => ["4902370548495"] }),
}));

function sample(): Collection {
  const zelda: Work = work("w1", "ゼルダの伝説", [
    { pf: "sw", copies: 2 },
    { pf: "ps4", copies: 0 },
  ]);
  zelda.editions[0].jan = "4902370548495";
  const moon = work("w2", "月の庭", [{ pf: "steam", copies: 0 }]);
  const c = collection([zelda, moon]);
  c.wishlist = [
    { id: "i1", editionId: "w1-e1", memo: "", createdAt: "2026-02-01T00:00:00Z" },
    { id: "i2", editionId: "w2-e0", memo: "", createdAt: "2026-02-02T00:00:00Z" },
  ];
  c.wishlistEditionIds = ["w1-e1", "w2-e0"];
  return c;
}

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function renderPage(entry = "/search") {
  const api = { fetchCollection: vi.fn(async () => sample()) } as unknown as CollectionApi;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={createFakeClient(fakeSession()).client}>
        <CollectionApiProvider api={api}>
          <RelayApiProvider api={null}>
            <TestRouter initialEntries={[entry]}>
              <Routes>
                <Route path="/search" element={<SearchPage />} />
                <Route path="*" element={<p>ほかの画面</p>} />
              </Routes>
              <Where />
            </TestRouter>
          </RelayApiProvider>
        </CollectionApiProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const field = () => screen.findByRole("searchbox", { name: "タイトルかJAN" });
const results = () => screen.findByRole("list", { name: "検索の結果" });

test("続けて打っても、打った文字が欄と URL に残る", async () => {
  renderPage();
  const box = (await field()) as HTMLInputElement;
  await rapidly(["ぜ", "ぜる", "ぜるだ"].map((text) => () => typeNative(box, text)));
  await waitFor(() =>
    expect(screen.getByTestId("where")).toHaveTextContent(
      `/search?q=${encodeURIComponent("ぜるだ")}`,
    ),
  );
  expect(box).toHaveValue("ぜるだ");
  expect(within(await results()).getByRole("link", { name: /ゼルダの伝説/ })).toBeInTheDocument();
});

test("タイトルを打つと結果を出し、持っているものは「持っています」と機種と本数", async () => {
  renderPage();
  await userEvent.type(await field(), "ぜるだ");
  const row = within(await results()).getByRole("link", { name: /ゼルダの伝説/ });
  expect(within(row).getByText("持っています")).toBeInTheDocument();
  expect(within(row).getByText("2本")).toBeInTheDocument();
  expect(within(row).getByTitle("Nintendo Switch")).toBeInTheDocument();
  expect(row).toHaveAttribute("href", "/works/w1");
  expect(screen.getByText("所持品と購入予定から 1件")).toBeInTheDocument();
});

test("購入予定の版は「購入予定 PS4」の札を出し、購入予定だけの行は購入予定のタブへ進む", async () => {
  renderPage();
  await userEvent.type(await field(), "の");
  const list = await results();
  const zelda = within(list).getByRole("link", { name: /ゼルダの伝説/ });
  expect(within(zelda).getByText("購入予定 PS4")).toBeInTheDocument();
  const moon = within(list).getByRole("link", { name: /月の庭/ });
  expect(within(moon).getByText("購入予定 Steam")).toBeInTheDocument();
  expect(within(moon).queryByText("持っています")).not.toBeInTheDocument();
  expect(moon).toHaveAttribute("href", "/wishlist");
});

test("JAN を入れると、その版だけを見る", async () => {
  renderPage();
  await userEvent.type(await field(), "4902370548495");
  const row = within(await results()).getByRole("link", { name: /ゼルダの伝説/ });
  expect(within(row).getByText("2本")).toBeInTheDocument();
  expect(within(row).queryByText("購入予定 PS4")).not.toBeInTheDocument();
});

test("見つからないと「まだ持っていません」と、JAN を付けた登録と購入予定への追加を出す", async () => {
  renderPage();
  await userEvent.type(await field(), "4900000000000");
  expect(await screen.findByText("まだ持っていません")).toBeInTheDocument();
  expect(
    screen.getByText("JAN 4900000000000 は所持品にも購入予定にもありません"),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "登録する" })).toHaveAttribute(
    "href",
    "/register?jan=4900000000000",
  );
  expect(screen.getByRole("link", { name: "購入予定に追加" })).toHaveAttribute(
    "href",
    "/wishlist/new?jan=4900000000000",
  );
});

test("タイトルで見つからないときは、タイトルを付けて進む", async () => {
  renderPage();
  await userEvent.type(await field(), "星の海");
  expect(
    await screen.findByText("「星の海」は所持品にも購入予定にもありません"),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "登録する" })).toHaveAttribute(
    "href",
    `/register?title=${encodeURIComponent("星の海")}`,
  );
});

test("?q= で開くとその条件で探し、打つと URL が変わる", async () => {
  renderPage("/search?q=%E6%9C%88");
  expect(within(await results()).getByRole("link", { name: /月の庭/ })).toBeInTheDocument();
  await userEvent.type(await field(), "の");
  await waitFor(() =>
    expect(screen.getByTestId("where")).toHaveTextContent(
      `/search?q=${encodeURIComponent("月の")}`,
    ),
  );
});

test("欄が空のときは案内を出す", async () => {
  renderPage();
  expect(
    await screen.findByText("タイトルかJANを入れると、所持品と購入予定をまとめて探します"),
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
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "カメラで読む" }));
    await waitFor(() => expect(screen.getByRole("searchbox")).toHaveValue("4902370548495"), {
      timeout: 2000,
    });
    expect(within(await results()).getByRole("link", { name: /ゼルダの伝説/ })).toBeInTheDocument();
  });
});
