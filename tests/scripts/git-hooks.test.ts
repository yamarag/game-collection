// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeAll, beforeEach, expect, test } from "vitest";

const repoRoot = resolve(import.meta.dirname, "../..");
const installScript = join(repoRoot, "scripts/install-git-hooks.sh");

// 秘密情報の検出を確かめるための、偽のGitHubトークン。
// このファイル自体が gitleaks に引っかからないよう、実行時に組み立てる。
const fakeToken = ["ghp", "_", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"].join("");

// gitleaks を実際に動かすテストの制限時間。
// gitleaks は起動するだけで組み込みのルールの正規表現を組み立てるので CPU を使う（空いているときで
// 約0.3秒、1回のコミットで約0.5秒）。単体テスト全体を並べて走らせると CPU が埋まり、1回のコミットが
// 約2秒かかった（#29。テストの時間はほぼすべて gitleaks で、一時的な git リポジトリの準備は数十ミリ秒）。
// 既定の5秒では、ほかの作業でマシンが混んでいるときに時間切れになる。混んでいるときの10倍以上の
// 余裕をとり、claude-hooks.test.ts の重いテストとそろえて30秒にする。止まってしまったときは時間切れになる。
const gitleaksTimeout = 30_000;

let gitleaksDir: string;
let root: string;
let repo: string;

function findGitleaksDir(): string {
  const which = spawnSync("/bin/bash", ["-c", "command -v gitleaks"], {
    encoding: "utf8",
  });
  if (which.status === 0) return dirname(which.stdout.trim());
  const viaMise = execFileSync("mise", ["which", "gitleaks"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  return dirname(viaMise.trim());
}

function git(cwd: string, ...args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

// gitleaks があるときの PATH（git と bash も使える）。mise は入れない。
function pathWithGitleaks() {
  return `${gitleaksDir}:/usr/bin:/bin`;
}

function commit(cwd: string, path: string) {
  return spawnSync("git", ["commit", "-q", "-m", "test"], {
    cwd,
    encoding: "utf8",
    env: { PATH: path, HOME: root, GIT_CONFIG_GLOBAL: "/dev/null" },
  });
}

function stage(cwd: string, name: string, content: string) {
  writeFileSync(join(cwd, name), content);
  git(cwd, "add", name);
}

beforeAll(() => {
  gitleaksDir = findGitleaksDir();
});

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "git-hooks-")));
  repo = join(root, "repo");
  mkdirSync(repo);
  git(repo, "init", "-q", "-b", "main");
  git(repo, "config", "user.name", "t");
  git(repo, "config", "user.email", "t@example.com");
  mkdirSync(join(repo, "scripts"));
  cpSync(installScript, join(repo, "scripts/install-git-hooks.sh"));
  cpSync(join(repoRoot, ".githooks"), join(repo, ".githooks"), {
    recursive: true,
  });
  git(repo, "add", ".");
  git(repo, "commit", "-q", "--no-verify", "-m", "init");
  execFileSync("/bin/bash", ["scripts/install-git-hooks.sh"], { cwd: repo });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

test("登録すると core.hooksPath が .githooks になる", () => {
  expect(git(repo, "config", "--get", "core.hooksPath").trim()).toBe(".githooks");
});

test("秘密情報を含む変更はコミットできない", { timeout: gitleaksTimeout }, () => {
  stage(repo, "config.ts", `export const token = "${fakeToken}";\n`);

  const result = commit(repo, pathWithGitleaks());

  expect(result.status).not.toBe(0);
  expect(git(repo, "log", "--oneline").trim().split("\n")).toHaveLength(1);
  // 見つけた値は伏せて表示する
  expect(result.stdout + result.stderr).not.toContain(fakeToken);
});

test("秘密情報がない変更はコミットできる", { timeout: gitleaksTimeout }, () => {
  stage(repo, "hello.ts", 'export const hello = "こんにちは";\n');

  const result = commit(repo, pathWithGitleaks());

  expect(result.status).toBe(0);
  expect(git(repo, "log", "--oneline").trim().split("\n")).toHaveLength(2);
});

test("worktree でも秘密情報を含む変更はコミットできない", { timeout: gitleaksTimeout }, () => {
  const wt = join(root, "wt");
  git(repo, "worktree", "add", "-q", "-b", "feature", wt);
  stage(wt, "config.ts", `export const token = "${fakeToken}";\n`);

  const result = commit(wt, pathWithGitleaks());

  expect(result.status).not.toBe(0);
  expect(git(wt, "log", "--oneline").trim().split("\n")).toHaveLength(1);
});

test("gitleaks が見つからなければ、理由を出してコミットを止める", () => {
  stage(repo, "hello.ts", 'export const hello = "こんにちは";\n');

  const result = commit(repo, "/usr/bin:/bin");

  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("gitleaks が見つかりません");
});

test("git のリポジトリの外では、何もせずに終わる", () => {
  const outside = join(root, "outside");
  mkdirSync(outside);

  const result = spawnSync("/bin/bash", [installScript], {
    cwd: outside,
    encoding: "utf8",
    env: {
      PATH: "/usr/bin:/bin",
      HOME: root,
      GIT_CEILING_DIRECTORIES: root,
    },
  });

  expect(result.status).toBe(0);
});
