import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Candidate } from "../../../relay/src/api-types";
import type { CollectionApi } from "@/collection/api";
import { CollectionApiProvider } from "@/collection/CollectionApiContext";
import { collection, work } from "@/collection/testHelpers";
import type { Collection, Work } from "@/collection/types";
import { Toaster } from "@/components/ui/sonner";
import type { RelayApi } from "@/relay/client";
import { RelayApiProvider } from "@/relay/RelayApiContext";
import { WishFormStep } from "./WishFormStep";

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

vi.mock("@/images/resize", async (orig) => ({
  ...(await orig<typeof import("@/images/resize")>()),
  prepareImage: async () => ({
    original: new Blob(["o"], { type: "image/jpeg" }),
    thumb: new Blob(["t"], { type: "image/jpeg" }),
  }),
}));

function renderForm(
  data: Collection = collection([]),
  cand: Candidate | null = candidate,
  already = false,
) {
  const api = { addWishlistItem: vi.fn(async () => ({ itemId: "i1", already })) };
  const relay = {
    lookup: vi.fn(),
    fetchImage: vi.fn(async () => new Blob(["img"], { type: "image/jpeg" })),
    uploadImage: vi.fn(async () => "key"),
    signImages: vi.fn(),
    backupStatus: vi.fn(),
  } satisfies RelayApi;
  const onSaved = vi.fn();
  render(
    <CollectionApiProvider api={api as unknown as CollectionApi}>
      <RelayApiProvider api={relay}>
        <WishFormStep
          candidate={cand}
          searched={null}
          collection={data}
          onSaved={onSaved}
          onBack={() => {}}
        />
        <Toaster />
      </RelayApiProvider>
    </CollectionApiProvider>,
  );
  return { api, onSaved, user: userEvent.setup() };
}

// 1つ目の版の JAN を候補と同じにする
const withJan = (w: Work): Work => ({
  ...w,
  editions: w.editions.map((e, i) => (i === 0 ? { ...e, jan: candidate.jan } : e)),
});

test("候補のタイトルから機種の語を除き、機種を選び、メモを付けて追加する", async () => {
  const { api, onSaved, user } = renderForm();
  expect(screen.getByLabelText("タイトル")).toHaveValue("星降る丘");
  expect(screen.getByRole("combobox", { name: "機種" })).toHaveTextContent("Nintendo Switch");
  await user.type(screen.getByLabelText("メモ"), "安ければ");
  await user.click(screen.getByRole("button", { name: "購入予定に追加" }));
  expect(await screen.findByText("購入予定に追加しました")).toBeInTheDocument();
  expect(api.addWishlistItem).toHaveBeenCalledWith({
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
    memo: "安ければ",
  });
  expect(onSaved).toHaveBeenCalled();
});

test("持っている版と同じ JAN だと「もう持っています」と出し、選べば追加できる", async () => {
  const { api, user } = renderForm(
    collection([withJan(work("w1", "星降る丘", [{ pf: "sw", copies: 2 }]))]),
  );
  const button = screen.getByRole("button", { name: "購入予定に追加" });
  expect(button).toBeDisabled();
  await user.click(
    screen.getByRole("radio", { name: "「星降る丘」Nintendo Switch（2本持っています）" }),
  );
  expect(
    screen.getByText("もう持っています（2本）。それでも購入予定に追加できます。"),
  ).toBeInTheDocument();
  await user.click(button);
  await waitFor(() => expect(api.addWishlistItem).toHaveBeenCalled());
  expect(api.addWishlistItem).toHaveBeenCalledWith({
    target: { kind: "edition", editionId: "w1-e0" },
    memo: "",
  });
});

test("購入予定にある版は選べない", async () => {
  const data = collection([withJan(work("w1", "星降る丘", [{ pf: "sw", copies: 0 }]))]);
  data.wishlistEditionIds = ["w1-e0"];
  renderForm(data);
  const option = screen.getByRole("radio", {
    name: "「星降る丘」Nintendo Switch（もう購入予定に入っています）",
  });
  expect(option).toBeDisabled();
  const group = screen.getByRole("group", { name: "登録先" });
  expect(within(group).getByRole("radio", { name: "新しい作品として追加" })).toBeEnabled();
});

test("もう購入予定に入っていたら、そう知らせる", async () => {
  const { user } = renderForm(collection([]), candidate, true);
  await user.click(screen.getByRole("button", { name: "購入予定に追加" }));
  expect(await screen.findByText("もう購入予定に入っています")).toBeInTheDocument();
});

test("もう購入予定に入っていたら、入力したメモは保存していないと知らせる", async () => {
  const { onSaved, user } = renderForm(collection([]), candidate, true);
  await user.type(screen.getByLabelText("メモ"), "安ければ");
  await user.click(screen.getByRole("button", { name: "購入予定に追加" }));
  expect(
    await screen.findByText(
      "もう購入予定に入っています。入力したメモは保存していないので、購入予定の画面で直してください",
    ),
  ).toBeInTheDocument();
  expect(onSaved).toHaveBeenCalled();
});

// 版の目印（イシュー #77）
const limited: Candidate = {
  ...candidate,
  title: "【初回限定版】星降る丘 -Switch",
  rawTitle: "【新品】【初回限定版】星降る丘 -Switch",
  jan: "4902370548501",
};

test("候補の版の目印は、タイトルではなく版の名前に入れて追加する", async () => {
  const { api, onSaved, user } = renderForm(collection([]), limited);
  expect(screen.getByLabelText("タイトル")).toHaveValue("星降る丘");
  expect(screen.getByLabelText("版の名前")).toHaveValue("初回限定版");
  await user.click(screen.getByRole("button", { name: "購入予定に追加" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(api.addWishlistItem).toHaveBeenCalledWith(
    expect.objectContaining({
      target: {
        kind: "new",
        title: "星降る丘",
        edition: expect.objectContaining({ editionName: "初回限定版", jan: "4902370548501" }),
      },
    }),
  );
});

test("通常版を持っていると、限定版はその作品の別の版として追加できる", async () => {
  const { api, onSaved, user } = renderForm(
    collection([withJan(work("w1", "星降る丘", [{ pf: "sw", copies: 1 }]))]),
    limited,
  );
  await user.click(screen.getByRole("radio", { name: "「星降る丘」の別の版として追加" }));
  await user.click(screen.getByRole("button", { name: "購入予定に追加" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(api.addWishlistItem).toHaveBeenCalledWith(
    expect.objectContaining({
      target: {
        kind: "work",
        workId: "w1",
        edition: expect.objectContaining({ editionName: "初回限定版" }),
      },
    }),
  );
});
