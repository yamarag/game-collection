// @vitest-environment node
// jsdom の FormData・Blob は Node の Request と組み合わせられないので、Node の環境で動かす
import { createRelayApi, RelayError } from "./client";

type Handler = (req: Request) => Response | Promise<Response>;

function setup(handler: Handler, token: string | null = "tok") {
  const requests: Request[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    requests.push(req);
    return handler(req);
  });
  const api = createRelayApi({
    baseUrl: "http://relay.test",
    getAccessToken: async () => token,
    fetch: fetch as unknown as typeof globalThis.fetch,
  });
  return { api, fetch, requests };
}

const emptyLookup = { candidates: [], attempts: [] };

test("lookup は jan・platform・sources をクエリに入れ、トークンを付ける", async () => {
  const { api, requests } = setup(() => Response.json(emptyLookup));
  expect(
    await api.lookup({ jan: "4902370548495", platform: "Nintendo Switch", sources: ["yahoo"] }),
  ).toEqual(emptyLookup);
  const url = new URL(requests[0].url);
  expect(url.origin + url.pathname).toBe("http://relay.test/lookup");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    jan: "4902370548495",
    platform: "Nintendo Switch",
    sources: "yahoo",
  });
  expect(requests[0].headers.get("authorization")).toBe("Bearer tok");
});

test("lookup はタイトルで探せる", async () => {
  const { api, requests } = setup(() => Response.json(emptyLookup));
  await api.lookup({ title: "ゼルダ", sources: ["rakuten", "igdb"] });
  const params = new URL(requests[0].url).searchParams;
  expect(params.get("title")).toBe("ゼルダ");
  expect(params.get("sources")).toBe("rakuten,igdb");
  expect(params.has("jan")).toBe(false);
});

test("エラーの応答は RelayError（code・日本語のメッセージ・status）にする", async () => {
  const { api } = setup(() =>
    Response.json(
      { error: { code: "auth_unavailable", message: "ログインを確かめられませんでした" } },
      { status: 503 },
    ),
  );
  const err = await api.lookup({ jan: "4902370548495" }).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(RelayError);
  expect(err).toMatchObject({
    code: "auth_unavailable",
    message: "ログインを確かめられませんでした",
    status: 503,
  });
});

test("JSON でないエラーの応答も RelayError にする", async () => {
  const { api } = setup(() => new Response("bad gateway", { status: 502 }));
  await expect(api.lookup({ jan: "4902370548495" })).rejects.toMatchObject({
    code: "http_error",
    status: 502,
  });
});

test("通信の失敗は network_error", async () => {
  const { api } = setup(() => {
    throw new TypeError("Failed to fetch");
  });
  await expect(api.lookup({ jan: "4902370548495" })).rejects.toMatchObject({
    code: "network_error",
    message: "中継役に接続できませんでした",
  });
});

test("トークンがなければ要求を送らずに unauthorized", async () => {
  const { api, fetch } = setup(() => Response.json(emptyLookup), null);
  await expect(api.lookup({ jan: "4902370548495" })).rejects.toMatchObject({
    code: "unauthorized",
    status: 401,
  });
  expect(fetch).not.toHaveBeenCalled();
});

test("uploadImage は original と thumb を multipart で送り imageKey を返す", async () => {
  const { api, requests } = setup(async (req) => {
    const form = await req.formData();
    const original = form.get("original") as File;
    const thumb = form.get("thumb") as File;
    expect(original.name).toBe("original.jpg");
    expect(await original.text()).toBe("O");
    expect(thumb.name).toBe("thumb.jpg");
    return Response.json({ imageKey: "k-1" }, { status: 201 });
  });
  const key = await api.uploadImage({
    original: new Blob(["O"], { type: "image/jpeg" }),
    thumb: new Blob(["T"], { type: "image/jpeg" }),
  });
  expect(key).toBe("k-1");
  expect(requests[0].method).toBe("POST");
  expect(new URL(requests[0].url).pathname).toBe("/images");
});

test("fetchImage は URL を JSON で送り、画像の Blob を返す", async () => {
  const { api, requests } = setup(async (req) => {
    expect(await req.json()).toEqual({ url: "https://img.test/a.jpg" });
    return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } });
  });
  const blob = await api.fetchImage("https://img.test/a.jpg");
  expect(blob.type).toBe("image/jpeg");
  expect(blob.size).toBe(3);
  expect(new URL(requests[0].url).pathname).toBe("/images/fetch");
});

test("signImages は imageKeys を送り、署名URLを返す", async () => {
  const sign = {
    expiresAt: "2026-12-04T12:00:00.000Z",
    urls: { k: { original: "o", thumb: "t" } },
  };
  const { api, requests } = setup(async (req) => {
    expect(await req.json()).toEqual({ imageKeys: ["k"] });
    return Response.json(sign);
  });
  expect(await api.signImages(["k"])).toEqual(sign);
  expect(new URL(requests[0].url).pathname).toBe("/images/sign");
});

test("backupStatus は GET /backups/status をトークン付きで呼び、BackupStatus を返す", async () => {
  const status = {
    lastSuccessAt: "2026-12-07T18:00:05.000Z",
    lastFailureAt: null,
    lastError: null,
    needsAttention: false,
  };
  const { api, requests } = setup(() => Response.json(status));
  expect(await api.backupStatus()).toEqual(status);
  expect(requests[0].method).toBe("GET");
  expect(new URL(requests[0].url).pathname).toBe("/backups/status");
  expect(requests[0].headers.get("authorization")).toBe("Bearer tok");
});
