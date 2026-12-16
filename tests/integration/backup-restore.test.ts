import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test } from "vitest";
import { decryptBackup, encryptBackup } from "../../relay/src/backup/crypto";
import { fetchAllRows } from "../../relay/src/backup/supabase-rest";
import {
  BACKUP_TABLES,
  takeSnapshot,
  type BackupSnapshot,
  type Row,
  type TableName,
} from "../../relay/src/backup/tables";
import { restoreSnapshot } from "../../scripts/lib/restore";
import {
  adminClient,
  createUserTracker,
  secretKey,
  signedInClient,
  uniqueEmail,
  url,
} from "./helpers";

// 書き出し→暗号化→復号→戻す を、手元の Supabase で確かめる
const users = createUserTracker();
const password = "Backup-restore-test-password";
const ENCRYPTION = Buffer.alloc(32, 7).toString("base64");

async function createAccount(): Promise<{ id: string; email: string; client: SupabaseClient }> {
  const email = uniqueEmail();
  const { data, error } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  users.track(data.user.id);
  return { id: data.user.id, email, client: await signedInClient(email, password) };
}

async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data;
}

// 全9表に1行以上入れる
async function seed(client: SupabaseClient): Promise<void> {
  const platform = await must(
    client
      .from("platforms")
      .insert({ name: "Nintendo Switch", short_label: "SW", color: "red", sort_order: 1 })
      .select()
      .single(),
  );
  const work = await must(
    client
      .from("works")
      .insert({ title: "ゼルダの伝説", cover_image_key: randomUUID() })
      .select()
      .single(),
  );
  const edition = await must(
    client
      .from("editions")
      .insert({
        work_id: work.id,
        platform_id: platform.id,
        jan: "4902370550733",
        source: "rakuten",
        source_ref: "4902370550733",
      })
      .select()
      .single(),
  );
  const copy = await must(
    client
      .from("copies")
      .insert({
        edition_id: edition.id,
        format: "package",
        condition: 4,
        has_box: true,
        has_manual: false,
        memo: "メモ",
      })
      .select()
      .single(),
  );
  await must(client.from("photos").insert({ copy_id: copy.id, image_key: randomUUID() }));
  const model = await must(
    client
      .from("console_models")
      .insert({ platform_id: platform.id, model_number: "HAC-001" })
      .select()
      .single(),
  );
  const unit = await must(
    client
      .from("console_units")
      .insert({
        console_model_id: model.id,
        condition: 3,
        has_box: true,
        has_manual: true,
        has_accessories: false,
      })
      .select()
      .single(),
  );
  await must(client.from("photos").insert({ console_unit_id: unit.id, image_key: randomUUID() }));
  await must(client.from("wishlist_items").insert({ edition_id: edition.id, memo: "ほしい" }));
  await must(
    client.from("user_settings").insert({ source_priority: ["yahoo", "rakuten", "igdb"] }),
  );
}

const readAll = (table: TableName) =>
  fetchAllRows(table, { supabaseUrl: url, secretKey, fetch: globalThis.fetch });

function onlyOwner(snap: BackupSnapshot, ownerId: string): BackupSnapshot {
  const tables = {} as Record<TableName, Row[]>;
  for (const t of BACKUP_TABLES) tables[t] = snap.tables[t].filter((r) => r.owner_id === ownerId);
  return { ...snap, tables };
}

async function rowsOf(ownerId: string): Promise<Record<TableName, Row[]>> {
  const out = {} as Record<TableName, Row[]>;
  for (const t of BACKUP_TABLES) {
    const rows = await must(adminClient.from(t).select("*").eq("owner_id", ownerId));
    out[t] = (rows as Row[]).sort((a, b) =>
      String(a.id ?? a.owner_id).localeCompare(String(b.id ?? b.owner_id)),
    );
  }
  return out;
}

