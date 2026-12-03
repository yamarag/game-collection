import type { SupabaseClient } from "@supabase/supabase-js";
import { createCollectionApi } from "./api";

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

test("パッケージからダウンロードに直すと、状態・箱・説明書を null で送る", async () => {
  const { client, from, update, eq } = fakeTableClient();
  await createCollectionApi(client).updateCopy("c1", { format: "download", memo: "" });
  expect(from).toHaveBeenCalledWith("copies");
  expect(update).toHaveBeenCalledWith({
    format: "download",
    condition: null,
    has_box: null,
    has_manual: null,
    memo: "",
  });
  expect(eq).toHaveBeenCalledWith("id", "c1");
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
});
