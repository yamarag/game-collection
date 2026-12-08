import { env } from "cloudflare:test";
import type { BackupStatus } from "../src/api-types";
import { createApp } from "../src/app";
import { decryptBackup } from "../src/backup/crypto";
import { runBackup } from "../src/backup/run";
import { fetchAllRows } from "../src/backup/supabase-rest";
import {
  BACKUP_TABLES,
  danglingReferences,
  duplicateKeys,
  type Row,
  type TableName,
} from "../src/backup/tables";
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

/**
 * PostgREST の代わり。order・`列=gt.値`・limit・Range を解釈し、1回読むたびに onRead で行を変えられる。
 * 読んでいる間に行が足されたり消されたりする状況を作る
 */
function fakePostgrest(
  initial: Row[],
  opts: { maxRows?: number; onRead?: (readCount: number, rows: Row[]) => void } = {},
) {
  const rows = [...initial];
  let readCount = 0;
  return (req: Request) => {
    const url = new URL(req.url);
    const order = url.searchParams.get("order")!;
    let result = [...rows].sort((a, b) => (String(a[order]) < String(b[order]) ? -1 : 1));
    for (const [column, value] of url.searchParams) {
      if (value.startsWith("gt.")) {
        result = result.filter((row) => String(row[column]) > value.slice(3));
      }
    }
    let from = 0;
    let count = opts.maxRows ?? Infinity;
    const range = req.headers.get("range");
    if (range) {
      const [start, to] = range.split("-").map(Number);
      from = start;
      count = Math.min(count, to - start + 1);
    }
    const limit = url.searchParams.get("limit");
    if (limit) count = Math.min(count, Number(limit));
    const page = result.slice(from, from + count);
    opts.onRead?.(++readCount, rows);
    return Response.json(page, { status: 200 });
  };
}