async function wipe(ownerId: string): Promise<void> {
  for (const t of [
    "works",
    "console_models",
    "wishlist_items",
    "platforms",
    "user_settings",
  ] as const) {
    await must(adminClient.from(t).delete().eq("owner_id", ownerId));
  }
}

let a: { id: string; email: string; client: SupabaseClient };

beforeEach(async () => {
  a = await createAccount();
  await seed(a.client);
});

afterEach(() => users.cleanup());

test("書き出し→暗号化→復号→戻すと、全表の行が元どおりになる", async () => {
  const before = await rowsOf(a.id);
  for (const t of BACKUP_TABLES) expect(before[t].length, t).toBeGreaterThan(0);
  const snap = onlyOwner(await takeSnapshot(readAll, new Date()), a.id);
  const restored = await decryptBackup(await encryptBackup(snap, ENCRYPTION), ENCRYPTION);

  const counts = await restoreSnapshot(adminClient, restored, {
    targetOwnerId: a.id,
    replace: true,
  });
  expect(counts).toEqual(Object.fromEntries(BACKUP_TABLES.map((t) => [t, before[t].length])));
  expect(await rowsOf(a.id)).toEqual(before);
});

test("戻す先に行があり replace がなければ、何も変えずに断る", async () => {
  const before = await rowsOf(a.id);
  const snap = onlyOwner(await takeSnapshot(readAll, new Date()), a.id);
  await expect(
    restoreSnapshot(adminClient, snap, { targetOwnerId: a.id, replace: false }),
  ).rejects.toThrow(/--replace/);
  expect(await rowsOf(a.id)).toEqual(before);
});

test("別の利用者 B へ戻すと、owner_id が B になり、B でログインして読める", async () => {
  const snap = onlyOwner(await takeSnapshot(readAll, new Date()), a.id);
  await wipe(a.id);
  const b = await createAccount();
  await restoreSnapshot(adminClient, snap, {
    targetOwnerId: b.id,
    replace: false,
    withoutImages: true,
  });
  const works = await must(b.client.from("works").select("id, title, owner_id"));
  expect(works).toEqual([{ id: snap.tables.works[0].id, title: "ゼルダの伝説", owner_id: b.id }]);
  // 画像は引き継がないので、画像の列は空にし、写真の行は戻さない（壊れた参照を残さない）
  expect(await must(b.client.from("photos").select("id"))).toEqual([]);
  for (const [table, column] of [
    ["works", "cover_image_key"],
    ["editions", "image_key"],
    ["console_models", "image_key"],
  ] as const) {
    const rows = (await must(b.client.from(table).select(column))) as Row[];
    expect(rows.length, table).toBeGreaterThan(0);
    expect(
      rows.every((r) => r[column] === null),
      table,
    ).toBe(true);
  }
});

test("同じ DB のほかの利用者と主キーが重なるなら、戻す先を消す前に断る", async () => {
  // A の行は DB に残ったまま、A のバックアップを B へ戻す
  const snap = onlyOwner(await takeSnapshot(readAll, new Date()), a.id);
  const aBefore = await rowsOf(a.id);
  const b = await createAccount();
  await seed(b.client);
  const bBefore = await rowsOf(b.id);
  await expect(
    restoreSnapshot(adminClient, snap, { targetOwnerId: b.id, replace: true, withoutImages: true }),
  ).rejects.toThrow(/ほかの利用者の行と主キーが重なります/);
  expect(await rowsOf(b.id)).toEqual(bBefore);
  expect(await rowsOf(a.id)).toEqual(aBefore);

  // 戻す先が空でも、途中まで戻して止まらない
  const c = await createAccount();
  await expect(
    restoreSnapshot(adminClient, snap, {
      targetOwnerId: c.id,
      replace: false,
      withoutImages: true,
    }),
  ).rejects.toThrow(/ほかの利用者の行と主キーが重なります/);
  for (const rows of Object.values(await rowsOf(c.id))) expect(rows).toEqual([]);
});

