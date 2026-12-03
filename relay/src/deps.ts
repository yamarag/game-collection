import type { AppDeps } from "./app";
import { verifyUser } from "./auth";
import { fetchAllRows } from "./backup/supabase-rest";
import type { RelayEnv } from "./env";
import { resolveHost } from "./images/dns";
import { safeFetchImage } from "./images/safe-fetch";
import { createIgdbSource } from "./sources/igdb";
import { createRakutenSource } from "./sources/rakuten";
import type { DailyDeps } from "./scheduled";
import { createYahooSource } from "./sources/yahoo";

/** URL から取り込む画像の上限（10 MiB） */
export const IMAGE_FETCH_MAX_BYTES = 10 * 1024 * 1024;

export function parseOrigins(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

// 本物の依存を環境変数から組み立てる
export function createDeps(env: RelayEnv): AppDeps {
  const realFetch: typeof fetch = (input, init) => fetch(input, init);
  return {
    verifyUser: (token) =>
      verifyUser(token, {
        supabaseUrl: env.SUPABASE_URL,
        publishableKey: env.SUPABASE_PUBLISHABLE_KEY,
        fetch: realFetch,
      }),
    now: () => new Date(),
    allowedOrigins: parseOrigins(env.ALLOWED_ORIGINS),
    images: env.IMAGES,
    data: env.DATA,
    imageSigningKey: env.IMAGE_SIGNING_KEY,
    imageStorageLimitBytes: Number(env.IMAGE_STORAGE_LIMIT_BYTES ?? "8000000000"),
    fetch: realFetch,
    safeFetchImage: (url) =>
      safeFetchImage(url, {
        fetch: realFetch,
        resolve: (host) => resolveHost(host, realFetch),
        maxBytes: IMAGE_FETCH_MAX_BYTES,
        maxRedirects: 3,
      }),
    sources: [
      createRakutenSource({
        applicationId: env.RAKUTEN_APPLICATION_ID,
        accessKey: env.RAKUTEN_ACCESS_KEY,
        referer: env.RAKUTEN_REFERER || undefined,
      }),
      createYahooSource({ clientId: env.YAHOO_CLIENT_ID }),
      createIgdbSource({ clientId: env.IGDB_CLIENT_ID, clientSecret: env.IGDB_CLIENT_SECRET }),
    ],
  };
}

// 毎日の定期実行の依存。秘密キーがなければ読み出しを失敗にする（バックアップの失敗として記録される）
export function createDailyDeps(env: RelayEnv, now: Date): DailyDeps {
  return {
    images: env.IMAGES,
    data: env.DATA,
    read: async (table) => {
      if (!env.SUPABASE_SECRET_KEY) throw new Error("SUPABASE_SECRET_KEY が設定されていません");
      return fetchAllRows(table, {
        supabaseUrl: env.SUPABASE_URL,
        secretKey: env.SUPABASE_SECRET_KEY,
        fetch: (input, init) => fetch(input, init),
      });
    },
    encryptionKey: env.BACKUP_ENCRYPTION_KEY || undefined,
    now,
  };
}
