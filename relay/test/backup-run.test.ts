import { env } from "cloudflare:test";
import type { BackupStatus } from "../src/api-types";
import { createApp } from "../src/app";
import { decryptBackup } from "../src/backup/crypto";
import { runBackup } from "../src/backup/run";
import { fetchAllRows } from "../src/backup/supabase-rest";
import { BACKUP_TABLES, type Row, type TableName } from "../src/backup/tables";
import { authHeaders, clearBucket, fakeFetch, testDeps } from "./helpers";

const KEY = btoa(String.fromCharCode(...new Array(32).fill(7)));
const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse("2026-11-30T18:00:00Z"); // 日本時間 12-01（火）03:00

afterEach(() => clearBucket(env.DATA));

function readerWith(rows: Partial<Record<TableName, Row[]>>) {
  return async (table: TableName) => rows[table] ?? [];
}

async function keysUnder(prefix: string): Promise<string[]> {
  return (await env.DATA.list({ prefix })).objects.map((o) => o.key).sort();
}

describe("fetchAllRows", () => {
  test("1000件ずつページを送り、空のページで止める。apikey に秘密キーを付ける", async () => {
    const all = Array.from({ length: 2500 }, (_, i) => ({ id: String(i) }));
    const fetch = fakeFetch({
      "https://sb.test/rest/v1/works": (req) => {
        expect(req.headers.get("apikey")).toBe("secret-x");
        const url = new URL(req.url);
        expect(url.searchParams.get("select")).toBe("*");
        expect(url.searchParams.get("order")).toBe("id");
        const [from, to] = req.headers.get("range")!.split("-").map(Number);
        return Response.json(all.slice(from, to + 1), { status: 206 });
      },
    });
    const rows = await fetchAllRows("works", {
      supabaseUrl: "https://sb.test",
      secretKey: "secret-x",
      fetch,
    });
    expect(rows).toHaveLength(2500);
    expect(fetch.calls.map((r) => r.headers.get("range"))).toEqual([
      "0-999",
      "1000-1999",
      "2000-2999",
      "2500-3499",
    ]);
  });

  test("サーバーの max_rows が頼んだ件数より小さくても、空のページまで続ける", async () => {
    const all = Array.from({ length: 5 }, (_, i) => ({ id: String(i) }));
    const fetch = fakeFetch({
      "https://sb.test/rest/v1/works": (req) => {
        const [from] = req.headers.get("range")!.split("-").map(Number);
        // サーバー側の上限が2件のとき
        return Response.json(all.slice(from, from + 2), { status: 206 });
      },
    });
    const rows = await fetchAllRows("works", {
      supabaseUrl: "https://sb.test",
      secretKey: "s",
      fetch,
      pageSize: 4,
    });
    expect(rows.map((r) => r.id)).toEqual(["0", "1", "2", "3", "4"]);
  });

  test("user_settings は owner_id で並べる", async () => {
    const fetch = fakeFetch({
      "https://sb.test/rest/v1/user_settings": (req) => {
        expect(new URL(req.url).searchParams.get("order")).toBe("owner_id");
        return Response.json([]);
      },
    });
    await fetchAllRows("user_settings", { supabaseUrl: "https://sb.test", secretKey: "s", fetch });
  });

  test("失敗した応答で例外にし、メッセージに秘密キーを含めない", async () => {
    const fetch = fakeFetch({
      "https://sb.test/rest/v1/works": () => new Response("secret-x is wrong", { status: 401 }),
    });
    const err = await fetchAllRows("works", {
      supabaseUrl: "https://sb.test",
      secretKey: "secret-x",
      fetch,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).not.toContain("secret-x");
  });
});

describe("runBackup", () => {
  test("8日続けて動かすと、daily は7つ、weekly・monthly は週・月ごとに1つ", async () => {
    for (let i = 0; i < 8; i++) {
      const res = await runBackup({
        data: env.DATA,
        read: readerWith({ works: [{ id: `w${i}` }] }),
        encryptionKey: KEY,
        now: new Date(START + i * DAY),
      });
      expect(res.ok).toBe(true);
    }
    const daily = await keysUnder("backups/daily/");
    expect(daily).toHaveLength(7);
    expect(daily[0]).toBe("backups/daily/2026-12-02.json.gz.enc");
    expect(daily[6]).toBe("backups/daily/2026-12-08.json.gz.enc");
    expect(await keysUnder("backups/weekly/")).toEqual([
      "backups/weekly/2026-11-30.json.gz.enc",
      "backups/weekly/2026-12-07.json.gz.enc",
    ]);
    expect(await keysUnder("backups/monthly/")).toEqual(["backups/monthly/2026-12.json.gz.enc"]);
  });

  test("weekly は5つ目、monthly は13個目から古いものを消す", async () => {
    for (let w = 0; w < 6; w++) {
      await env.DATA.put(
        `backups/weekly/2026-10-${String(5 + w).padStart(2, "0")}.json.gz.enc`,
        "old",
      );
    }
    const months = [
      ...Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, "0")}`),
      "2026-01",
    ];
    for (const month of months) await env.DATA.put(`backups/monthly/${month}.json.gz.enc`, "old");
    await runBackup({
      data: env.DATA,
      read: readerWith({}),
      encryptionKey: KEY,
      now: new Date(START),
    });
    expect(await keysUnder("backups/weekly/")).toHaveLength(4);
    expect(await keysUnder("backups/monthly/")).toHaveLength(12);
    expect(await keysUnder("backups/monthly/")).toContain("backups/monthly/2026-12.json.gz.enc");
  });

  test("weekly と monthly は、その週・月で最初に成功したものを上書きしない", async () => {
    await runBackup({
      data: env.DATA,
      read: readerWith({ works: [{ id: "first" }] }),
      encryptionKey: KEY,
      now: new Date(START),
    });
    await runBackup({
      data: env.DATA,
      read: readerWith({ works: [{ id: "second" }] }),
      encryptionKey: KEY,
      now: new Date(START + DAY),
    });
    const weekly = await env.DATA.get("backups/weekly/2026-11-30.json.gz.enc");
    const snap = await decryptBackup(new Uint8Array(await weekly!.arrayBuffer()), KEY);
    expect(snap.tables.works).toEqual([{ id: "first" }]);
  });

  test("保存した daily を復号すると、読んだ全表の行になる", async () => {
    const rows = Object.fromEntries(
      BACKUP_TABLES.map((t) => [t, [{ id: `${t}-1` }]]),
    ) as unknown as Record<TableName, Row[]>;
    const res = await runBackup({
      data: env.DATA,
      read: readerWith(rows),
      encryptionKey: KEY,
      now: new Date(START),
    });
    expect(res.ok).toBe(true);
    const obj = await env.DATA.get("backups/daily/2026-12-01.json.gz.enc");
    const snap = await decryptBackup(new Uint8Array(await obj!.arrayBuffer()), KEY);
    expect(snap).toEqual({ version: 1, createdAt: new Date(START).toISOString(), tables: rows });
    if (res.ok) expect(res.snapshot).toEqual(snap);
  });

  test("読み出しに失敗したら ok: false、失敗を記録し、バックアップを書かない", async () => {
    const res = await runBackup({
      data: env.DATA,
      read: async () => {
        throw new Error("connection refused");
      },
      encryptionKey: KEY,
      now: new Date(START),
    });
    expect(res.ok).toBe(false);
    expect(await keysUnder("backups/")).toEqual([]);
    const status = await (await env.DATA.get("state/backup-status.json"))!.json();
    expect(status).toMatchObject({
      lastFailureAt: new Date(START).toISOString(),
      lastSuccessAt: null,
    });
  });

  test("鍵がなくても読み出しは行い、失敗を記録する", async () => {
    const read = vi.fn(readerWith({}));
    const res = await runBackup({
      data: env.DATA,
      read,
      encryptionKey: undefined,
      now: new Date(START),
    });
    expect(res.ok).toBe(false);
    expect(read).toHaveBeenCalledTimes(BACKUP_TABLES.length);
    expect(await keysUnder("backups/")).toEqual([]);
    const status = (await (await env.DATA.get("state/backup-status.json"))!.json()) as {
      lastError: string;
    };
    expect(status.lastError).toContain("BACKUP_ENCRYPTION_KEY");
  });
});

describe("GET /backups/status", () => {
  async function status(now: Date): Promise<BackupStatus> {
    const res = await createApp(testDeps({ now: () => now })).request(
      "/backups/status",
      { headers: authHeaders() },
      env,
    );
    expect(res.status).toBe(200);
    return res.json();
  }

  test("まだ一度もなければ needsAttention は true", async () => {
    expect(await status(new Date(START))).toEqual({
      lastSuccessAt: null,
      lastFailureAt: null,
      lastError: null,
      needsAttention: true,
    });
  });

  test("成功の後は false、27時間後は true、失敗の後は true", async () => {
    await runBackup({
      data: env.DATA,
      read: readerWith({}),
      encryptionKey: KEY,
      now: new Date(START),
    });
    expect((await status(new Date(START + 60_000))).needsAttention).toBe(false);
    expect((await status(new Date(START + 25 * 60 * 60 * 1000))).needsAttention).toBe(false);
    expect((await status(new Date(START + 27 * 60 * 60 * 1000))).needsAttention).toBe(true);
    await runBackup({
      data: env.DATA,
      read: readerWith({}),
      encryptionKey: undefined,
      now: new Date(START + DAY),
    });
    const after = await status(new Date(START + DAY + 60_000));
    expect(after.needsAttention).toBe(true);
    expect(after.lastSuccessAt).toBe(new Date(START).toISOString());
  });

  test("ログインしていなければ 401", async () => {
    const res = await createApp(testDeps()).request("/backups/status", {}, env);
    expect(res.status).toBe(401);
  });
});
