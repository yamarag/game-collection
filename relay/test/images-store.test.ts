import { env } from "cloudflare:test";
import type { SignResponse } from "../src/api-types";
import { createApp } from "../src/app";
import { readUsage } from "../src/images/usage";
import { authHeaders, clearBucket, testDeps } from "./helpers";

const JPEG = (size: number) => {
  const b = new Uint8Array(size);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  return b;
};
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const SAMPLE_IMAGE = "0f8fad5b-d9cb-469f-a165-70867728950e";
const GIF = new TextEncoder().encode("GIF89a\0\0\0\0\0\0");

afterEach(async () => {
  await clearBucket(env.IMAGES);
  await clearBucket(env.DATA);
});

function form(files: Record<string, Uint8Array | undefined>): FormData {
  const fd = new FormData();
  for (const [name, bytes] of Object.entries(files)) {
    if (bytes) fd.append(name, new File([bytes], `${name}.bin`));
  }
  return fd;
}

async function upload(
  files: Record<string, Uint8Array | undefined>,
  opts: { deps?: Parameters<typeof testDeps>[0]; token?: string } = {},
) {
  const app = createApp(testDeps(opts.deps));
  return app.request(
    "https://relay.test/images",
    { method: "POST", headers: authHeaders(opts.token), body: form(files) },
    env,
  );
}

async function sign(
  imageKeys: unknown,
  opts: { token?: string; deps?: Parameters<typeof testDeps>[0] } = {},
) {
  const app = createApp(testDeps(opts.deps));
  return app.request(
    "https://relay.test/images/sign",
    {
      method: "POST",
      headers: { ...authHeaders(opts.token), "content-type": "application/json" },
      body: JSON.stringify({ imageKeys }),
    },
    env,
  );
}

function get(url: string, deps?: Parameters<typeof testDeps>[0]) {
  return createApp(testDeps(deps)).request(url, {}, env);
}

test("POST /images は2つを保存して imageKey を返し、保存量を足す", async () => {
  const res = await upload({ original: JPEG(1000), thumb: PNG });
  expect(res.status).toBe(201);
  const { imageKey } = (await res.json()) as { imageKey: string };
  expect(imageKey).toMatch(/^[0-9a-f-]{36}$/);
  const original = await env.IMAGES.get(`images/user-a/${imageKey}/original`);
  const thumb = await env.IMAGES.get(`images/user-a/${imageKey}/thumb`);
  expect(original?.size).toBe(1000);
  expect(original?.httpMetadata?.contentType).toBe("image/jpeg");
  expect(thumb?.httpMetadata?.contentType).toBe("image/png");
  expect(await readUsage(env.DATA)).toBe(1000 + PNG.byteLength);
});

test("original が 2 MiB を超えると 413、thumb が 256 KiB を超えると 413", async () => {
  expect((await upload({ original: JPEG(2 * 1024 * 1024 + 1), thumb: PNG })).status).toBe(413);
  expect((await upload({ original: JPEG(100), thumb: JPEG(256 * 1024 + 1) })).status).toBe(413);
  expect((await upload({ original: JPEG(2 * 1024 * 1024), thumb: JPEG(256 * 1024) })).status).toBe(
    201,
  );
});

test("Content-Length が上限を超えるなら、本文を読まずに 413", async () => {
  let pulled = false;
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        pulled = true;
        controller.close();
      },
    },
    { highWaterMark: 0 },
  );
  const res = await createApp(testDeps()).request(
    "https://relay.test/images",
    {
      method: "POST",
      headers: {
        ...authHeaders(),
        "content-type": "multipart/form-data; boundary=x",
        "content-length": String(3 * 1024 * 1024),
      },
      body,
      duplex: "half",
    } as RequestInit,
    env,
  );
  expect(res.status).toBe(413);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe("too_large");
  expect(pulled).toBe(false);
});

test("Content-Length がなくても、読んだ量が上限を超えたら読むのをやめて 413", async () => {
  const CHUNK = 64 * 1024;
  let sent = 0;
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (sent >= 10 * 1024 * 1024) return controller.close();
        sent += CHUNK;
        controller.enqueue(new Uint8Array(CHUNK));
      },
    },
    { highWaterMark: 0 },
  );
  const res = await createApp(testDeps()).request(
    "https://relay.test/images",
    {
      method: "POST",
      headers: { ...authHeaders(), "content-type": "multipart/form-data; boundary=x" },
      body,
      duplex: "half",
    } as RequestInit,
    env,
  );
  expect(res.status).toBe(413);
  expect(sent).toBeLessThan(3 * 1024 * 1024);
});

test.each([
  ["画像でない", { original: new TextEncoder().encode("<html></html>"), thumb: PNG }],
  ["GIF", { original: GIF, thumb: PNG }],
  ["thumb がない", { original: JPEG(10) }],
  ["original がない", { thumb: JPEG(10) }],
])("%s は 400 invalid_image", async (_label, files) => {
  const res = await upload(files);
  expect(res.status).toBe(400);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_image");
  expect((await env.IMAGES.list()).objects).toHaveLength(0);
});

test("上限を超えるなら保存せずに 507 storage_full", async () => {
  const res = await upload(
    { original: JPEG(60), thumb: JPEG(41) },
    { deps: { imageStorageLimitBytes: 100 } },
  );
  expect(res.status).toBe(507);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe("storage_full");
  expect((await env.IMAGES.list()).objects).toHaveLength(0);
  expect(await readUsage(env.DATA)).toBe(0);
});

