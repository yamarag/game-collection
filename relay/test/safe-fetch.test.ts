import { ImageFetchError, safeFetchImage } from "../src/images/safe-fetch";
import { fakeFetch } from "./helpers";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const publicResolve = async () => ["93.184.216.34"];

function opts(
  fetch: typeof globalThis.fetch,
  extra: Partial<Parameters<typeof safeFetchImage>[1]> = {},
) {
  return { fetch, resolve: publicResolve, maxBytes: 1000, maxRedirects: 3, ...extra };
}

async function codeOf(p: Promise<unknown>): Promise<string> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(ImageFetchError);
  return (err as ImageFetchError).code;
}

test("公開のホストの画像を返す", async () => {
  const fetch = fakeFetch({
    "https://example.com/a.png": (req) => {
      expect(req.redirect).toBe("manual");
      return new Response(PNG, { headers: { "content-type": "application/octet-stream" } });
    },
  });
  const img = await safeFetchImage("https://example.com/a.png", opts(fetch));
  expect(img.contentType).toBe("image/png");
  expect(img.bytes).toEqual(PNG);
});

test("名前が内部のアドレスに解決されたら blocked_address", async () => {
  const fetch = fakeFetch({});
  const code = await codeOf(
    safeFetchImage(
      "https://evil.example/a.png",
      opts(fetch, { resolve: async () => ["93.184.216.34", "10.0.0.5"] }),
    ),
  );
  expect(code).toBe("blocked_address");
  expect(fetch.calls).toHaveLength(0);
});

test("名前を引けなければ fetch_failed", async () => {
  const fetch = fakeFetch({});
  expect(
    await codeOf(
      safeFetchImage("https://nx.example/a.png", opts(fetch, { resolve: async () => [] })),
    ),
  ).toBe("fetch_failed");
});

test("公開のURLが内部のアドレスへリダイレクトしたら blocked_address", async () => {
  const fetch = fakeFetch({
    "https://example.com/a": () =>
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data" },
      }),
  });
  expect(await codeOf(safeFetchImage("https://example.com/a", opts(fetch)))).toBe(
    "blocked_address",
  );
  expect(fetch.calls).toHaveLength(1);
});

test("相対のリダイレクト先もたどる", async () => {
  const fetch = fakeFetch({
    "https://example.com/a": () =>
      new Response(null, { status: 301, headers: { location: "/b.png" } }),
    "https://example.com/b.png": () => new Response(PNG),
  });
  expect((await safeFetchImage("https://example.com/a", opts(fetch))).contentType).toBe(
    "image/png",
  );
});

test("リダイレクトが4回続いたら fetch_failed", async () => {
  let n = 0;
  const fetch = fakeFetch({
    "https://example.com/": () =>
      new Response(null, { status: 302, headers: { location: `/r${++n}` } }),
  });
  expect(await codeOf(safeFetchImage("https://example.com/start", opts(fetch)))).toBe(
    "fetch_failed",
  );
  expect(fetch.calls).toHaveLength(4);
});

test("Content-Length が大きすぎれば本文を読まずに too_large", async () => {
  let pulled = false;
  const body = new ReadableStream(
    {
      pull(controller) {
        pulled = true;
        controller.enqueue(new Uint8Array(10));
        controller.close();
      },
    },
    { highWaterMark: 0 },
  );
  const fetch = fakeFetch({
    "https://example.com/big.png": () =>
      new Response(body, { headers: { "content-length": "5000" } }),
  });
  expect(await codeOf(safeFetchImage("https://example.com/big.png", opts(fetch)))).toBe(
    "too_large",
  );
  expect(pulled).toBe(false);
});

test("Content-Length がなくても、読んだ量が上限を超えたら too_large", async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(PNG);
      for (let i = 0; i < 5; i++) controller.enqueue(new Uint8Array(300));
      controller.close();
    },
  });
  const fetch = fakeFetch({ "https://example.com/stream.png": () => new Response(body) });
  expect(await codeOf(safeFetchImage("https://example.com/stream.png", opts(fetch)))).toBe(
    "too_large",
  );
});

test("Content-Type が image/png でも中身が HTML なら not_image", async () => {
  const fetch = fakeFetch({
    "https://example.com/fake.png": () =>
      new Response("<!doctype html><p>hi</p>", { headers: { "content-type": "image/png" } }),
  });
  expect(await codeOf(safeFetchImage("https://example.com/fake.png", opts(fetch)))).toBe(
    "not_image",
  );
});

test("404 や通信の失敗は fetch_failed", async () => {
  const notFound = fakeFetch({ "https://example.com/": () => new Response("", { status: 404 }) });
  expect(await codeOf(safeFetchImage("https://example.com/x.png", opts(notFound)))).toBe(
    "fetch_failed",
  );
  const down = fakeFetch({
    "https://example.com/": () => {
      throw new TypeError("network");
    },
  });
  expect(await codeOf(safeFetchImage("https://example.com/x.png", opts(down)))).toBe(
    "fetch_failed",
  );
});

test("リダイレクト先の URL が壊れていれば fetch_failed", async () => {
  const fetch = fakeFetch({
    "https://example.com/": () =>
      new Response(null, { status: 302, headers: { location: "http://[bad" } }),
  });
  expect(await codeOf(safeFetchImage("https://example.com/a.png", opts(fetch)))).toBe(
    "fetch_failed",
  );
});

test("本文の途中で通信が切れたら fetch_failed", async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(PNG);
      controller.error(new TypeError("connection reset"));
    },
  });
  const fetch = fakeFetch({ "https://example.com/cut.png": () => new Response(body) });
  expect(await codeOf(safeFetchImage("https://example.com/cut.png", opts(fetch)))).toBe(
    "fetch_failed",
  );
});

test("内部のアドレスや http/https 以外は通信せずに断る", async () => {
  const fetch = fakeFetch({});
  expect(await codeOf(safeFetchImage("http://127.0.0.1/a.png", opts(fetch)))).toBe(
    "blocked_address",
  );
  expect(await codeOf(safeFetchImage("ftp://example.com/a.png", opts(fetch)))).toBe("invalid_url");
  expect(fetch.calls).toHaveLength(0);
});

test("resolveHost は DNS over HTTPS で A と AAAA を引く", async () => {
  const { resolveHost } = await import("../src/images/dns");
  const fetch = fakeFetch({
    "https://cloudflare-dns.com/dns-query": (req) => {
      expect(req.headers.get("accept")).toBe("application/dns-json");
      const type = new URL(req.url).searchParams.get("type");
      expect(new URL(req.url).searchParams.get("name")).toBe("example.com");
      return Response.json(
        type === "A"
          ? {
              Status: 0,
              Answer: [
                { type: 5, data: "alias.example." },
                { type: 1, data: "93.184.216.34" },
              ],
            }
          : { Status: 0, Answer: [{ type: 28, data: "2606:2800:220:1::1" }] },
      );
    },
  });
  expect((await resolveHost("example.com", fetch)).sort()).toEqual([
    "2606:2800:220:1::1",
    "93.184.216.34",
  ]);
});

test("resolveHost は DNS の失敗を例外にする", async () => {
  const { resolveHost } = await import("../src/images/dns");
  const fetch = fakeFetch({
    "https://cloudflare-dns.com/dns-query": () => new Response("", { status: 500 }),
  });
  await expect(resolveHost("example.com", fetch)).rejects.toThrow();
});
