import { env } from "cloudflare:test";
import { createApp } from "../src/app";
import { requireUser } from "../src/middleware";
import { authHeaders, testDeps } from "./helpers";

function appWithProbe() {
  const app = createApp(testDeps());
  app.get("/probe", requireUser, (c) => c.json({ user: c.get("user") }));
  return app;
}

test("トークンがないと 401", async () => {
  const res = await appWithProbe().request("/probe", {}, env);
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({
    error: { code: "unauthorized", message: expect.any(String) },
  });
});

test("知らないトークンは 401", async () => {
  const res = await appWithProbe().request("/probe", { headers: authHeaders("nope") }, env);
  expect(res.status).toBe(401);
});

test("Bearer でない Authorization は 401", async () => {
  const res = await appWithProbe().request(
    "/probe",
    { headers: { authorization: "Basic dmFsaWQtdG9rZW4=" } },
    env,
  );
  expect(res.status).toBe(401);
});

test("有効なトークンなら利用者が渡る", async () => {
  const res = await appWithProbe().request("/probe", { headers: authHeaders() }, env);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ user: { id: "user-a" } });
});

test("ログイン確認が失敗（Supabase の障害）したら 503", async () => {
  const app = createApp(
    testDeps({
      verifyUser: async () => {
        throw new Error("down");
      },
    }),
  );
  app.get("/probe", requireUser, (c) => c.text("ok"));
  const res = await app.request("/probe", { headers: authHeaders() }, env);
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({
    error: { code: "auth_unavailable", message: expect.any(String) },
  });
});

test("許可した Origin には CORS のヘッダーを返す", async () => {
  const res = await appWithProbe().request(
    "/probe",
    {
      method: "OPTIONS",
      headers: {
        origin: "http://localhost:5173",
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type",
      },
    },
    env,
  );
  expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
  const allowed = res.headers.get("access-control-allow-headers")?.toLowerCase() ?? "";
  expect(allowed).toContain("authorization");
  expect(allowed).toContain("content-type");
});

test("許可していない Origin には CORS のヘッダーを返さない", async () => {
  const res = await appWithProbe().request(
    "/probe",
    {
      method: "OPTIONS",
      headers: { origin: "https://evil.test", "access-control-request-method": "GET" },
    },
    env,
  );
  expect(res.headers.get("access-control-allow-origin")).toBeNull();
});

test("知らないパスは 404 のエラーの形", async () => {
  const res = await appWithProbe().request("/nothing", {}, env);
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: { code: "not_found", message: expect.any(String) } });
});
