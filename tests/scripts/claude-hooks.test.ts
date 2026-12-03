// @vitest-environment node
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

const projectDir = resolve(import.meta.dirname, "../..");
const hooks = resolve(projectDir, ".claude/hooks");

function runHook(name: string, input: unknown) {
  return spawnSync("bun", [resolve(hooks, `${name}.ts`)], {
    input: typeof input === "string" ? input : JSON.stringify(input),
    encoding: "utf8",
  });
}

const edit = (file_path: string, tool_name = "Edit") => ({ tool_name, tool_input: { file_path } });
const bash = (command: string) => ({ tool_name: "Bash", tool_input: { command } });

test.each([".env.local", "relay/.dev.vars", "bun.lock", "mise.lock", ".env.production.local"])(
  "%s の編集は止める（終了コード2）",
  (path) => {
    const r = runHook("guard", edit(path));
    expect(r.status).toBe(2);
    expect(r.stderr).not.toBe("");
  },
);

test.each(["Write", "MultiEdit"])("%s でも止める", (tool) => {
  expect(runHook("guard", edit("/abs/path/.env.local", tool)).status).toBe(2);
});

test("src/App.tsx の編集は通す（終了コード0）", () => {
  expect(runHook("guard", edit("src/App.tsx")).status).toBe(0);
});

test(".env.example の編集は通す", () => {
  expect(runHook("guard", edit(".env.example")).status).toBe(0);
});

test.each(["bun test", "bun test foo", "cd x && bun test"])("`%s` は止める", (command) => {
  expect(runHook("guard", bash(command)).status).toBe(2);
});

test.each(["bun run test", "bun run test --run", "bun run test:integration"])(
  "`%s` は通す",
  (command) => {
    expect(runHook("guard", bash(command)).status).toBe(0);
  },
);

test("`bun test` は止め、`bun run test` は通す", () => {
  expect(runHook("guard", bash("bun test")).status).toBe(2);
  expect(runHook("guard", bash("bun run test")).status).toBe(0);
});

const phrase = "bun test";

test.each([
  `git log --grep='${phrase}'`,
  `echo "${phrase}"`,
  `git commit -m "docs: never use ${phrase}"`,
  `cat > notes.md <<'EOF'\n${phrase} is not used\nEOF`,
])("引用符やヒアドキュメントの中だけなら通す: %j", (command) => {
  expect(runHook("guard", bash(command)).status).toBe(0);
});

test.each([`git commit -m "$(cat <<'EOF'\nfeat: x\n\nnever use ${phrase}\nEOF\n)"`])(
  "コミットメッセージのヒアドキュメントの中だけなら通す: %j",
  (command) => {
    expect(runHook("guard", bash(command)).status).toBe(0);
  },
);

test.each([`out="$(${phrase} 2>&1)"`, `echo "\`${phrase}\`"`])(
  "二重引用符の中でもコマンド置換なら止める: %j",
  (command) => {
    expect(runHook("guard", bash(command)).status).toBe(2);
  },
);

test.each([`echo ok && ${phrase}`, `cat > notes.md <<'EOF'\nhello\nEOF\n${phrase}`])(
  "引用符やヒアドキュメントの外にあれば止める: %j",
  (command) => {
    expect(runHook("guard", bash(command)).status).toBe(2);
  },
);

test.each(["", "not json", "{}"])("壊れた入力（%j）では止めない", (input) => {
  expect(runHook("guard", input).status).toBe(0);
});

test("format.ts は対象外のファイルや壊れた入力でも終了コード0", () => {
  expect(runHook("format", edit("image.png")).status).toBe(0);
  expect(runHook("format", "garbage").status).toBe(0);
  expect(runHook("format", edit("/nonexistent/file.ts")).status).toBe(0);
});

// .claude/settings.json のコマンドそのものを、PATH に mise だけがあり bun がないシェルで動かす
// （mise の有効化や shims を設定していないシェル。Claude Code のデスクトップアプリがそうだった）
describe("PATH に bun がないシェルでも settings.json のフックが動く", () => {
  const settings = JSON.parse(readFileSync(resolve(projectDir, ".claude/settings.json"), "utf8"));
  const command = (event: "PreToolUse" | "PostToolUse"): string =>
    settings.hooks[event][0].hooks[0].command;

  let root: string;
  let path: string;

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "claude-hooks-")));
    const bin = join(root, "bin");
    mkdirSync(bin);
    const mise = spawnSync("sh", ["-c", "command -v mise"], { encoding: "utf8" }).stdout.trim();
    if (!mise) throw new Error("このテストには PATH 上の mise が要ります");
    symlinkSync(mise, join(bin, "mise"));
    path = [bin, "/usr/bin", "/bin"].join(":");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function runSettingsHook(event: "PreToolUse" | "PostToolUse", input: unknown, cwd: string) {
    return spawnSync("/bin/sh", ["-c", command(event)], {
      cwd,
      input: JSON.stringify(input),
      encoding: "utf8",
      env: { ...process.env, PATH: path, CLAUDE_PROJECT_DIR: projectDir },
    });
  }

  test("このテストの PATH には bun がない", () => {
    const r = spawnSync("/bin/sh", ["-c", "command -v bun"], { env: { PATH: path } });
    expect(r.status).not.toBe(0);
  });

  test("guard.ts が動き、作業フォルダがプロジェクトの外でも .env.local の編集を止める", () => {
    const r = runSettingsHook("PreToolUse", edit(".env.local"), root);
    expect(r.stderr).toContain(".env.local");
    expect(r.status).toBe(2);
  }, 30_000);

  test("guard.ts が動き、ふつうのファイルの編集は通す", () => {
    expect(runSettingsHook("PreToolUse", edit("src/App.tsx"), root).status).toBe(0);
  }, 30_000);

  test("format.ts が動き、書いたファイルを Prettier で整える", () => {
    const file = join(root, "messy.ts");
    writeFileSync(file, "const  x = {a:1}\n");
    const r = runSettingsHook("PostToolUse", edit(file, "Write"), projectDir);
    expect(r.status).toBe(0);
    expect(readFileSync(file, "utf8")).toBe("const x = { a: 1 };\n");
  }, 30_000);
});
