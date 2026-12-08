import {
  createExecutionContext,
  createScheduledController,
  env,
  waitOnExecutionContext,
} from "cloudflare:test";
import worker from "../src/index";
import { runDaily } from "../src/scheduled";
import type { Row, TableName } from "../src/backup/tables";
import { readUsage, tryAddUsage } from "../src/images/usage";
import { clearBucket } from "./helpers";

const KEY = btoa(String.fromCharCode(...new Array(32).fill(7)));
const T0 = new Date("2026-12-03T18:00:00Z");
const K1 = "11111111-1111-4111-8111-111111111111";
const K2 = "22222222-2222-4222-8222-222222222222";

afterEach(async () => {
  await clearBucket(env.IMAGES);
  await clearBucket(env.DATA);
});

async function seedImages() {
  for (const k of [K1, K2]) {
    await env.IMAGES.put(`images/user-a/${k}/original`, new Uint8Array(100));
    await env.IMAGES.put(`images/user-a/${k}/thumb`, new Uint8Array(10));
  }
}

const reader = (rows: Partial<Record<TableName, Row[]>>) => async (t: TableName) => rows[t] ?? [];

test("成功した日は、バックアップ・画像の記録・保存量の数え直しを行う", async () => {
  await seedImages();
  await env.DATA.put("state/usage.json", JSON.stringify({ bytes: 999999, countedAt: "x" }));
  await runDaily({
    images: env.IMAGES,
    data: env.DATA,
    read: reader({ works: [{ id: "w1", owner_id: "user-a", cover_image_key: K1 }] }),
    encryptionKey: KEY,
    now: T0,
  });
  expect(await env.DATA.head("backups/daily/2026-12-04.json.gz.enc")).not.toBeNull();
  expect(Object.keys(await (await env.DATA.get("state/image-orphans.json"))!.json())).toEqual([
    `user-a/${K2}`,
  ]);
  expect(await (await env.DATA.get("state/usage.json"))!.json()).toEqual({
    bytes: 220,
    countedAt: T0.toISOString(),
  });
});

test("数え直しのあいだにアップロードが取った枠は、数え直した値に足して残す", async () => {
  await seedImages();
  await env.DATA.put("state/usage.json", JSON.stringify({ bytes: 999999, countedAt: "x" }));
  let uploaded = false;
  const images = new Proxy(env.IMAGES, {
    get(target, prop) {
      const value = Reflect.get(target, prop) as unknown;
      if (prop === "list") {
        return async (...args: Parameters<R2Bucket["list"]>) => {
          // 画像を数えているあいだに、別のアップロードが 500 バイトの枠を取る
          if (!uploaded) {
            uploaded = true;
            await tryAddUsage(env.DATA, 500, Infinity, T0);
          }
          return target.list(...args);
        };
      }
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  await runDaily({
    images,
    data: env.DATA,
    read: reader({ works: [{ id: "w1", owner_id: "user-a", cover_image_key: K1 }] }),
    encryptionKey: KEY,
    now: T0,
  });
  expect(await readUsage(env.DATA)).toBe(220 + 500);
});

test("Supabase からの読み出しに失敗した日は、画像の削除処理を動かさず、失敗を記録する", async () => {
  await seedImages();
  await runDaily({
    images: env.IMAGES,
    data: env.DATA,
    read: async () => {
      throw new Error("down");
    },
    encryptionKey: KEY,
    now: T0,
  });
  expect((await env.IMAGES.list()).objects).toHaveLength(4);
  expect(await env.DATA.head("state/image-orphans.json")).toBeNull();
  const status = (await (await env.DATA.get("state/backup-status.json"))!.json()) as {
    lastFailureAt: string;
  };
  expect(status.lastFailureAt).toBe(T0.toISOString());
});

test("参照が合わずに失敗した日は、Workers のログにも記録にも行の ID を出さない", async () => {
  const W = "99999999-9999-4999-8999-999999999999";
  const E = "88888888-8888-4888-8888-888888888888";
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await runDaily({
      images: env.IMAGES,
      data: env.DATA,
      read: reader({
        platforms: [{ id: "p1", owner_id: "user-a" }],
        editions: [{ id: E, owner_id: "user-a", work_id: W, platform_id: "p1" }],
      }),
      encryptionKey: KEY,
      now: T0,
    });
    const logged = error.mock.calls.flat().map(String).join("\n");
    expect(logged).toContain("editions.work_id（1件）");
    expect(logged).not.toContain(W);
    expect(logged).not.toContain(E);
  } finally {
    error.mockRestore();
  }
  const status = (await (await env.DATA.get("state/backup-status.json"))!.json()) as {
    lastError: string;
  };
  expect(status.lastError).toContain("editions.work_id（1件）");
  expect(status.lastError).not.toContain(W);
  expect(status.lastError).not.toContain(E);
});

test("画像の後始末が失敗しても、バックアップの成功はそのまま", async () => {
  const brokenImages = {
    list: async () => Promise.reject(new Error("r2 down")),
  } as unknown as R2Bucket;
  await expect(
    runDaily({
      images: brokenImages,
      data: env.DATA,
      read: reader({}),
      encryptionKey: KEY,
      now: T0,
    }),
  ).resolves.toBeUndefined();
  const status = (await (await env.DATA.get("state/backup-status.json"))!.json()) as {
    lastSuccessAt: string;
  };
  expect(status.lastSuccessAt).toBe(T0.toISOString());
});

test("scheduled のハンドラが runDaily を waitUntil に渡す", async () => {
  const controller = createScheduledController({ scheduledTime: T0, cron: "0 18 * * *" });
  const ctx = createExecutionContext();
  await worker.scheduled(controller, env, ctx);
  await waitOnExecutionContext(ctx);
  // テスト用の設定の SUPABASE_URL へは通信できないので、失敗として記録される
  const status = (await (await env.DATA.get("state/backup-status.json"))!.json()) as {
    lastFailureAt: string;
    lastError: string;
  };
  expect(status.lastFailureAt).toBe(T0.toISOString());
  expect(status.lastError).not.toContain("test-secret-key");
});
