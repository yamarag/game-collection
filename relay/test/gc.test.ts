import { env } from "cloudflare:test";
import { collectImageGarbage } from "../src/images/gc";
import { referencedImages } from "../src/images/references";
import type { BackupSnapshot } from "../src/backup/tables";
import { clearBucket } from "./helpers";

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse("2026-12-03T18:00:00Z");
const K1 = "11111111-1111-4111-8111-111111111111";
const K2 = "22222222-2222-4222-8222-222222222222";

afterEach(async () => {
  await clearBucket(env.IMAGES);
  await clearBucket(env.DATA);
});

async function putPair(owner: string, image: string, size = 10) {
  await env.IMAGES.put(`images/${owner}/${image}/original`, new Uint8Array(size));
  await env.IMAGES.put(`images/${owner}/${image}/thumb`, new Uint8Array(size / 2));
}

async function exists(owner: string, image: string): Promise<boolean> {
  return (await env.IMAGES.head(`images/${owner}/${image}/original`)) !== null;
}

async function orphans(): Promise<Record<string, string>> {
  const obj = await env.DATA.get("state/image-orphans.json");
  return obj ? obj.json() : {};
}

const gc = (referenced: string[], at: number) =>
  collectImageGarbage({
    images: env.IMAGES,
    data: env.DATA,
    referenced: new Set(referenced),
    now: new Date(at),
  });

test("referencedImages は画像の列から所有者つきで集める", () => {
  const snap = {
    version: 1,
    createdAt: "",
    tables: {
      platforms: [],
      works: [
        { owner_id: "a", cover_image_key: K1 },
        { owner_id: "a", cover_image_key: null },
      ],
      editions: [{ owner_id: "a", image_key: K2 }],
      copies: [],
      console_models: [{ owner_id: "b", image_key: K1 }],
      console_units: [],
      photos: [{ owner_id: "b", image_key: K2 }],
      wishlist_items: [],
      user_settings: [],
    },
  } as BackupSnapshot;
  expect([...referencedImages(snap)].sort()).toEqual([`a/${K1}`, `a/${K2}`, `b/${K1}`, `b/${K2}`]);
});

test("参照されない画像は初日に記録だけし、消さない", async () => {
  await putPair("user-a", K1);
  const res = await gc([], T0);
  expect(res).toMatchObject({ deleted: 0, marked: 1 });
  expect(await exists("user-a", K1)).toBe(true);
  expect(await orphans()).toEqual({ [`user-a/${K1}`]: new Date(T0).toISOString() });
});

test("30日たったら original と thumb を消し、記録から外す", async () => {
  await putPair("user-a", K1);
  await gc([], T0);
  await gc([], T0 + 29 * DAY);
  expect(await exists("user-a", K1)).toBe(true);
  const res = await gc([], T0 + 30 * DAY);
  expect(res.deleted).toBe(1);
  expect(await env.IMAGES.head(`images/user-a/${K1}/original`)).toBeNull();
  expect(await env.IMAGES.head(`images/user-a/${K1}/thumb`)).toBeNull();
  expect(await orphans()).toEqual({});
});

test("途中で参照が戻れば記録から外し、消さない", async () => {
  await putPair("user-a", K1);
  await gc([], T0);
  await gc([`user-a/${K1}`], T0 + 10 * DAY);
  expect(await orphans()).toEqual({});
  await gc([], T0 + 31 * DAY);
  expect(await exists("user-a", K1)).toBe(true);
});

test("参照されている画像には触れない", async () => {
  await putPair("user-a", K1);
  const res = await gc([`user-a/${K1}`], T0);
  expect(res).toMatchObject({ deleted: 0, marked: 0 });
  expect(await orphans()).toEqual({});
});

test("他の利用者の同じ imageKey は別の画像として扱う", async () => {
  await putPair("user-a", K1);
  await putPair("user-b", K1);
  await gc([`user-a/${K1}`], T0);
  expect(Object.keys(await orphans())).toEqual([`user-b/${K1}`]);
});

test("記録にあって R2 にないものは外す", async () => {
  await env.DATA.put(
    "state/image-orphans.json",
    JSON.stringify({ [`user-a/${K2}`]: new Date(T0).toISOString() }),
  );
  await gc([], T0 + DAY);
  expect(await orphans()).toEqual({});
});

// 1000件を超える一覧のテストの制限時間。
// R2 の一覧は1回に1000件までなので、カーソルで次のページを読むことを確かめるには1000件を超える
// オブジェクト（ここでは520組、1040件）を置く必要がある。時間はほぼすべて置く処理で、手元では
// 置くのに約2.4秒、gc 本体は約0.04秒だった（#56）。miniflare の R2 は書き込みを1件ずつ処理するので、
// Promise.all でまとめて置いても約2.0秒にしかならない。CI では5.2秒かかり、既定の5秒で時間切れになった。
// CI で混んでいるときの5倍以上の余裕をとり、ほかの重いテストとそろえて30秒にする。
const manyObjectsTimeout = 30_000;

test(
  "1000件を超える一覧もカーソルで最後まで見る",
  async () => {
    const keys = Array.from(
      { length: 520 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    for (const k of keys) await putPair("user-a", k, 2);
    const res = await gc([], T0);
    expect(res.marked).toBe(520);
  },
  manyObjectsTimeout,
);

test("totalBytes は残った画像の合計", async () => {
  await putPair("user-a", K1, 100);
  await putPair("user-a", K2, 40);
  await gc([`user-a/${K1}`], T0);
  const res = await gc([`user-a/${K1}`], T0 + 30 * DAY);
  expect(res.deleted).toBe(1);
  expect(res.totalBytes).toBe(150);
});

test(
  "消すときは R2 の削除を1000件ずつまとめて呼ぶ",
  async () => {
    const keys = Array.from(
      { length: 520 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    for (const k of keys) await putPair("user-a", k, 2);
    await gc([], T0);
    const calls: number[] = [];
    const images = new Proxy(env.IMAGES, {
      get(target, prop) {
        if (prop === "delete") {
          return (k: string | string[]) => {
            calls.push(Array.isArray(k) ? k.length : 1);
            return target.delete(k);
          };
        }
        const value = Reflect.get(target, prop);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const res = await collectImageGarbage({
      images,
      data: env.DATA,
      referenced: new Set(),
      now: new Date(T0 + 30 * DAY),
    });
    expect(res.deleted).toBe(520);
    expect(calls).toEqual([1000, 40]);
    expect((await env.IMAGES.list({ prefix: "images/" })).objects).toHaveLength(0);
    expect(await orphans()).toEqual({});
  },
  manyObjectsTimeout,
);
