// PC版の E2E 用のビルド。WebDriver の仕組み（feature webdriver）を入れ、画面は手元の Supabase と
// 偽の中継役につなぐ。配布するビルドとは別物なので、配らない。
// tauri.e2e.conf.json で識別子を変え、ログインの状態などを持ち主の PC版と別の場所に置く。
// 画面は dist/ を上書きしないよう dist-e2e-desktop/ に出す
import { spawnSync } from "node:child_process";
import path from "node:path";
import { frontendEnv } from "../support/local-supabase";

const result = spawnSync(
  "bunx",
  [
    "tauri",
    "build",
    "--debug",
    "--no-bundle",
    "--features",
    "webdriver",
    "--config",
    path.join(import.meta.dirname, "tauri.e2e.conf.json"),
  ],
  { stdio: "inherit", env: { ...process.env, ...frontendEnv() } },
);
process.exit(result.status ?? 1);
