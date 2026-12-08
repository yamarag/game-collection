import type { CollectionApi, ConsoleRegistration, SoftwareRegistration } from "@/collection/api";
import type { ImageCodec } from "@/images/resize";
import type { RelayApi } from "@/relay/client";
import { saveRegistration, type RegistrationDraft } from "./save";

const codec: ImageCodec = {
  decode: async () => ({ width: 100, height: 100, close: () => {} }),
  encode: async (_img, size) => new Blob([`${size.width}`], { type: "image/jpeg" }),
};

function fakeApi() {
  return {
    registerSoftware: vi.fn<
      (input: SoftwareRegistration) => Promise<{ workId: string; editionId: string }>
    >(async () => ({ workId: "w1", editionId: "e1" })),
    registerConsole: vi.fn<(input: ConsoleRegistration) => Promise<{ modelId: string }>>(
      async () => ({ modelId: "m1" }),
    ),
    registerPurchase: vi.fn<
      (id: string, input: SoftwareRegistration) => Promise<{ workId: string; editionId: string }>
    >(async () => ({ workId: "w1", editionId: "e1" })),
  };
}

function fakeRelay() {
  let n = 0;
  return {
    lookup: vi.fn(),
    fetchImage: vi.fn(async () => new Blob(["cover"], { type: "image/png" })),
    uploadImage: vi.fn(async () => `key-${++n}`),
    signImages: vi.fn(),
    backupStatus: vi.fn(),
  } satisfies RelayApi;
}

const deps = (api: ReturnType<typeof fakeApi>, relay: RelayApi | null) => ({
  api: api as unknown as CollectionApi,
  relay,
  codec,
});

const softDraft = (over: Partial<Extract<RegistrationDraft, { kind: "soft" }>> = {}) =>
  ({
    kind: "soft",
    target: { kind: "new" },
    title: "星降る丘",
    edition: { platformId: "sw", editionName: null, jan: "4902370548495" },
    copy: { format: "package", condition: 4, hasBox: true, hasManual: false, memo: "" },
    source: "yahoo",
    sourceRef: "shop_123",
    cover: { kind: "url", url: "https://img.test/a.jpg" },
    photos: [],
    ...over,
  }) satisfies RegistrationDraft;

test("写真を順に保存してから、パッケージ画像と写真のキーを registerSoftware に渡す", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  const result = await saveRegistration(
    deps(api, relay),
    softDraft({ photos: [new Blob(["p1"]), new Blob(["p2"])] }),
  );
  expect(result).toEqual({ coverFailed: false });
  expect(relay.uploadImage).toHaveBeenCalledTimes(3);
  expect(api.registerSoftware).toHaveBeenCalledWith({
    target: {
      kind: "new",
      title: "星降る丘",
      edition: {
        platformId: "sw",
        editionName: null,
        jan: "4902370548495",
        imageKey: "key-3",
        source: "yahoo",
        sourceRef: "shop_123",
      },
    },
    copy: { format: "package", condition: 4, hasBox: true, hasManual: false, memo: "" },
    photoKeys: ["key-1", "key-2"],
  });
});

test("写真の保存に1枚でも失敗したら登録しない", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  relay.uploadImage
    .mockResolvedValueOnce("key-1")
    .mockRejectedValueOnce(new Error("画像が大きすぎます"));
  await expect(
    saveRegistration(deps(api, relay), softDraft({ photos: [new Blob(["p1"]), new Blob(["p2"])] })),
  ).rejects.toThrow("写真を保存できませんでした：画像が大きすぎます");
  expect(api.registerSoftware).not.toHaveBeenCalled();
});

test("ダウンロードなら写真を送らず photoKeys は空", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  await saveRegistration(
    deps(api, relay),
    softDraft({
      cover: null,
      copy: { format: "download", memo: "" },
      photos: [new Blob(["p1"]), new Blob(["p2"])],
    }),
  );
  expect(relay.uploadImage).not.toHaveBeenCalled();
  expect(api.registerSoftware.mock.calls[0]?.[0]).toMatchObject({ photoKeys: [] });
});

test("パッケージ画像の保存に失敗しても imageKey null で登録し coverFailed を返す", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  relay.fetchImage.mockRejectedValueOnce(new Error("画像を取り込めませんでした"));
  const result = await saveRegistration(deps(api, relay), softDraft());
  expect(result).toEqual({ coverFailed: true });
  expect(api.registerSoftware.mock.calls[0]?.[0]).toMatchObject({
    target: { kind: "new", edition: { imageKey: null } },
  });
});

