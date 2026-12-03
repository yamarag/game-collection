import { verifyUser } from "../src/auth";
import { fakeFetch } from "./helpers";

const base = { supabaseUrl: "https://sb.test", publishableKey: "pk" };

test("200 なら利用者の id を返す", async () => {
  const fetch = fakeFetch({
    "https://sb.test/auth/v1/user": (req) => {
      expect(req.headers.get("apikey")).toBe("pk");
      expect(req.headers.get("authorization")).toBe("Bearer tok");
      return Response.json({ id: "u1", email: "x@example.com" });
    },
  });
  expect(await verifyUser("tok", { ...base, fetch })).toEqual({ id: "u1" });
});

test.each([401, 403])("%i（期限切れ・ログアウト済み）は null", async (status) => {
  const fetch = fakeFetch({
    "https://sb.test/auth/v1/user": () =>
      Response.json({ code: status, error_code: "session_not_found" }, { status }),
  });
  expect(await verifyUser("tok", { ...base, fetch })).toBeNull();
});

test("500 は例外にする（ログインできない扱いにしない）", async () => {
  const fetch = fakeFetch({
    "https://sb.test/auth/v1/user": () => new Response("oops", { status: 500 }),
  });
  await expect(verifyUser("tok", { ...base, fetch })).rejects.toThrow();
});

test("200 でも id がなければ null", async () => {
  const fetch = fakeFetch({ "https://sb.test/auth/v1/user": () => Response.json({}) });
  expect(await verifyUser("tok", { ...base, fetch })).toBeNull();
});
