import type { SupabaseClient } from "@supabase/supabase-js";
import { createCollectionApi, NotFoundError, type UnitInput } from "./api";

// from(table).update(row).eq("id", id).select("id") と insert(row)、rpc を記録する偽クライアント
function fakeTableClient(
  result: { error: { message: string } | null; data?: unknown } = { error: null },
) {
  const select = vi.fn(async () => ({ data: [{ id: "x" }], ...result }));
  const eq = vi.fn(() => ({ select }));
  const update = vi.fn(() => ({ eq }));
  const insert = vi.fn(async () => result);
  const from = vi.fn(() => ({ update, insert }));
  const rpc = vi.fn(async () => result);
  return { client: { from, rpc } as unknown as SupabaseClient, from, update, insert, eq, rpc };
}

test("1本を直すと、update_copy に内容と写真の変更を渡す（ダウンロードは状態を null）", async () => {
  const { client, rpc } = fakeTableClient();
  await createCollectionApi(client).updateCopy("c1", { format: "download", memo: "" }, undefined);
  expect(rpc).toHaveBeenCalledWith("update_copy", {
    p_copy_id: "c1",
    p_format: "download",
    p_condition: null,
    p_has_box: null,
    p_has_manual: null,
    p_memo: "",
    p_remove_photo_ids: [],
    p_add_photo_keys: [],
  });
});

test("1本を直すとき、外す写真のIDと足す写真のキーを渡す", async () => {
  const { client, rpc } = fakeTableClient();
  await createCollectionApi(client).updateCopy(
    "c1",
    { format: "package", condition: 3, hasBox: true, hasManual: false, memo: "m" },
    { removeIds: ["ph1"], addKeys: ["k1"] },
  );
  expect(rpc).toHaveBeenCalledWith("update_copy", {
    p_copy_id: "c1",
    p_format: "package",
    p_condition: 3,
    p_has_box: true,
    p_has_manual: false,
    p_memo: "m",
    p_remove_photo_ids: ["ph1"],
    p_add_photo_keys: ["k1"],
  });
});

test("1台を直すと、update_console_unit に内容と写真の変更を渡す", async () => {
  const { client, rpc } = fakeTableClient();
  const unit = { condition: 4, hasBox: true, hasManual: false, hasAccessories: true, memo: "m" };
  const api = createCollectionApi(client);
  await api.updateConsoleUnit("u1", unit as UnitInput, { removeIds: ["ph1"], addKeys: ["k1"] });
  expect(rpc).toHaveBeenCalledWith("update_console_unit", {
    p_unit_id: "u1",
    p_condition: 4,
    p_has_box: true,
    p_has_manual: false,
    p_has_accessories: true,
    p_memo: "m",
    p_remove_photo_ids: ["ph1"],
    p_add_photo_keys: ["k1"],
  });
  await api.updateConsoleUnit("u1", unit as UnitInput);
  expect(rpc).toHaveBeenLastCalledWith(
    "update_console_unit",
    expect.objectContaining({ p_remove_photo_ids: [], p_add_photo_keys: [] }),
  );
});

test("版を直すと、update_edition に画像の変更と代表の指定を渡す", async () => {
  const { client, rpc } = fakeTableClient();
  const input = { platformId: "p1", editionName: "限定版", jan: "4902370548495" };
  const api = createCollectionApi(client);
  await api.updateEdition("e1", input);
  expect(rpc).toHaveBeenLastCalledWith("update_edition", {
    p_edition_id: "e1",
    p_platform_id: "p1",
    p_edition_name: "限定版",
    p_jan: "4902370548495",
    p_set_image: false,
    p_image_key: null,
    p_cover: null,
  });
  await api.updateEdition("e1", input, { kind: "set", imageKey: null }, false);
  expect(rpc).toHaveBeenLastCalledWith("update_edition", {
    p_edition_id: "e1",
    p_platform_id: "p1",
    p_edition_name: "限定版",
    p_jan: "4902370548495",
    p_set_image: true,
    p_image_key: null,
    p_cover: false,
  });
});

test("機種を直すとき、画像を変えるときだけ image_key を送る", async () => {
  const { client, update } = fakeTableClient();
  const input = { platformId: "p1", modelNumber: "M", colorEdition: null, jan: null };
  const api = createCollectionApi(client);
  await api.updateConsoleModel("m1", input, { kind: "set", imageKey: "k" });
  expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ image_key: "k" }));
  await api.updateConsoleModel("m1", input, { kind: "keep" });
  expect(update).toHaveBeenLastCalledWith(
    expect.not.objectContaining({ image_key: expect.anything() }),
  );
  await api.updateConsoleModel("m1", input);
  expect(update).toHaveBeenLastCalledWith(
    expect.not.objectContaining({ image_key: expect.anything() }),
  );
  expect(update).toHaveBeenLastCalledWith(expect.not.objectContaining({ image_key: null }));
});

