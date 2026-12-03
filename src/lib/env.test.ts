import { readPublicEnv } from "./env";

const message =
  "VITE_SUPABASE_URL と VITE_SUPABASE_PUBLISHABLE_KEY を .env.local に設定してください";

test("両方の値があれば返す", () => {
  expect(
    readPublicEnv({ VITE_SUPABASE_URL: "http://x", VITE_SUPABASE_PUBLISHABLE_KEY: "k" }),
  ).toEqual({
    supabaseUrl: "http://x",
    supabasePublishableKey: "k",
  });
});

test("接続情報が欠けていると設定方法を示すエラー", () => {
  expect(() => readPublicEnv({ VITE_SUPABASE_URL: "" })).toThrow(message);
});

test("公開キーだけが欠けていてもエラー", () => {
  expect(() => readPublicEnv({ VITE_SUPABASE_URL: "http://x" })).toThrow(message);
});
