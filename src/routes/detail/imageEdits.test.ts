import type { CollectionApi, CopyInput, EditionInput } from "@/collection/api";
import type { ImageCodec } from "@/images/resize";
import type { RelayApi } from "@/relay/client";
import {
  NO_RELAY,
  saveConsoleModelEdit,
  saveCopyEdit,
  saveEditionEdit,
  saveUnitEdit,
} from "./imageEdits";

const codec: ImageCodec = {
  decode: async () => ({ width: 100, height: 100, close: () => {} }),
  encode: async (_img, size) => new Blob([`${size.width}`], { type: "image/jpeg" }),
};

function fakeApi() {
  return {
    updateCopy: vi.fn(async () => {}),
    updateConsoleUnit: vi.fn(async () => {}),
    updateEdition: vi.fn(async () => {}),
    updateConsoleModel: vi.fn(async () => {}),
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

const copy: CopyInput = {
  format: "package",
  condition: 4,
  hasBox: true,
  hasManual: false,
  memo: "",
};
const edition: EditionInput = { platformId: "sw", editionName: null, jan: null };
const files = () => [new File(["a"], "a.jpg"), new File(["b"], "b.jpg")];

test("saveCopyEdit：新しい写真を1枚ずつ保存して updateCopy に渡す", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  await saveCopyEdit(deps(api, relay), "c1", copy, { removeIds: ["p1"], addFiles: files() });
  expect(relay.uploadImage).toHaveBeenCalledTimes(2);
  expect(api.updateCopy).toHaveBeenCalledWith("c1", copy, {
    removeIds: ["p1"],
    addKeys: ["key-1", "key-2"],
  });
});

test("saveCopyEdit：ダウンロード版は保存せず、空の変更を渡す", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  const input = { ...copy, format: "download" as const };
  await saveCopyEdit(deps(api, relay), "c1", input, { removeIds: ["p1"], addFiles: files() });
  expect(relay.uploadImage).not.toHaveBeenCalled();
  expect(api.updateCopy).toHaveBeenCalledWith("c1", input, { removeIds: [], addKeys: [] });
});

test("saveCopyEdit：2枚目の保存に失敗したら投げて、updateCopy を呼ばない", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  relay.uploadImage.mockResolvedValueOnce("key-1").mockRejectedValueOnce(new Error("壊れた"));
  await expect(
    saveCopyEdit(deps(api, relay), "c1", copy, { removeIds: [], addFiles: files() }),
  ).rejects.toThrow("画像を保存できませんでした：壊れた");
  expect(api.updateCopy).not.toHaveBeenCalled();
});

test("saveCopyEdit：新しい写真があって中継役がなければ NO_RELAY で投げる", async () => {
  const api = fakeApi();
  await expect(
    saveCopyEdit(deps(api, null), "c1", copy, { removeIds: [], addFiles: files() }),
  ).rejects.toThrow(NO_RELAY);
  expect(api.updateCopy).not.toHaveBeenCalled();
});

test("saveCopyEdit：保存するものがなければ中継役なしでも updateCopy を呼ぶ", async () => {
  const api = fakeApi();
  await saveCopyEdit(deps(api, null), "c1", copy, { removeIds: ["p1"], addFiles: [] });
  expect(api.updateCopy).toHaveBeenCalledWith("c1", copy, { removeIds: ["p1"], addKeys: [] });
});

test("saveUnitEdit：updateConsoleUnit に同じ形で渡す", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  const unit = { condition: 3, hasBox: false, hasManual: false, memo: "" } as never;
  await saveUnitEdit(deps(api, relay), "u1", unit, { removeIds: ["p9"], addFiles: files() });
  expect(api.updateConsoleUnit).toHaveBeenCalledWith("u1", unit, {
    removeIds: ["p9"],
    addKeys: ["key-1", "key-2"],
  });
});

test("saveEditionEdit：saved は keep", async () => {
  const api = fakeApi();
  await saveEditionEdit(deps(api, null), "e1", edition, { kind: "saved" }, "old", true);
  expect(api.updateEdition).toHaveBeenCalledWith("e1", edition, { kind: "keep" }, true);
});

test("saveEditionEdit：null で savedKey なしは keep、ありは外す", async () => {
  const api = fakeApi();
  await saveEditionEdit(deps(api, null), "e1", edition, null, null, null);
  expect(api.updateEdition).toHaveBeenLastCalledWith("e1", edition, { kind: "keep" }, null);
  await saveEditionEdit(deps(api, null), "e1", edition, null, "old", false);
  expect(api.updateEdition).toHaveBeenLastCalledWith(
    "e1",
    edition,
    { kind: "set", imageKey: null },
    false,
  );
});

test("saveEditionEdit：URL の画像は取り込んで保存し set で渡す", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  await saveEditionEdit(
    deps(api, relay),
    "e1",
    edition,
    { kind: "url", url: "https://img.test/a.jpg" },
    null,
    null,
  );
  expect(relay.fetchImage).toHaveBeenCalledWith("https://img.test/a.jpg");
  expect(api.updateEdition).toHaveBeenCalledWith(
    "e1",
    edition,
    { kind: "set", imageKey: "key-1" },
    null,
  );
});

test("saveEditionEdit：保存に失敗したら投げて、updateEdition を呼ばない", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  relay.fetchImage.mockRejectedValueOnce(new Error("取れない"));
  await expect(
    saveEditionEdit(
      deps(api, relay),
      "e1",
      edition,
      { kind: "url", url: "https://img.test/a.jpg" },
      null,
      null,
    ),
  ).rejects.toThrow("画像を保存できませんでした：取れない");
  expect(api.updateEdition).not.toHaveBeenCalled();
});

test("saveEditionEdit：画像があって中継役がなければ NO_RELAY", async () => {
  const api = fakeApi();
  await expect(
    saveEditionEdit(
      deps(api, null),
      "e1",
      edition,
      { kind: "file", file: new Blob(["x"]) },
      null,
      null,
    ),
  ).rejects.toThrow(NO_RELAY);
  expect(api.updateEdition).not.toHaveBeenCalled();
});

test("saveConsoleModelEdit：同じ規則の ImageChange を渡す", async () => {
  const api = fakeApi();
  const relay = fakeRelay();
  const model = { name: "m" } as never;
  await saveConsoleModelEdit(deps(api, relay), "m1", model, { kind: "saved" }, "old");
  expect(api.updateConsoleModel).toHaveBeenLastCalledWith("m1", model, { kind: "keep" });
  await saveConsoleModelEdit(deps(api, relay), "m1", model, null, "old");
  expect(api.updateConsoleModel).toHaveBeenLastCalledWith("m1", model, {
    kind: "set",
    imageKey: null,
  });
  await saveConsoleModelEdit(
    deps(api, relay),
    "m1",
    model,
    { kind: "file", file: new Blob(["x"]) },
    null,
  );
  expect(api.updateConsoleModel).toHaveBeenLastCalledWith("m1", model, {
    kind: "set",
    imageKey: "key-1",
  });
});
