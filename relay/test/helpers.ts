import { env } from "cloudflare:test";
import type { AppDeps } from "../src/app";
import type { AuthUser } from "../src/auth";

type Handler = (req: Request) => Response | Promise<Response>;

// URL の前方一致で応答を返す偽の fetch。どれにも一致しなければ例外にする（外部へ出ないことの確認も兼ねる）
export function fakeFetch(routes: Record<string, Handler>): typeof fetch & { calls: Request[] } {
  const calls: Request[] = [];
  const entries = Object.entries(routes).sort((a, b) => b[0].length - a[0].length);
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    calls.push(req.clone());
    const hit = entries.find(([prefix]) => req.url.startsWith(prefix));
    if (!hit) throw new Error(`想定外の通信: ${req.method} ${req.url}`);
    return hit[1](req);
  }) as typeof fetch & { calls: Request[] };
  fn.calls = calls;
  return fn;
}

const USERS: Record<string, AuthUser> = {
  "valid-token": { id: "user-a" },
  "valid-token-b": { id: "user-b" },
};

export function testDeps(overrides: Partial<AppDeps> = {}): AppDeps {
  return {
    verifyUser: async (token) => USERS[token] ?? null,
    now: () => new Date("2026-12-03T10:15:00Z"),
    allowedOrigins: ["http://localhost:5173", "tauri://localhost"],
    images: env.IMAGES,
    data: env.DATA,
    imageSigningKey: "test-image-signing-key",
    imageStorageLimitBytes: 8_000_000_000,
    fetch: fakeFetch({}),
    sources: [],
    safeFetchImage: async () => {
      throw new Error("safeFetchImage はこのテストでは使わない");
    },
    ...overrides,
  };
}

export function authHeaders(token = "valid-token"): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

// R2 の中身をすべて消す（テストごとの後始末）
export async function clearBucket(bucket: R2Bucket): Promise<void> {
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ cursor });
    if (page.objects.length > 0) await bucket.delete(page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}
