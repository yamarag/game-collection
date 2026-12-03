import { env } from "cloudflare:test";
import { createApp } from "../src/app";
import { ImageFetchError } from "../src/images/safe-fetch";
import { authHeaders, testDeps } from "./helpers";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);

function post(app: ReturnType<typeof createApp>, body: string, headers = authHeaders()) {
  return app.request(
    "/images/fetch",
    { method: "POST", headers: { ...headers, "content-type": "application/json" }, body },
    env,
  );
}

test("POST /images/fetch は画像と Content-Type を返す", async () => {
  const seen: string[] = [];
  const app = createApp(
    testDeps({
      safeFetchImage: async (url) => {
        seen.push(url);
        return { bytes: PNG, contentType: "image/png" };
      },
    }),
  );
  const res = await post(app, JSON.stringify({ url: "https://example.com/a.png" }));
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("image/png");
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
  expect(seen).toEqual(["https://example.com/a.png"]);
});

test("内部のアドレスは 422 blocked_address", async () => {
  const app = createApp(
    testDeps({
      safeFetchImage: async () => {
        throw new ImageFetchError("blocked_address");
      },
    }),
  );
  const res = await post(app, JSON.stringify({ url: "http://10.0.0.1/" }));
  expect(res.status).toBe(422);
  expect(await res.json()).toEqual({
    error: { code: "blocked_address", message: expect.any(String) },
  });
});

test.each(["not json", JSON.stringify({}), JSON.stringify({ url: 3 })])(
  "本文 %s は 422 invalid_url",
  async (body) => {
    const app = createApp(testDeps());
    const res = await post(app, body);
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_url");
  },
);

test("ログインしていなければ 401", async () => {
  const res = await post(
    createApp(testDeps()),
    JSON.stringify({ url: "https://example.com/a.png" }),
    {},
  );
  expect(res.status).toBe(401);
});
