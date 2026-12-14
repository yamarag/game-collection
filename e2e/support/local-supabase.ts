// E2E の接続先。.env.local は読まず、手元で起動した Supabase（supabase status）を使う
import { execFileSync } from "node:child_process";
import { assertLocalSupabase } from "../../scripts/seed-sample";

export type LocalSupabase = { url: string; publishableKey: string; secretKey: string };

export function parseStatusEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
  }
  return env;
}

// Playwright は設定を worker ごとに読み直すので、最初に読んだ値を環境変数に残して引き継ぐ
const CACHE = "E2E_LOCAL_SUPABASE";

/** 手元の Supabase の URL とキー。手元（localhost など）でなければ止める */
export function readLocalSupabase(): LocalSupabase {
  const cached = process.env[CACHE];
  if (cached) {
    // 外から渡された値でも、手元でなければ止める
    const local = JSON.parse(cached) as LocalSupabase;
    assertLocalSupabase(local.url);
    return local;
  }
  let out: string;
  try {
    out = execFileSync("supabase", ["status", "-o", "env"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    throw new Error(
      "supabase status を読めませんでした。手元の Supabase を起動し、mise exec -- で走らせてください",
    );
  }
  const env = parseStatusEnv(out);
  const local = {
    url: env.API_URL ?? "",
    publishableKey: env.PUBLISHABLE_KEY ?? "",
    secretKey: env.SECRET_KEY ?? "",
  };
  if (!local.url || !local.publishableKey || !local.secretKey) {
    throw new Error("supabase status に API_URL・PUBLISHABLE_KEY・SECRET_KEY がありません");
  }
  assertLocalSupabase(local.url);
  process.env[CACHE] = JSON.stringify(local);
  return local;
}

function port(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0 || n > 65535) {
    throw new Error(`${name} はポート番号（1〜65535）にしてください`);
  }
  return n;
}

/** E2E 用に起動する画面（vite preview）のポート */
export const webPort = () => port("E2E_WEB_PORT", 4173);
/** 偽の中継役のポート。本物の手元の中継役（8787）とずらす */
export const relayPort = () => port("E2E_RELAY_PORT", 8788);

/** E2E 用の画面のビルドに渡す環境変数（画面に置いてよい3つだけ） */
export function frontendEnv(local: LocalSupabase = readLocalSupabase()) {
  return {
    VITE_SUPABASE_URL: local.url,
    VITE_SUPABASE_PUBLISHABLE_KEY: local.publishableKey,
    VITE_RELAY_URL: `http://127.0.0.1:${relayPort()}`,
  };
}
