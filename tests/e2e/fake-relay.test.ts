// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { E2E_JAN } from "../../e2e/support/catalog";
import { startFakeRelay } from "../../e2e/support/fake-relay";

let relay: Awaited<ReturnType<typeof startFakeRelay>>;
const AUTH = { authorization: "Bearer test-token" };

beforeAll(async () => {
  relay = await startFakeRelay({ port: 0 });
});
afterAll(() => relay.close());

describe("偽の中継役", () => {
  test("知っている JAN なら候補を返す", async () => {
    const res = await fetch(`${relay.url}/lookup?jan=${E2E_JAN}&sources=rakuten`, {
      headers: AUTH,
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.candidates).toHaveLength(1);
    expect(body.candidates[0]).toMatchObject({ title: "E2E 星のかけら", jan: E2E_JAN });
    expect(body.attempts).toEqual([{ source: "rakuten", status: "found" }]);
  });

  test("知らない JAN やタイトルなら候補なし", async () => {
    for (const q of ["jan=4900000000016", "title=%E3%81%AA%E3%81%84"]) {
      const res = await fetch(`${relay.url}/lookup?${q}`, { headers: AUTH });
      expect(await res.json()).toEqual({
        candidates: [],
        attempts: [{ source: "rakuten", status: "empty" }],
      });
    }
  });

  test("Bearer がなければ 401", async () => {
    const res = await fetch(`${relay.url}/lookup?jan=${E2E_JAN}`);
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("unauthorized");
  });

  test("どの origin からの事前確認も通す", async () => {
    const res = await fetch(`${relay.url}/lookup`, {
      method: "OPTIONS",
      headers: {
        origin: "tauri://localhost",
        "access-control-request-method": "GET",
        "access-control-request-headers": "authorization",
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("tauri://localhost");
    expect(res.headers.get("access-control-allow-headers")).toContain("authorization");
  });

  test("画像の署名は空、バックアップは成功済み", async () => {
    const sign = await fetch(`${relay.url}/images/sign`, {
      method: "POST",
      headers: { ...AUTH, "content-type": "application/json" },
      body: JSON.stringify({ imageKeys: ["a"] }),
    });
    expect((await sign.json()).urls).toEqual({});
    const backup = await fetch(`${relay.url}/backups/status`, { headers: AUTH });
    expect((await backup.json()).needsAttention).toBe(false);
  });

  test("知らない道は 404", async () => {
    const res = await fetch(`${relay.url}/nope`, { headers: AUTH });
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("not_found");
  });
});
