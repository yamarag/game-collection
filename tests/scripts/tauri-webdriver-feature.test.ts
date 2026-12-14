// @vitest-environment node
// PC版の E2E で使う WebDriver の仕組みは、テスト用のビルドにだけ入れ、配布するアプリには入れない（設計書の「テスト」）
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const cargo = readFileSync("src-tauri/Cargo.toml", "utf8");
const lib = readFileSync("src-tauri/src/lib.rs", "utf8");

function section(name: string): string {
  const m = new RegExp(
    `^\\[${name.replace(".", "\\.")}\\]\\n([\\s\\S]*?)(?=^\\[|(?![\\s\\S]))`,
    "m",
  ).exec(cargo);
  return m?.[1] ?? "";
}

test("tauri-plugin-wdio-webdriver は optional の依存", () => {
  expect(section("dependencies")).toMatch(
    /^tauri-plugin-wdio-webdriver = \{[^}]*optional = true[^}]*\}$/m,
  );
});

test("feature webdriver だけがそれを入れ、default には入らない", () => {
  const features = section("features");
  expect(features).toMatch(/^webdriver = \["dep:tauri-plugin-wdio-webdriver"\]$/m);
  const defaults = /^default = \[(.*)\]$/m.exec(features)?.[1] ?? "";
  expect(defaults).not.toContain("webdriver");
});

test("プラグインの登録は feature webdriver のときだけ", () => {
  const lines = lib.split("\n");
  const uses = lines.flatMap((line, i) =>
    line.includes("tauri_plugin_wdio_webdriver") ? [i] : [],
  );
  expect(uses.length).toBeGreaterThan(0);
  for (const i of uses) expect(lines[i - 1].trim()).toBe('#[cfg(feature = "webdriver")]');
});

test("リリースのビルドで feature webdriver を付けるとビルドが止まる", () => {
  expect(lib).toMatch(
    /#\[cfg\(all\(feature = "webdriver", not\(debug_assertions\)\)\)\]\ncompile_error!/,
  );
});