test("保存の関数が理由を英語で返したら、日本語の文にする", async () => {
  const dl = fakeTableClient({ error: { message: "download copies cannot have photos" } });
  await expect(
    createCollectionApi(dl.client).updateCopy("c1", { format: "download", memo: "" }),
  ).rejects.toThrow("保存できませんでした：ダウンロード版には写真を付けられません");
  const limit = fakeTableClient({ error: { message: "photo limit exceeded" } });
  await expect(
    createCollectionApi(limit.client).updateCopy("c1", { format: "download", memo: "" }),
  ).rejects.toThrow("保存できませんでした：写真は5枚までです");
});

test("更新の関数が P0002 を返したら NotFoundError", async () => {
  const { client } = fakeTableClient({
    error: { message: "copy not found", code: "P0002" } as { message: string },
  });
  await expect(
    createCollectionApi(client).updateCopy("c1", { format: "download", memo: "" }),
  ).rejects.toBeInstanceOf(NotFoundError);
});

test("パッケージの1本を足すと、版のIDと状態を送る", async () => {
  const { client, insert } = fakeTableClient();
  await createCollectionApi(client).addCopy("e1", {
    format: "package",
    condition: 4,
    hasBox: true,
    hasManual: false,
    memo: "m",
  });
  expect(insert).toHaveBeenCalledWith({
    edition_id: "e1",
    format: "package",
    condition: 4,
    has_box: true,
    has_manual: false,
    memo: "m",
  });
});

test("版と1本目を足すと、ダウンロードなら状態を null で関数に渡す", async () => {
  const { client, rpc } = fakeTableClient({ error: null, data: "new-edition" });
  const id = await createCollectionApi(client).addEdition(
    "w1",
    { platformId: "p1", editionName: null, jan: null },
    { format: "download", memo: "" },
  );
  expect(id).toBe("new-edition");
  expect(rpc).toHaveBeenCalledWith("add_edition", {
    p_work_id: "w1",
    p_platform_id: "p1",
    p_edition_name: null,
    p_jan: null,
    p_format: "download",
    p_condition: null,
    p_has_box: null,
    p_has_manual: null,
    p_memo: "",
  });
});

test("失敗は日本語の Error にして投げる", async () => {
  const { client } = fakeTableClient({ error: { message: "boom" } });
  await expect(createCollectionApi(client).updateWorkTitle("w1", "x")).rejects.toThrow(
    "保存できませんでした：boom",
  );
  await expect(createCollectionApi(client).moveEdition("e1", null)).rejects.toThrow(
    "保存できませんでした：boom",
  );
});

test("1本・1台を消すRPCが失敗したら、「削除できませんでした」で始まる", async () => {
  const { client } = fakeTableClient({ error: { message: "boom" } });
  const api = createCollectionApi(client);
  await expect(api.deleteCopy("c1")).rejects.toThrow(/^削除できませんでした：boom/);
  await expect(api.deleteConsoleUnit("u1")).rejects.toThrow(/^削除できませんでした：boom/);
});

test("RPC が P0002 を返したら、見つからない旨の日本語にする", async () => {
  const notFound = "対象が見つかりません。ほかの画面で消された可能性があります。";
  const { client } = fakeTableClient({
    error: { message: "copy not found", code: "P0002" } as { message: string },
  });
  const api = createCollectionApi(client);
  await expect(api.deleteCopy("c1")).rejects.toThrow(notFound);
  await expect(api.moveEdition("e1", null)).rejects.toThrow(notFound);
  // 画面が「見つからない」ときだけ読み直せるよう、ほかの失敗と見分けられる型にする
  await expect(api.registerPurchase("i1", purchaseInput)).rejects.toBeInstanceOf(NotFoundError);
});

const purchaseInput = {
  target: { kind: "edition" as const, editionId: "e1" },
  copy: { format: "download" as const, memo: "" },
  photoKeys: [],
};

const swEdition = { platformId: "sw", editionName: "限定版", jan: "4902370548495" };

test("registerSoftware：新しい作品は p_work_id・p_edition_id を null にして関数を呼ぶ", async () => {
  const { client, rpc } = fakeTableClient({
    error: null,
    data: { work_id: "w", edition_id: "e", copy_id: "c" },
  });
  const result = await createCollectionApi(client).registerSoftware({
    target: {
      kind: "new",
      title: "星降る丘",
      edition: { ...swEdition, imageKey: "k1", source: "rakuten", sourceRef: "4902370548495" },
    },
    copy: { format: "package", condition: 4, hasBox: true, hasManual: false, memo: "m" },
    photoKeys: ["p1"],
  });
  expect(result).toEqual({ workId: "w", editionId: "e" });
  expect(rpc).toHaveBeenCalledWith("register_software", {
    p_work_id: null,
    p_title: "星降る丘",
    p_edition_id: null,
    p_platform_id: "sw",
    p_edition_name: "限定版",
    p_jan: "4902370548495",
    p_image_key: "k1",
    p_source: "rakuten",
    p_source_ref: "4902370548495",
    p_format: "package",
    p_condition: 4,
    p_has_box: true,
    p_has_manual: false,
    p_memo: "m",
    p_photo_keys: ["p1"],
  });
});

