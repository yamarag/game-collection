import { expect, test } from "vitest";
import { assertLocalSupabase } from "../../scripts/seed-sample";

test.each(["https://abc.supabase.co", "http://example.com:54321"])("%s には入れない", (url) => {
  expect(() => assertLocalSupabase(url)).toThrow("手元の Supabase");
});

test.each(["http://127.0.0.1:54321", "http://localhost:54321", "http://[::1]:54321"])(
  "%s には入れられる",
  (url) => {
    expect(() => assertLocalSupabase(url)).not.toThrow();
  },
);
