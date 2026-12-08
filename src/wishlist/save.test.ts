import type { CollectionApi, WishlistTarget } from "@/collection/api";
import type { ImageCodec } from "@/images/resize";
import type { RelayApi } from "@/relay/client";
import { saveWishlistItem, type WishDraft } from "./save";

const codec: ImageCodec = {
  decode: async () => ({ width: 100, height: 100, close: () => {} }),
  encode: async (_img, size) => new Blob([`${size.width}`], { type: "image/jpeg" }),
};

function fakeApi(already = false) {
  return {
    addWishlistItem: vi.fn<
      (input: {
        target: WishlistTarget;
        memo: string;
      }) => Promise<{ itemId: string; already: boolean }>
    >(async () => ({ itemId: "i1", already })),
  };
}

function fakeRelay(upload: () => Promise<string> = async () => "key-1") {
  return {
    lookup: vi.fn(),
    fetchImage: vi.fn(async () => new Blob(["cover"], { type: "image/png" })),
    uploadImage: vi.fn(upload),
    signImages: vi.fn(),
    backupStatus: vi.fn(),
  } satisfies RelayApi;
}

const deps = (api: ReturnType<typeof fakeApi>, relay: RelayApi | null) => ({
  api: api as unknown as CollectionApi,
  relay,
  codec,
});

const draft = (over: Partial<WishDraft> = {}): WishDraft => ({
  target: { kind: "new" },
  title: "月の庭",
  edition: { platformId: "sw", editionName: null, jan: "4902370548495" },
  source: "yahoo",
  sourceRef: "shop_1",
  cover: { kind: "url", url: "https://img.test/a.jpg" },
  memo: "安ければ",
  ...over,
});

test("新しい作品はパッケージ画像を保存してから addWishlistItem に imageKey を渡す", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  expect(await saveWishlistItem(deps(api, relay), draft())).toEqual({
    already: false,
    coverFailed: false,
  });
  expect(relay.fetchImage).toHaveBeenCalledWith("https://img.test/a.jpg");
  expect(api.addWishlistItem).toHaveBeenCalledWith({
    target: {
      kind: "new",
      title: "月の庭",
      edition: {
        platformId: "sw",
        editionName: null,
        jan: "4902370548495",
        imageKey: "key-1",
        source: "yahoo",
        sourceRef: "shop_1",
      },
    },
    memo: "安ければ",
  });
});

test("似た作品の別の版として追加すると、その作品に版を作る", async () => {
  const api = fakeApi();
  await saveWishlistItem(
    deps(api, null),
    draft({ target: { kind: "work", workId: "w1", title: "月の庭", score: 1 }, cover: null }),
  );
  expect(api.addWishlistItem).toHaveBeenCalledWith(
    expect.objectContaining({
      target: expect.objectContaining({ kind: "work", workId: "w1" }),
    }),
  );
});

test("既存の版への追加では画像を保存しない", async () => {
  const api = fakeApi(true);
  const relay = fakeRelay();
  const result = await saveWishlistItem(
    deps(api, relay),
    draft({
      target: {
        kind: "edition",
        editionId: "e1",
        workTitle: "月の庭",
        platformId: "sw",
        copies: 1,
        wishlisted: false,
      },
    }),
  );
  expect(result).toEqual({ already: true, coverFailed: false });
  expect(relay.uploadImage).not.toHaveBeenCalled();
  expect(api.addWishlistItem).toHaveBeenCalledWith({
    target: { kind: "edition", editionId: "e1" },
    memo: "安ければ",
  });
});

test("パッケージ画像の保存に失敗しても imageKey null で追加し coverFailed を返す", async () => {
  const api = fakeApi();
  const relay = fakeRelay(async () => {
    throw new Error("boom");
  });
  expect(await saveWishlistItem(deps(api, relay), draft())).toEqual({
    already: false,
    coverFailed: true,
  });
  expect(api.addWishlistItem.mock.calls[0][0].target).toMatchObject({
    edition: { imageKey: null },
  });
});