test("registerSoftware：既存の作品への版は p_work_id を入れる", async () => {
  const { client, rpc } = fakeTableClient({
    error: null,
    data: { work_id: "w1", edition_id: "e", copy_id: "c" },
  });
  await createCollectionApi(client).registerSoftware({
    target: {
      kind: "work",
      workId: "w1",
      edition: { ...swEdition, imageKey: null, source: "manual", sourceRef: null },
    },
    copy: { format: "download", memo: "" },
    photoKeys: [],
  });
  expect(rpc).toHaveBeenCalledWith(
    "register_software",
    expect.objectContaining({
      p_work_id: "w1",
      p_title: null,
      p_edition_id: null,
      p_source: "manual",
    }),
  );
});

test("registerSoftware：既存の版への追加は p_edition_id だけを入れる", async () => {
  const { client, rpc } = fakeTableClient({
    error: null,
    data: { work_id: "w1", edition_id: "e1", copy_id: "c" },
  });
  const result = await createCollectionApi(client).registerSoftware({
    target: { kind: "edition", editionId: "e1" },
    copy: { format: "package", condition: 5, hasBox: false, hasManual: false, memo: "" },
    photoKeys: [],
  });
  expect(result).toEqual({ workId: "w1", editionId: "e1" });
  expect(rpc).toHaveBeenCalledWith("register_software", {
    p_work_id: null,
    p_title: null,
    p_edition_id: "e1",
    p_platform_id: null,
    p_edition_name: null,
    p_jan: null,
    p_image_key: null,
    p_source: null,
    p_source_ref: null,
    p_format: "package",
    p_condition: 5,
    p_has_box: false,
    p_has_manual: false,
    p_memo: "",
    p_photo_keys: [],
  });
});

test("registerSoftware：ダウンロードは状態・箱・説明書を null で送る", async () => {
  const { client, rpc } = fakeTableClient({
    error: null,
    data: { work_id: "w", edition_id: "e", copy_id: "c" },
  });
  await createCollectionApi(client).registerSoftware({
    target: { kind: "edition", editionId: "e1" },
    copy: { format: "download", memo: "dl" },
    photoKeys: [],
  });
  expect(rpc).toHaveBeenCalledWith(
    "register_software",
    expect.objectContaining({
      p_format: "download",
      p_condition: null,
      p_has_box: null,
      p_has_manual: null,
      p_memo: "dl",
    }),
  );
});

test("registerConsole：新しい機種の情報を作り、model_id を返す", async () => {
  const { client, rpc } = fakeTableClient({ error: null, data: { model_id: "m", unit_id: "u" } });
  const result = await createCollectionApi(client).registerConsole({
    target: {
      kind: "new",
      model: {
        platformId: "sw",
        modelNumber: "HEG-001",
        colorEdition: "ホワイト",
        jan: null,
        imageKey: "k",
        source: "yahoo",
        sourceRef: "code",
      },
    },
    unit: { condition: 4, hasBox: true, hasManual: false, hasAccessories: true, memo: "" },
    photoKeys: ["p"],
  });
  expect(result).toEqual({ modelId: "m" });
  expect(rpc).toHaveBeenCalledWith("register_console", {
    p_model_id: null,
    p_platform_id: "sw",
    p_model_number: "HEG-001",
    p_color_edition: "ホワイト",
    p_jan: null,
    p_image_key: "k",
    p_source: "yahoo",
    p_source_ref: "code",
    p_condition: 4,
    p_has_box: true,
    p_has_manual: false,
    p_has_accessories: true,
    p_memo: "",
    p_photo_keys: ["p"],
  });
});

test("registerConsole：既存の機種の情報への追加は p_model_id だけを入れる", async () => {
  const { client, rpc } = fakeTableClient({ error: null, data: { model_id: "m1", unit_id: "u" } });
  await createCollectionApi(client).registerConsole({
    target: { kind: "model", modelId: "m1" },
    unit: { condition: 2, hasBox: false, hasManual: false, hasAccessories: false, memo: "" },
    photoKeys: [],
  });
  expect(rpc).toHaveBeenCalledWith(
    "register_console",
    expect.objectContaining({ p_model_id: "m1", p_platform_id: null, p_image_key: null }),
  );
});