test("所有者が2人いるスナップショットで sourceOwnerId がなければ断り、あればその人の行だけ戻す", async () => {
  const b = await createAccount();
  await seed(b.client);
  const all = await takeSnapshot(readAll, new Date());
  const both = {
    ...all,
    tables: Object.fromEntries(
      BACKUP_TABLES.map((t) => [
        t,
        all.tables[t].filter((r) => r.owner_id === a.id || r.owner_id === b.id),
      ]),
    ),
  } as BackupSnapshot;
  const bBefore = await rowsOf(b.id);
  await expect(
    restoreSnapshot(adminClient, both, { targetOwnerId: a.id, replace: true }),
  ).rejects.toThrow(/source-owner-id/);

  const aBefore = await rowsOf(a.id);
  await restoreSnapshot(adminClient, both, {
    targetOwnerId: a.id,
    sourceOwnerId: a.id,
    replace: true,
  });
  expect(await rowsOf(a.id)).toEqual(aBefore);
  expect(await rowsOf(b.id)).toEqual(bBefore);
});

test("画像を参照する行を別の利用者へ戻すときは、withoutImages がなければ何も変えずに断る", async () => {
  const snap = onlyOwner(await takeSnapshot(readAll, new Date()), a.id);
  const b = await createAccount();
  await seed(b.client);
  const bBefore = await rowsOf(b.id);
  await expect(
    restoreSnapshot(adminClient, snap, { targetOwnerId: b.id, replace: true }),
  ).rejects.toThrow(new RegExp(`${a.id}.*--id`));
  expect(await rowsOf(b.id)).toEqual(bBefore);
});

test("sourceOwnerId がバックアップにない利用者なら、何も変えずに断る", async () => {
  const before = await rowsOf(a.id);
  const snap = onlyOwner(await takeSnapshot(readAll, new Date()), a.id);
  await expect(
    restoreSnapshot(adminClient, snap, {
      targetOwnerId: a.id,
      sourceOwnerId: randomUUID(),
      replace: true,
    }),
  ).rejects.toThrow(/バックアップにありません/);
  expect(await rowsOf(a.id)).toEqual(before);
});

test("空のバックアップは、何も変えずに断る", async () => {
  const before = await rowsOf(a.id);
  const snap = onlyOwner(await takeSnapshot(readAll, new Date()), randomUUID());
  await expect(
    restoreSnapshot(adminClient, snap, { targetOwnerId: a.id, replace: true }),
  ).rejects.toThrow(/バックアップにありません/);
  expect(await rowsOf(a.id)).toEqual(before);
});

test("戻しのスクリプトは、参照が合わないバックアップを断り、標準エラーに行の ID を出さない", async () => {
  const before = await rowsOf(a.id);
  const snap = onlyOwner(await takeSnapshot(readAll, new Date()), a.id);
  // 作品の行を抜くと、版の work_id の参照先がなくなる
  const workIds = snap.tables.works.map((row) => String(row.id));
  const editionIds = snap.tables.editions.map((row) => String(row.id));
  expect(workIds.length).toBeGreaterThan(0);
  snap.tables.works = [];
  const dir = mkdtempSync(join(tmpdir(), "restore-dangling-"));
  try {
    const file = join(dir, "backup.json.gz.enc");
    writeFileSync(file, await encryptBackup(snap, ENCRYPTION));
    const result = spawnSync(
      "bun",
      ["scripts/restore-backup.ts", "--file", file, "--owner-email", a.email, "--replace"],
      {
        cwd: resolve(import.meta.dirname, "../.."),
        encoding: "utf8",
        env: {
          ...process.env,
          SUPABASE_URL: url,
          SUPABASE_SECRET_KEY: secretKey,
          BACKUP_ENCRYPTION_KEY: ENCRYPTION,
        },
      },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("editions.work_id（1件）");
    const output = result.stdout + result.stderr;
    for (const id of [...workIds, ...editionIds]) expect(output).not.toContain(id);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  expect(await rowsOf(a.id)).toEqual(before);
});
