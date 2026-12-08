import { afterEach, expect, test } from "vitest";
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
  const { data: platforms } = await client
    .from("platforms")
    .select("id")
    .order("sort_order")
    .limit(1);
  return { api: createCollectionApi(client), platformId: platforms![0].id as string };
}

const edition = (platformId: string) => ({
  platformId,
  editionName: null,
  jan: "4902370548495",
  imageKey: null,
  source: "manual" as const,
  sourceRef: null,
});

test("addWishlistItem で入れた版は wishlist に出て、所持品の棚には出ない", async () => {
  const { api, platformId } = await setup();
  const { itemId, already } = await api.addWishlistItem({
    target: { kind: "new", title: "結合テストの購入予定", edition: edition(platformId) },
    memo: "安ければ",
  });
  expect(already).toBe(false);

  const collection = await api.fetchCollection();
  expect(collection.wishlist).toEqual([expect.objectContaining({ id: itemId, memo: "安ければ" })]);
  const editionId = collection.wishlist![0].editionId;
  expect(collection.wishlistEditionIds).toEqual([editionId]);
  // 1本もない版なので、所持品の棚（1本以上あるものだけ）には出ない
  expect(collection.works[0].editions[0].copies).toEqual([]);

  await api.updateWishlistMemo(itemId, "中古で");
  expect((await api.fetchCollection()).wishlist![0].memo).toBe("中古で");
});

test("registerPurchase で登録すると1本でき、購入予定から外れる", async () => {
  const { api, platformId } = await setup();
  const { itemId } = await api.addWishlistItem({
    target: { kind: "new", title: "買ったもの", edition: edition(platformId) },
    memo: "",
  });
  const before = await api.fetchCollection();
  const editionId = before.wishlist![0].editionId;

  await api.registerPurchase(itemId, {
    target: { kind: "edition", editionId },
    copy: { format: "download", memo: "" },
    photoKeys: [],
  });

  const after = await api.fetchCollection();
  expect(after.wishlist).toEqual([]);
  expect(after.works[0].editions[0].copies).toHaveLength(1);
});

test("deleteWishlistItem で1本もない版を外すと作品も消える", async () => {
  const { api, platformId } = await setup();
  const { itemId } = await api.addWishlistItem({
    target: { kind: "new", title: "やめたもの", edition: edition(platformId) },
    memo: "",
  });
  expect(await api.deleteWishlistItem(itemId)).toBe("work");
  const collection = await api.fetchCollection();
  expect(collection.works).toEqual([]);
  expect(collection.wishlist).toEqual([]);
});

test("まだない版を同時に何度入れても、作品・版・購入予定は1組だけできる", async () => {
  const { api, platformId } = await setup();
  const add = (memo: string) =>
    api.addWishlistItem({
      target: { kind: "new", title: "同時に入れたもの", edition: edition(platformId) },
      memo,
    });
  // 別々の端末から同時に入れたときと同じく、別々のトランザクションで並べて動かす
  const results = await Promise.all(["1", "2", "3", "4", "5"].map(add));

  expect(new Set(results.map((r) => r.itemId)).size).toBe(1);
  expect(results.filter((r) => !r.already)).toHaveLength(1);
  const collection = await api.fetchCollection();
  expect(collection.works).toHaveLength(1);
  expect(collection.works[0].editions).toHaveLength(1);
  expect(collection.wishlist).toHaveLength(1);
});
