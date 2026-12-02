import { SELF } from "cloudflare:test";

test("health は ok を返す", async () => {
  const res = await SELF.fetch("https://relay.test/health");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});
