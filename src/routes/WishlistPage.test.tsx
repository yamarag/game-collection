import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Routes, useLocation } from "react-router";
import { AuthProvider } from "@/auth/AuthProvider";
import type { CollectionApi } from "@/collection/api";
import { CollectionApiProvider } from "@/collection/CollectionApiContext";
import { collection, work } from "@/collection/testHelpers";
import type { Collection, Work } from "@/collection/types";
import { Toaster } from "@/components/ui/sonner";
import { RelayApiProvider } from "@/relay/RelayApiContext";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";
import { rapidly } from "@/test/rapid";
import { TestRouter } from "@/test/TestRouter";
import WishlistPage from "./WishlistPage";

function sample(): Collection {
  const zelda: Work = work("w1", "ゼルダの伝説", [
    { pf: "sw", copies: 1 },
    { pf: "ps4", copies: 0 },
  ]);
  zelda.editions[1].editionName = "限定版";
  const moon = work("w2", "月の庭", [{ pf: "sw", copies: 0 }]);
  const c = collection([zelda, moon]);
  c.wishlist = [
    { id: "i1", editionId: "w1-e1", memo: "安ければ", createdAt: "2026-02-01T00:00:00Z" },
    { id: "i2", editionId: "w2-e0", memo: "", createdAt: "2026-03-01T00:00:00Z" },
    { id: "i3", editionId: "w1-e0", memo: "", createdAt: "2026-01-01T00:00:00Z" },
  ];
  return c;
}

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function renderPage(data: Collection = sample(), entry = "/wishlist") {
  const api = {
    fetchCollection: vi.fn(async () => data),
    updateWishlistMemo: vi.fn(async () => {}),
    deleteWishlistItem: vi.fn(async () => "edition"),
  };
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={createFakeClient(fakeSession()).client}>
        <CollectionApiProvider api={api as unknown as CollectionApi}>
          <RelayApiProvider api={null}>
            <TestRouter initialEntries={[entry]}>
              <Routes>
                <Route path="/wishlist" element={<WishlistPage />} />
                <Route path="*" element={<p>ほかの画面</p>} />
              </Routes>
              <Where />
            </TestRouter>
          </RelayApiProvider>
        </CollectionApiProvider>
      </AuthProvider>
      <Toaster />
    </QueryClientProvider>,
  );
  return api;
}

const rows = async () =>
  within(await screen.findByRole("list", { name: "購入予定" })).getAllByRole("listitem");

test("新しい順に並べ、持っている版に「もう持っています」を出す", async () => {
  renderPage();
  const items = await rows();
  expect(items.map((li) => within(li).getByTestId("wish-title").textContent)).toEqual([
    "月の庭",
    "ゼルダの伝説",
    "ゼルダの伝説",
  ]);
  expect(within(items[1]).getByText("限定版")).toBeInTheDocument();
  expect(within(items[1]).getByText("安ければ")).toBeInTheDocument();
  expect(within(items[1]).queryByText("もう持っています")).not.toBeInTheDocument();
  expect(within(items[2]).getByText("もう持っています")).toBeInTheDocument();
});

test("機種で絞り込むと URL に残り、件数を出す", async () => {
  renderPage();
  const group = await screen.findByRole("group", { name: "機種" });
  const ps4 = within(group).getByRole("button", { name: /PS4/ });
  expect(ps4).toHaveTextContent("1");
  expect(within(group).getByRole("button", { name: /Switch/ })).toHaveTextContent("2");
  await userEvent.click(ps4);
  expect(ps4).toHaveAttribute("aria-pressed", "true");
  await waitFor(() =>
    expect(screen.getByTestId("where")).toHaveTextContent("/wishlist?platform=ps4"),
  );
  expect(await rows()).toHaveLength(1);
});

test("機種をすばやく続けて選んでも、前に選んだ機種が消えない", async () => {
  renderPage();
  const group = await screen.findByRole("group", { name: "機種" });
  const sw = within(group).getByRole("button", { name: /Switch/ });
  const ps4 = within(group).getByRole("button", { name: /PS4/ });
  await rapidly([() => sw.click(), () => ps4.click()]);
  await waitFor(() => {
    const url = new URL(screen.getByTestId("where").textContent ?? "", "http://app.test");
    expect(url.searchParams.get("platform")).toBe("sw,ps4");
  });
  expect(sw).toHaveAttribute("aria-pressed", "true");
  expect(ps4).toHaveAttribute("aria-pressed", "true");
});

test("?platform= で開くと絞り込んだ状態になる", async () => {
  renderPage(sample(), "/wishlist?platform=sw,nope");
  expect(await rows()).toHaveLength(2);
});

test("「買った」は /register?wishlist=<id> へ進む", async () => {
  renderPage();
  const [first] = await rows();
  expect(within(first).getByRole("link", { name: "買った" })).toHaveAttribute(
    "href",
    "/register?wishlist=i2",
  );
});

test("メモを直して保存すると updateWishlistMemo を呼ぶ", async () => {
  const api = renderPage();
  const [first] = await rows();
  await userEvent.click(within(first).getByRole("button", { name: "編集" }));
  const dialog = await screen.findByRole("dialog");
  await userEvent.type(within(dialog).getByLabelText("メモ"), "中古で");
  await userEvent.click(within(dialog).getByRole("button", { name: "保存" }));
  await waitFor(() => expect(api.updateWishlistMemo).toHaveBeenCalledWith("i2", "中古で"));
});

test("購入予定から外すと確認の後 deleteWishlistItem を呼び、1本もない版では版の情報も消えると示す", async () => {
  const api = renderPage();
  const [first] = await rows();
  await userEvent.click(within(first).getByRole("button", { name: "編集" }));
  await userEvent.click(await screen.findByRole("button", { name: "購入予定から外す" }));
  const confirm = await screen.findByRole("alertdialog");
  expect(within(confirm).getByText(/版の情報も消えます/)).toBeInTheDocument();
  await userEvent.click(within(confirm).getByRole("button", { name: "外す" }));
  await waitFor(() => expect(api.deleteWishlistItem).toHaveBeenCalledWith("i2"));
  expect(await screen.findByText("購入予定から外しました")).toBeInTheDocument();
});

test("持っている版を外すときは所持品が残ると示す", async () => {
  renderPage();
  const items = await rows();
  await userEvent.click(within(items[2]).getByRole("button", { name: "編集" }));
  await userEvent.click(await screen.findByRole("button", { name: "購入予定から外す" }));
  expect(
    within(await screen.findByRole("alertdialog")).getByText(/所持品はそのまま残ります/),
  ).toBeInTheDocument();
});

test("購入予定がなければ追加への案内を出す", async () => {
  const empty = sample();
  empty.wishlist = [];
  renderPage(empty);
  expect(await screen.findByText("購入予定はまだありません")).toBeInTheDocument();
  expect(screen.getAllByRole("link", { name: "追加" })[0]).toHaveAttribute("href", "/wishlist/new");
});