test("作品に別の版として追加するときは、新しい版にパッケージ画像を付ける", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  await saveRegistration(
    deps(api, relay),
    softDraft({ target: { kind: "work", workId: "w9", title: "星降る丘", score: 1 } }),
  );
  expect(api.registerSoftware.mock.calls[0]?.[0]).toMatchObject({
    target: { kind: "work", workId: "w9", edition: { imageKey: "key-1", source: "yahoo" } },
  });
});

test("既存の版への追加ではパッケージ画像を保存しない", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  await saveRegistration(
    deps(api, relay),
    softDraft({
      target: {
        kind: "edition",
        editionId: "e9",
        workTitle: "星降る丘",
        platformId: "sw",
        copies: 1,
        wishlisted: false,
      },
    }),
  );
  expect(relay.fetchImage).not.toHaveBeenCalled();
  expect(relay.uploadImage).not.toHaveBeenCalled();
  expect(api.registerSoftware.mock.calls[0]?.[0]).toMatchObject({
    target: { kind: "edition", editionId: "e9" },
  });
});

test("中継役がなければ画像なしで登録する", async () => {
  const api = fakeApi();
  const result = await saveRegistration(deps(api, null), softDraft());
  expect(result).toEqual({ coverFailed: false });
  expect(api.registerSoftware.mock.calls[0]?.[0]).toMatchObject({
    target: { kind: "new", edition: { imageKey: null } },
  });
});

test("ゲーム機は registerConsole を呼ぶ", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  await saveRegistration(deps(api, relay), {
    kind: "console",
    target: { kind: "new" },
    model: { platformId: "sw", modelNumber: "HEG-001", colorEdition: "ホワイト", jan: null },
    unit: { condition: 5, hasBox: true, hasManual: true, hasAccessories: true, memo: "" },
    source: "manual",
    sourceRef: null,
    cover: null,
    photos: [new Blob(["p1"])],
  });
  expect(api.registerSoftware).not.toHaveBeenCalled();
  expect(api.registerConsole).toHaveBeenCalledWith({
    target: {
      kind: "new",
      model: {
        platformId: "sw",
        modelNumber: "HEG-001",
        colorEdition: "ホワイト",
        jan: null,
        imageKey: null,
        source: "manual",
        sourceRef: null,
      },
    },
    unit: { condition: 5, hasBox: true, hasManual: true, hasAccessories: true, memo: "" },
    photoKeys: ["key-1"],
  });
});

test("ゲーム機の既存の機種の情報に1台足す", async () => {
  const api = fakeApi();
  await saveRegistration(deps(api, fakeRelay()), {
    kind: "console",
    target: { kind: "model", modelId: "m9", platformId: "sw", units: 1 },
    model: { platformId: "sw", modelNumber: null, colorEdition: null, jan: null },
    unit: { condition: 3, hasBox: false, hasManual: false, hasAccessories: false, memo: "" },
    source: "manual",
    sourceRef: null,
    cover: null,
    photos: [],
  });
  expect(api.registerConsole.mock.calls[0]?.[0]).toMatchObject({
    target: { kind: "model", modelId: "m9" },
    photoKeys: [],
  });
});

test("wishlistItemId があれば registerPurchase を呼び、registerSoftware は呼ばない", async () => {
  const api = fakeApi();
  await saveRegistration(
    deps(api, fakeRelay()),
    softDraft({
      target: {
        kind: "edition",
        editionId: "e1",
        workTitle: "星降る丘",
        platformId: "sw",
        copies: 0,
        wishlisted: true,
      },
      wishlistItemId: "i1",
    }),
  );
  expect(api.registerSoftware).not.toHaveBeenCalled();
  expect(api.registerPurchase).toHaveBeenCalledWith("i1", {
    target: { kind: "edition", editionId: "e1" },
    copy: { format: "package", condition: 4, hasBox: true, hasManual: false, memo: "" },
    photoKeys: [],
  });
});

test("「買った」で別の版として登録するときも registerPurchase に新しい版を渡す", async () => {
  const api = fakeApi();
  await saveRegistration(
    deps(api, null),
    softDraft({
      target: { kind: "work", workId: "w1", title: "星降る丘", score: 1 },
      cover: null,
      wishlistItemId: "i1",
    }),
  );
  expect(api.registerPurchase).toHaveBeenCalledWith(
    "i1",
    expect.objectContaining({ target: expect.objectContaining({ kind: "work", workId: "w1" }) }),
  );
});
