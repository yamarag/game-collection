import type { SupabaseClient } from "@supabase/supabase-js";
import { createSettingsApi } from "./api";

type Result = { data?: unknown; error: { message: string; code?: string } | null };

// from(table) の insert / update / upsert / select と rpc を記録する偽クライアント
function fakeClient(result: Result = { data: null, error: null }) {
  const single = vi.fn(async () => result);
  const maybeSingle = vi.fn(async () => result);
  const select = vi.fn(() => ({ single, maybeSingle, then: undefined }));
  const updateSelect = vi.fn(async () => ({ data: [{ id: "p1" }], error: result.error }));
  const eq = vi.fn(() => ({ select: updateSelect }));
  const insert = vi.fn(() => ({ select }));
  const update = vi.fn(() => ({ eq }));
  const upsert = vi.fn(async () => result);
  const from = vi.fn(() => ({ insert, update, upsert, select }));
  const rpc = vi.fn(async () => result);
  return {
    client: { from, rpc } as unknown as SupabaseClient,
    from,
    insert,
    update,
    upsert,
    eq,
    rpc,
    updateSelect,
  };
}

test("fetchSourcePriority は行がなければ初期の順を返す", async () => {
  const { client } = fakeClient({ data: null, error: null });
  expect(await createSettingsApi(client).fetchSourcePriority()).toEqual([
    "rakuten",
    "yahoo",
    "igdb",
  ]);
});

test("fetchSourcePriority は保存された順を整えて返す", async () => {
  const { client } = fakeClient({ data: { source_priority: ["igdb", "x"] }, error: null });
  expect(await createSettingsApi(client).fetchSourcePriority()).toEqual([
    "igdb",
    "rakuten",
    "yahoo",
  ]);
});

test("saveSourcePriority は owner_id で upsert する", async () => {
  const { client, from, upsert } = fakeClient();
  await createSettingsApi(client).saveSourcePriority(["yahoo", "rakuten", "igdb"]);
  expect(from).toHaveBeenCalledWith("user_settings");
  expect(upsert).toHaveBeenCalledWith(
    { source_priority: ["yahoo", "rakuten", "igdb"] },
    { onConflict: "owner_id" },
  );
});

test("addPlatform は名前と略称の前後の空白を除いて送り、作った ID を返す", async () => {
  const { client, insert } = fakeClient({ data: { id: "new" }, error: null });
  const id = await createSettingsApi(client).addPlatform(
    { name: "  メガCD ", shortLabel: " MCD ", color: "magenta" },
    31,
  );
  expect(id).toBe("new");
  expect(insert).toHaveBeenCalledWith({
    name: "メガCD",
    short_label: "MCD",
    color: "magenta",
    sort_order: 31,
  });
});

test("updatePlatform は名前・略称・色を送る", async () => {
  const { client, update, eq } = fakeClient();
  await createSettingsApi(client).updatePlatform("p1", {
    name: " Switch ",
    shortLabel: "SW",
    color: "red",
  });
  expect(update).toHaveBeenCalledWith({ name: "Switch", short_label: "SW", color: "red" });
  expect(eq).toHaveBeenCalledWith("id", "p1");
});

test("updatePlatform が0行しか当たらないときは見つからないエラー", async () => {
  const { client, updateSelect } = fakeClient();
  updateSelect.mockResolvedValueOnce({ data: [], error: null });
  await expect(
    createSettingsApi(client).updatePlatform("p1", { name: "a", shortLabel: "a", color: "red" }),
  ).rejects.toThrow("対象が見つかりません");
});

test("一意制約のエラーは「同じ名前の機種がすでにあります」", async () => {
  const { client } = fakeClient({
    data: null,
    error: { message: "duplicate key value", code: "23505" },
  });
  await expect(
    createSettingsApi(client).addPlatform({ name: "PSP", shortLabel: "PSP", color: "blue" }, 1),
  ).rejects.toThrow("同じ名前の機種がすでにあります");
});

test("reorderPlatforms は reorder_platforms に ID の並びを渡す", async () => {
  const { client, rpc } = fakeClient();
  await createSettingsApi(client).reorderPlatforms(["b", "a"]);
  expect(rpc).toHaveBeenCalledWith("reorder_platforms", { p_ids: ["b", "a"] });
});

test("reorderPlatforms の P0002 は、読み込み直しを促す文にする", async () => {
  const { client } = fakeClient({
    data: null,
    error: { message: "platform ids do not match", code: "P0002" },
  });
  await expect(createSettingsApi(client).reorderPlatforms(["a"])).rejects.toThrow(
    "読み込み直してください",
  );
});