const ids = (n: number, prefix = "k") =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefix}${String(i).padStart(4, "0")}` }));

describe("fetchAllRows", () => {
  test("全行を1000件ずつ読み、空のページで止める。apikey に秘密キーを付ける", async () => {
    const handler = fakePostgrest(ids(2500));
    const fetch = fakeFetch({
      "https://sb.test/rest/v1/works": (req) => {
        expect(req.headers.get("apikey")).toBe("secret-x");
        expect(new URL(req.url).searchParams.get("select")).toBe("*");
        return handler(req);
      },
    });
    const rows = await fetchAllRows("works", {
      supabaseUrl: "https://sb.test",
      secretKey: "secret-x",
      fetch,
    });
    expect(rows).toEqual(ids(2500));
    expect(fetch.calls).toHaveLength(4);
  });

  test("サーバーの max_rows が頼んだ件数より小さくても、空のページまで続ける", async () => {
    const fetch = fakeFetch({
      "https://sb.test/rest/v1/works": fakePostgrest(ids(5), { maxRows: 2 }),
    });
    const rows = await fetchAllRows("works", {
      supabaseUrl: "https://sb.test",
      secretKey: "s",
      fetch,
      pageSize: 4,
    });
    expect(rows).toEqual(ids(5));
  });

  test("ページの間に、前に来る行が足されても、同じ行を2回読まない", async () => {
    const fetch = fakeFetch({
      "https://sb.test/rest/v1/works": fakePostgrest(ids(5), {
        onRead: (n, rows) => {
          if (n === 1) rows.push({ id: "a-added" });
        },
      }),
    });
    const rows = await fetchAllRows("works", {
      supabaseUrl: "https://sb.test",
      secretKey: "s",
      fetch,
      pageSize: 3,
    });
    // 読み始めた後に足された行が入るかどうかは問わない
    expect(rows.filter((r) => r.id !== "a-added")).toEqual(ids(5));
  });

  test("ページの間に、読み終えた行が消されても、まだ読んでいない行を飛ばさない", async () => {
    const fetch = fakeFetch({
      "https://sb.test/rest/v1/works": fakePostgrest(ids(5), {
        onRead: (n, rows) => {
          if (n === 1) rows.splice(0, 1);
        },
      }),
    });
    const rows = await fetchAllRows("works", {
      supabaseUrl: "https://sb.test",
      secretKey: "s",
      fetch,
      pageSize: 3,
    });
    expect(rows).toEqual(ids(5));
  });

  test("user_settings は owner_id で並べ、owner_id の続きで読む", async () => {
    const all = Array.from({ length: 5 }, (_, i) => ({ owner_id: `o${i}` }));
    const handler = fakePostgrest(all, {
      onRead: (n, rows) => {
        if (n === 1) rows.push({ owner_id: "a-added" });
      },
    });
    const fetch = fakeFetch({
      "https://sb.test/rest/v1/user_settings": (req) => {
        expect(new URL(req.url).searchParams.get("order")).toBe("owner_id");
        return handler(req);
      },
    });
    const rows = await fetchAllRows("user_settings", {
      supabaseUrl: "https://sb.test",
      secretKey: "s",
      fetch,
      pageSize: 2,
    });
    expect(rows.filter((r) => r.owner_id !== "a-added")).toEqual(all);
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

describe("danglingReferences", () => {
  test("参照先の行がない参照を「表.列（行の数）」で返し、値は含めない。null の参照は数えない", () => {
    expect(
      danglingReferences({
        platforms: [{ id: "p1" }],
        works: [{ id: "w1" }],
        editions: [
          { id: "e1", work_id: "w1", platform_id: "p1" },
          { id: "e2", work_id: "w2", platform_id: "p1" },
          { id: "e3", work_id: "w3", platform_id: "p9" },
          { id: "e4", work_id: "w3", platform_id: "p1" },
        ],
        copies: [{ id: "c1", edition_id: "e1" }],
        photos: [{ id: "ph1", copy_id: "c1", console_unit_id: null }],
      }),
    ).toEqual(["editions.work_id（3件）", "editions.platform_id（1件）"]);
  });

  test("参照がすべてそろっていれば空", () => {
    expect(
      danglingReferences({
        platforms: [{ id: "p1" }],
        console_models: [{ id: "m1", platform_id: "p1" }],
        console_units: [{ id: "u1", console_model_id: "m1" }],
        photos: [{ id: "ph1", copy_id: null, console_unit_id: "u1" }],
      }),
    ).toEqual([]);
  });
});

describe("duplicateKeys", () => {
  test("主キーが重なる表を「表.主キー（重なった値の数）」で返し、値は含めない。user_settings は owner_id で見る", () => {
    expect(
      duplicateKeys({
        platforms: [{ id: "p1" }, { id: "p2" }, { id: "p1" }, { id: "p1" }, { id: "p2" }],
        works: [{ id: "p1" }],
        user_settings: [
          { owner_id: "o1", id: "x" },
          { owner_id: "o1", id: "y" },
        ],
      }),
    ).toEqual(["platforms.id（2件）", "user_settings.owner_id（1件）"]);
  });

  test("重なりがなければ空", () => {
    expect(duplicateKeys({ platforms: [{ id: "p1" }, { id: "p2" }] })).toEqual([]);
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

  test("読むあいだに参照が合わなくなったら、全表を読み直す", async () => {
    let round = 0;
    const read = vi.fn(async (table: TableName): Promise<Row[]> => {
      if (table === "platforms") round++;
      // 1回目は works を読んだ後に作品と版が足された状態（版だけが入る）
      if (table === "platforms") return [{ id: "p1" }];
      if (table === "works") return round === 1 ? [] : [{ id: "w1" }];
      if (table === "editions") return [{ id: "e1", work_id: "w1", platform_id: "p1" }];
      return [];
    });
    const res = await runBackup({ data: env.DATA, read, encryptionKey: KEY, now: new Date(START) });
    expect(res.ok).toBe(true);
    expect(read).toHaveBeenCalledTimes(BACKUP_TABLES.length * 2);
    if (res.ok) expect(res.snapshot.tables.works).toEqual([{ id: "w1" }]);
  });

  test("読み直しても参照が合わなければ ok: false、失敗を記録し、バックアップを書かない", async () => {
    const read = vi.fn(
      readerWith({
        platforms: [{ id: "p1" }],
        editions: [{ id: "e1", work_id: "w9", platform_id: "p1" }],
      }),
    );
    const res = await runBackup({ data: env.DATA, read, encryptionKey: KEY, now: new Date(START) });
    expect(res.ok).toBe(false);
    expect(read).toHaveBeenCalledTimes(BACKUP_TABLES.length * 3);
    expect(await keysUnder("backups/")).toEqual([]);
    const status = (await (await env.DATA.get("state/backup-status.json"))!.json()) as {
      lastError: string;
    };
    expect(status.lastError).toContain("editions.work_id（1件）");
    expect(status.lastError).not.toContain("w9");
    expect(status.lastError).not.toContain("e1");
  });

  test("主キーが重なる行があれば、全表を読み直す", async () => {
    let round = 0;
    const read = vi.fn(async (table: TableName): Promise<Row[]> => {
      if (table === "platforms") round++;
      if (table === "platforms") return round === 1 ? [{ id: "p1" }, { id: "p1" }] : [{ id: "p1" }];
      return [];
    });
    const res = await runBackup({ data: env.DATA, read, encryptionKey: KEY, now: new Date(START) });
    expect(res.ok).toBe(true);
    expect(read).toHaveBeenCalledTimes(BACKUP_TABLES.length * 2);
    if (res.ok) expect(res.snapshot.tables.platforms).toEqual([{ id: "p1" }]);
  });

  test("読み直しても主キーが重なれば ok: false、失敗を記録し、バックアップを書かない", async () => {
    const read = vi.fn(
      readerWith({ platforms: [{ id: "p1" }, { id: "p1" }], user_settings: [{ owner_id: "o1" }] }),
    );
    const res = await runBackup({ data: env.DATA, read, encryptionKey: KEY, now: new Date(START) });
    expect(res.ok).toBe(false);
    expect(read).toHaveBeenCalledTimes(BACKUP_TABLES.length * 3);
    expect(await keysUnder("backups/")).toEqual([]);
    const status = (await (await env.DATA.get("state/backup-status.json"))!.json()) as {
      lastError: string;
    };
    expect(status.lastError).toContain("platforms.id（1件）");
    expect(status.lastError).not.toContain("p1");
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
