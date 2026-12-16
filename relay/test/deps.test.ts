import { env } from "cloudflare:test";
import { createDeps } from "../src/deps";
import type { RelayEnv } from "../src/env";

const limitOf = (value: string | undefined) =>
  createDeps({ ...(env as RelayEnv), IMAGE_STORAGE_LIMIT_BYTES: value as string })
    .imageStorageLimitBytes;

describe("画像の保存量の上限（IMAGE_STORAGE_LIMIT_BYTES）", () => {
  test("数値ならその値にする", () => {
    expect(limitOf("5000000000")).toBe(5_000_000_000);
    expect(limitOf(" 123 ")).toBe(123);
  });

  test.each([
    ["数値でない", "abc"],
    ["空", ""],
    ["空白だけ", "  "],
    ["負の数", "-1"],
    ["0", "0"],
    ["小数", "1.5"],
    ["無限大", "Infinity"],
    ["指数表記", "8e9"],
    ["未設定", undefined],
  ])("%s なら 8,000,000,000 にする", (_label, value) => {
    expect(limitOf(value)).toBe(8_000_000_000);
  });
});
