import { randomUUID } from "node:crypto";
import { afterEach, expect, test } from "vitest";
import { fetchAllRows } from "../../relay/src/backup/supabase-rest";
import { takeSnapshot } from "../../relay/src/backup/tables";
import { referencedImages } from "../../relay/src/images/references";
import { createUser } from "../../scripts/create-user";
import { createCollectionApi } from "../../src/collection/api";
import { createUserTracker, secretKey, signedInClient, uniqueEmail, url } from "./helpers";

const password = "correct-horse-battery";
const users = createUserTracker();
afterEach(() => users.cleanup());

async function setup() {
  const email = uniqueEmail();
  const { userId } = await createUser({ url, secretKey, email, password });
  users.track(userId);
  const client = await signedInClient(email, password);
  return { userId, client, api: createCollectionApi(client) };
}

const edition = (platformId: string) => ({ platformId, editionName: null, jan: null });
const pkg = { format: "package", condition: 4, hasBox: true, hasManual: false, memo: "" } as const;

test("fetchCollection は作品・版・1本・ゲーム機・購入予定の版IDを読める", async () => {
  const { client, api } = await setup();
  const { data: platforms } = await client
    .from("platforms")
    .select("id")
    .order("sort_order")
    .limit(1);
  const platformId = platforms![0].id as string;
  const { data: w } = await client
    .from("works")
    .insert({ title: "テスト作品" })
    .select("id")
    .single();
  const editionId = await api.addEdition(w!.id, edition(platformId), pkg);
  const { data: model } = await client
    .from("console_models")
    .insert({ platform_id: platformId, model_number: "X1" })
    .select("id")
    .single();
  await api.addConsoleUnit(model!.id, {
    condition: 3,
    hasBox: true,
    hasManual: true,
    hasAccessories: false,
    memo: "",
  });
  const { data: w2 } = await client
    .from("works")
    .insert({ title: "予定作品" })
    .select("id")
    .single();
  const { data: e2 } = await client
    .from("editions")
    .insert({ work_id: w2!.id, platform_id: platformId })
    .select("id")
    .single();
  await client.from("wishlist_items").insert({ edition_id: e2!.id });

  const c = await api.fetchCollection();
  expect(c.platforms).toHaveLength(30);
  const found = c.works.find((x) => x.id === w!.id)!;
  expect(found.title).toBe("テスト作品");
  expect(found.editions[0]).toMatchObject({
    id: editionId,
    platformId,
    editionName: null,
    jan: null,
  });
  expect(found.editions[0].copies[0]).toMatchObject({
    format: "package",
    condition: 4,
    hasBox: true,
    hasManual: false,
  });
  expect(c.consoleModels[0]).toMatchObject({ modelNumber: "X1" });
  expect(c.consoleModels[0].units[0]).toMatchObject({ condition: 3, hasAccessories: false });
  expect(c.wishlistEditionIds).toEqual([e2!.id]);
});

test("deleteCopy・moveEdition・addEdition が関数を呼び、結果を返す", async () => {
  const { client, api } = await setup();
  const { data: platforms } = await client
    .from("platforms")
    .select("id")
    .order("sort_order")
    .limit(1);
  const platformId = platforms![0].id as string;
  const { data: w } = await client.from("works").insert({ title: "元" }).select("id").single();
  const e1 = await api.addEdition(w!.id, edition(platformId), pkg);
  const e2 = await api.addEdition(w!.id, edition(platformId), { format: "download", memo: "" });

  const newWorkId = await api.moveEdition(e2, null);
  expect(newWorkId).not.toBe(w!.id);

  const copies = (await api.fetchCollection()).works.flatMap((x) =>
    x.editions.flatMap((e) => e.copies),
  );
  const copyOf = (editionId: string) => copies.find((c) => c.editionId === editionId)!;
  expect(await api.deleteCopy(copyOf(e2).id)).toBe("work");
  expect(await api.deleteCopy(copyOf(e1).id)).toBe("work");
});

test("deleteCopy で消えた版が代表だった画像は、代表から外れて中継役の削除の対象になる（#59）", async () => {
  const { userId, client, api } = await setup();
  const { data: platforms } = await client
    .from("platforms")
    .select("id")
    .order("sort_order")
    .limit(2);
  const [first, second] = platforms!.map((p) => p.id as string);
  const oldKey = `old-${randomUUID()}`;
  const otherKey = `other-${randomUUID()}`;
  const { data: w } = await client
    .from("works")
    .insert({ title: "代表", cover_image_key: oldKey })
    .select("id")
    .single();
  const { data: e1 } = await client
    .from("editions")
    .insert({ work_id: w!.id, platform_id: first, image_key: oldKey })
    .select("id")
    .single();
  const { error } = await client
    .from("editions")
    .insert({ work_id: w!.id, platform_id: second, image_key: otherKey });
  expect(error).toBeNull();
  const { data: c } = await client
    .from("copies")
    .insert({
      edition_id: e1!.id,
      format: "package",
      condition: 3,
      has_box: true,
      has_manual: true,
    })
    .select("id")
    .single();

  expect(await api.deleteCopy(c!.id)).toBe("edition");

  const { data: after } = await client
    .from("works")
    .select("cover_image_key")
    .eq("id", w!.id)
    .single();
  expect(after!.cover_image_key).toBe(otherKey);
  const snapshot = await takeSnapshot(
    (table) => fetchAllRows(table, { supabaseUrl: url, secretKey, fetch: globalThis.fetch }),
    new Date(),
  );
  const refs = referencedImages(snapshot);
  expect(refs.has(`${userId}/${oldKey}`)).toBe(false);
  expect(refs.has(`${userId}/${otherKey}`)).toBe(true);
});

test("fetchCollection は max_rows（1000）を超える作品も取りこぼさない", async () => {
  const { client, api } = await setup();
  const { error } = await client
    .from("works")
    .insert(Array.from({ length: 1001 }, (_, i) => ({ title: `作品${i}` })));
  expect(error).toBeNull();

  const c = await api.fetchCollection();
  expect(c.works).toHaveLength(1001);
});

test("存在しない1本を updateCopy すると、成功扱いにせず失敗する", async () => {
  const { api } = await setup();
  await expect(api.updateCopy(randomUUID(), pkg)).rejects.toThrow(
    "対象が見つかりません。ほかの画面で消された可能性があります。",
  );
});
