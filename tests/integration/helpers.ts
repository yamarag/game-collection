import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function readStatusEnv(): Record<string, string> {
  const out = execFileSync("supabase", ["status", "-o", "env"], { encoding: "utf8" });
  const env: Record<string, string> = {};
  for (const line of out.split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
  }
  return env;
}

const status = readStatusEnv();

function need(key: string): string {
  const v = status[key];
  if (!v)
    throw new Error(
      `supabase status に ${key} がありません。supabase start 済みか確認してください`,
    );
  return v;
}

export const url = need("API_URL");
export const publishableKey = need("PUBLISHABLE_KEY");
export const secretKey = need("SECRET_KEY");

const authOptions = { auth: { persistSession: false, autoRefreshToken: false } } as const;

export const publicClient: SupabaseClient = createClient(url, publishableKey, authOptions);

export async function signedInClient(email: string, password: string): Promise<SupabaseClient> {
  const client = createClient(url, publishableKey, authOptions);
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`ログインに失敗しました: ${error.message}`);
  return client;
}

export function uniqueEmail(): string {
  return `test-${randomUUID()}@example.com`;
}

export const adminClient: SupabaseClient = createClient(url, secretKey, authOptions);

// テストで作ったユーザーを、afterEach で確実に消すための記録帳
export function createUserTracker() {
  const ids: string[] = [];
  return {
    track(userId: string) {
      ids.push(userId);
    },
    async cleanup() {
      const targets = ids.splice(0);
      for (const id of targets) {
        const { error } = await adminClient.auth.admin.deleteUser(id);
        if (error) throw new Error(`テスト用ユーザーを消せませんでした: ${error.message}`);
      }
    },
  };
}