test("同時に送られても、上限の確認と保存量の加算が抜けない", async () => {
  const deps = { imageStorageLimitBytes: 1000 };
  const results = await Promise.all(
    Array.from({ length: 5 }, () => upload({ original: JPEG(150), thumb: JPEG(150) }, { deps })),
  );
  expect(results.map((r) => r.status).sort()).toEqual([201, 201, 201, 507, 507]);
  expect(await readUsage(env.DATA)).toBe(900);
  expect((await env.IMAGES.list()).objects).toHaveLength(6);
});

test("画像を置けなかったら、足した保存量を戻す", async () => {
  const images = new Proxy(env.IMAGES, {
    get(target, prop) {
      if (prop === "put") {
        return async () => {
          throw new Error("R2 に置けない");
        };
      }
      const value = Reflect.get(target, prop) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const res = await upload({ original: JPEG(60), thumb: JPEG(40) }, { deps: { images } });
  expect(res.status).toBe(500);
  expect(await readUsage(env.DATA)).toBe(0);
});

test("片方の画像だけ置けたときは、置いた分を消してから保存量を戻す", async () => {
  let puts = 0;
  const images = new Proxy(env.IMAGES, {
    get(target, prop) {
      const value = Reflect.get(target, prop) as unknown;
      if (prop === "put") {
        return async (...args: Parameters<R2Bucket["put"]>) => {
          if (++puts === 2) throw new Error("R2 に置けない");
          return target.put(...args);
        };
      }
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const res = await upload({ original: JPEG(60), thumb: JPEG(40) }, { deps: { images } });
  expect(res.status).toBe(500);
  expect((await env.IMAGES.list()).objects).toHaveLength(0);
  expect(await readUsage(env.DATA)).toBe(0);
});

test("上限ちょうどまでは保存でき、その次は断る", async () => {
  const deps = { imageStorageLimitBytes: 100 };
  expect((await upload({ original: JPEG(60), thumb: JPEG(40) }, { deps })).status).toBe(201);
  expect((await upload({ original: JPEG(4), thumb: JPEG(4) }, { deps })).status).toBe(507);
});

test("ログインしていなければ保存できない", async () => {
  const app = createApp(testDeps());
  const res = await app.request(
    "/images",
    { method: "POST", body: form({ original: JPEG(10), thumb: PNG }) },
    env,
  );
  expect(res.status).toBe(401);
});

test("POST /images/sign は自分の画像の URL を返し、その URL で読める", async () => {
  const { imageKey } = (await (await upload({ original: JPEG(500), thumb: PNG })).json()) as {
    imageKey: string;
  };
  const res = await sign([imageKey]);
  expect(res.status).toBe(200);
  const body = (await res.json()) as SignResponse;
  expect(body.expiresAt).toBe("2026-12-03T12:00:00.000Z");
  const thumbUrl = body.urls[imageKey].thumb;
  expect(thumbUrl.startsWith(`https://relay.test/images/user-a/${imageKey}/thumb?`)).toBe(true);

  const img = await get(thumbUrl);
  expect(img.status).toBe(200);
  expect(img.headers.get("content-type")).toBe("image/png");
  expect(img.headers.get("cache-control")).toBe("private, max-age=6300");
  expect(new Uint8Array(await img.arrayBuffer())).toEqual(PNG);

  const original = await get(body.urls[imageKey].original);
  expect(original.headers.get("content-type")).toBe("image/jpeg");
});

test("他人の画像：URL の ownerId を書き換えると 403", async () => {
  const { imageKey } = (await (await upload({ original: JPEG(10), thumb: PNG })).json()) as {
    imageKey: string;
  };
  const body = (await (await sign([imageKey])).json()) as SignResponse;
  const tampered = body.urls[imageKey].thumb.replace("/images/user-a/", "/images/user-b/");
  const res = await get(tampered);
  expect(res.status).toBe(403);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_signature");
});

test("user-b が user-a の imageKey を署名しても、user-b のパスになり読めない（404）", async () => {
  const { imageKey } = (await (await upload({ original: JPEG(10), thumb: PNG })).json()) as {
    imageKey: string;
  };
  const body = (await (await sign([imageKey], { token: "valid-token-b" })).json()) as SignResponse;
  expect(body.urls[imageKey].thumb).toContain("/images/user-b/");
  expect((await get(body.urls[imageKey].thumb)).status).toBe(404);
});

test("期限切れの URL は 403", async () => {
  const { imageKey } = (await (await upload({ original: JPEG(10), thumb: PNG })).json()) as {
    imageKey: string;
  };
  const body = (await (await sign([imageKey])).json()) as SignResponse;
  const res = await get(body.urls[imageKey].thumb, { now: () => new Date("2026-12-03T12:00:00Z") });
  expect(res.status).toBe(403);
});

test("署名のない URL や、知らない種類は断る", async () => {
  const id = SAMPLE_IMAGE;
  expect((await get(`https://relay.test/images/user-a/${id}/thumb`)).status).toBe(403);
  expect((await get(`https://relay.test/images/user-a/${id}/huge?exp=1&sig=x`)).status).toBe(404);
});

test.each([
  [["not-a-key"]],
  [[]],
  ["0f8fad5b-d9cb-469f-a165-70867728950e"],
  [new Array(201).fill("0f8fad5b-d9cb-469f-a165-70867728950e")],
])("imageKeys が %j なら sign は 400", async (keys) => {
  const res = await sign(keys);
  expect(res.status).toBe(400);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_request");
});

test("ログインしていなければ sign できない", async () => {
  const app = createApp(testDeps());
  const res = await app.request(
    "/images/sign",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ imageKeys: [] }),
    },
    env,
  );
  expect(res.status).toBe(401);
});
