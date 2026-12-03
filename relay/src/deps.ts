import type { AppDeps } from "./app";
import { verifyUser } from "./auth";
import type { RelayEnv } from "./env";

export function parseOrigins(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

// 本物の依存を環境変数から組み立てる
export function createDeps(env: RelayEnv): AppDeps {
  return {
    verifyUser: (token) =>
      verifyUser(token, {
        supabaseUrl: env.SUPABASE_URL,
        publishableKey: env.SUPABASE_PUBLISHABLE_KEY,
        fetch: (input, init) => fetch(input, init),
      }),
    now: () => new Date(),
    allowedOrigins: parseOrigins(env.ALLOWED_ORIGINS),
    images: env.IMAGES,
    data: env.DATA,
    imageSigningKey: env.IMAGE_SIGNING_KEY,
    imageStorageLimitBytes: Number(env.IMAGE_STORAGE_LIMIT_BYTES ?? "8000000000"),
  };
}
