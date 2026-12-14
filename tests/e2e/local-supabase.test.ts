// @vitest-environment node
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  frontendEnv,
  parseStatusEnv,
  readLocalSupabase,
  relayPort,
  webPort,
} from "../../e2e/support/local-supabase";

afterEach(() => {
  vi.unstubAllEnvs();
});

const LOCAL = { url: "http://127.0.0.1:54321", publishableKey: "test-pk", secretKey: "test-sk" };

describe("parseStatusEnv", () => {
  test("supabase status -o env の行を読む", () => {
    const text = 'Stopped services: [a]\nAPI_URL="http://127.0.0.1:54321"\nSECRET_KEY="x"\n';
    expect(parseStatusEnv(text)).toEqual({ API_URL: "http://127.0.0.1:54321", SECRET_KEY: "x" });
  });
});

describe("ポート", () => {
  test("既定は画面 4173・偽の中継役 8788", () => {
    vi.stubEnv("E2E_WEB_PORT", "");
    vi.stubEnv("E2E_RELAY_PORT", "");
    expect(webPort()).toBe(4173);
    expect(relayPort()).toBe(8788);
  });

  test("環境変数で変えられる", () => {
    vi.stubEnv("E2E_WEB_PORT", "5555");
    vi.stubEnv("E2E_RELAY_PORT", "9999");
    expect(webPort()).toBe(5555);
    expect(relayPort()).toBe(9999);
  });

  test("数字でなければ止める", () => {
    vi.stubEnv("E2E_RELAY_PORT", "abc");
    expect(() => relayPort()).toThrow("E2E_RELAY_PORT");
  });
});

describe("frontendEnv", () => {
  test("画面に渡すのは URL・公開用キー・偽の中継役の URL だけ", () => {
    vi.stubEnv("E2E_RELAY_PORT", "9999");
    expect(frontendEnv(LOCAL)).toEqual({
      VITE_SUPABASE_URL: "http://127.0.0.1:54321",
      VITE_SUPABASE_PUBLISHABLE_KEY: "test-pk",
      VITE_RELAY_URL: "http://127.0.0.1:9999",
    });
  });
});

describe("readLocalSupabase", () => {
  test("引き継いだ値でも、手元でなければ止める", () => {
    vi.stubEnv(
      "E2E_LOCAL_SUPABASE",
      JSON.stringify({ ...LOCAL, url: "https://test-project.supabase.co" }),
    );
    expect(() => readLocalSupabase()).toThrow("手元の Supabase");
  });

  test("引き継いだ手元の値はそのまま使う", () => {
    vi.stubEnv("E2E_LOCAL_SUPABASE", JSON.stringify(LOCAL));
    expect(readLocalSupabase()).toEqual(LOCAL);
  });
});