function fakeSettingsClient(row: { source_priority: string[] } | null) {
  const maybeSingle = vi.fn(async () => ({ data: row, error: null }));
  const select = vi.fn(() => ({ maybeSingle }));
  const from = vi.fn(() => ({ select }));
  return { client: { from } as unknown as SupabaseClient, from, select };
}

test("fetchSourcePriority：行がなければ既定の順", async () => {
  const { client, from } = fakeSettingsClient(null);
  expect(await createCollectionApi(client).fetchSourcePriority()).toEqual([
    "rakuten",
    "yahoo",
    "igdb",
  ]);
  expect(from).toHaveBeenCalledWith("user_settings");
});

test("fetchSourcePriority：保存した順を返し、知らない名前と重複は除く", async () => {
  const { client } = fakeSettingsClient({ source_priority: ["yahoo", "amazon", "igdb", "yahoo"] });
  expect(await createCollectionApi(client).fetchSourcePriority()).toEqual(["yahoo", "igdb"]);
});

test("fetchSourcePriority：知らない名前しかなければ既定の順", async () => {
  const { client } = fakeSettingsClient({ source_priority: ["amazon"] });
  expect(await createCollectionApi(client).fetchSourcePriority()).toEqual([
    "rakuten",
    "yahoo",
    "igdb",
  ]);
});

const newEdition = {
  platformId: "ps5",
  editionName: "限定版",
  jan: "4902370548495",
  imageKey: "k1",
  source: "rakuten" as const,
  sourceRef: "4902370548495",
};

test("addWishlistItem：新しい作品は p_work_id・p_edition_id を null にして関数を呼ぶ", async () => {
  const { client, rpc } = fakeTableClient({
    error: null,
    data: { work_id: "w", edition_id: "e", item_id: "i", already: false },
  });
  const result = await createCollectionApi(client).addWishlistItem({
    target: { kind: "new", title: "月の庭", edition: newEdition },
    memo: "安ければ",
  });
  expect(result).toEqual({ itemId: "i", already: false });
  expect(rpc).toHaveBeenCalledWith("add_wishlist_item", {
    p_work_id: null,
    p_title: "月の庭",
    p_edition_id: null,
    p_platform_id: "ps5",
    p_edition_name: "限定版",
    p_jan: "4902370548495",
    p_image_key: "k1",
    p_source: "rakuten",
    p_source_ref: "4902370548495",
    p_memo: "安ければ",
  });
});

test("addWishlistItem：既存の版は p_edition_id だけを入れ、already を返す", async () => {
  const { client, rpc } = fakeTableClient({
    error: null,
    data: { work_id: "w", edition_id: "e1", item_id: "i", already: true },
  });
  const result = await createCollectionApi(client).addWishlistItem({
    target: { kind: "edition", editionId: "e1" },
    memo: "",
  });
  expect(result).toEqual({ itemId: "i", already: true });
  expect(rpc).toHaveBeenCalledWith(
    "add_wishlist_item",
    expect.objectContaining({
      p_work_id: null,
      p_title: null,
      p_edition_id: "e1",
      p_platform_id: null,
    }),
  );
});

test("registerPurchase は register_software と同じ引数に p_wishlist_item_id を足して関数を呼ぶ", async () => {
  const { client, rpc } = fakeTableClient({
    error: null,
    data: { work_id: "w1", edition_id: "e2", copy_id: "c" },
  });
  const result = await createCollectionApi(client).registerPurchase("i1", {
    target: { kind: "work", workId: "w1", edition: newEdition },
    copy: { format: "download", memo: "" },
    photoKeys: [],
  });
  expect(result).toEqual({ workId: "w1", editionId: "e2" });
  expect(rpc).toHaveBeenCalledWith("register_purchase", {
    p_wishlist_item_id: "i1",
    p_work_id: "w1",
    p_title: null,
    p_edition_id: null,
    p_platform_id: "ps5",
    p_edition_name: "限定版",
    p_jan: "4902370548495",
    p_image_key: "k1",
    p_source: "rakuten",
    p_source_ref: "4902370548495",
    p_format: "download",
    p_condition: null,
    p_has_box: null,
    p_has_manual: null,
    p_memo: "",
    p_photo_keys: [],
  });
});

test("deleteWishlistItem は関数の戻り値を返す", async () => {
  const { client, rpc } = fakeTableClient({ error: null, data: "work" });
  expect(await createCollectionApi(client).deleteWishlistItem("i1")).toBe("work");
  expect(rpc).toHaveBeenCalledWith("delete_wishlist_item", { p_item_id: "i1" });
});

test("updateWishlistMemo はメモだけを直す", async () => {
  const { client, from, update, eq } = fakeTableClient();
  await createCollectionApi(client).updateWishlistMemo("i1", "中古で");
  expect(from).toHaveBeenCalledWith("wishlist_items");
  expect(update).toHaveBeenCalledWith({ memo: "中古で" });
  expect(eq).toHaveBeenCalledWith("id", "i1");
});
