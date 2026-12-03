import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BACKUP_TABLES,
  type BackupSnapshot,
  type Row,
  type TableName,
} from "../../relay/src/backup/tables";

const USAGE =
  "使い方: bun run backup:restore -- --file <バックアップのファイル> --owner-email <メールアドレス> [--replace] [--source-owner-id <ID>]";

export type RestoreArgs = {
  file: string;
  ownerEmail: string;
  sourceOwnerId?: string;
  replace: boolean;
};

export function parseRestoreArgs(argv: string[]): RestoreArgs {
  const values: Record<string, string> = {};
  let replace = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--replace") {
      replace = true;
    } else if (arg === "--file" || arg === "--owner-email" || arg === "--source-owner-id") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) throw new Error(USAGE);
      values[arg] = value;
      i++;
    } else {
      throw new Error(USAGE);
    }
  }
  if (!values["--file"] || !values["--owner-email"]) throw new Error(USAGE);
  return {
    file: values["--file"],
    ownerEmail: values["--owner-email"],
    ...(values["--source-owner-id"] ? { sourceOwnerId: values["--source-owner-id"] } : {}),
    replace,
  };
}

export function snapshotOwners(snapshot: BackupSnapshot): string[] {
  const owners = new Set<string>();
  for (const table of BACKUP_TABLES) {
    for (const row of snapshot.tables[table] ?? []) {
      if (typeof row.owner_id === "string") owners.add(row.owner_id);
    }
  }
  return [...owners];
}

// 戻す先の行を消す順。ほかの表は連鎖で消える（platforms は editions・console_models が消えてから）
const WIPE_ORDER: TableName[] = [
  "works",
  "console_models",
  "wishlist_items",
  "platforms",
  "user_settings",
];
const CHUNK = 500;

async function hasRows(admin: SupabaseClient, ownerId: string): Promise<boolean> {
  for (const table of BACKUP_TABLES) {
    const { count, error } = await admin
      .from(table)
      .select("owner_id", { count: "exact", head: true })
      .eq("owner_id", ownerId);
    if (error) throw new Error(`${table} を確かめられませんでした: ${error.message}`);
    if ((count ?? 0) > 0) return true;
  }
  return false;
}

/**
 * スナップショットを、targetOwnerId の利用者の行として戻す。id と created_at はそのまま。
 * 戻す先に行があるときは replace がなければ断る。途中で失敗したときは、表の途中まで戻った状態になる。
 */
export async function restoreSnapshot(
  admin: SupabaseClient,
  snapshot: BackupSnapshot,
  opts: { targetOwnerId: string; sourceOwnerId?: string; replace: boolean },
): Promise<Record<TableName, number>> {
  const owners = snapshotOwners(snapshot);
  let source = opts.sourceOwnerId;
  if (!source) {
    if (owners.length > 1) {
      throw new Error(
        "バックアップに複数の利用者の行があります。--source-owner-id で戻す元の利用者を指定してください",
      );
    }
    source = owners[0];
  }

  if (await hasRows(admin, opts.targetOwnerId)) {
    if (!opts.replace) {
      throw new Error(
        "戻す先のアカウントにデータがあります。消して戻すときは --replace を付けてください",
      );
    }
    for (const table of WIPE_ORDER) {
      const { error } = await admin.from(table).delete().eq("owner_id", opts.targetOwnerId);
      if (error) throw new Error(`${table} を消せませんでした: ${error.message}`);
    }
  }

  const counts = {} as Record<TableName, number>;
  for (const table of BACKUP_TABLES) {
    const rows: Row[] = (snapshot.tables[table] ?? [])
      .filter((row) => row.owner_id === source)
      .map((row) => ({ ...row, owner_id: opts.targetOwnerId }));
    for (let i = 0; i < rows.length; i += CHUNK) {
      const { error } = await admin.from(table).insert(rows.slice(i, i + CHUNK));
      if (error) throw new Error(`${table} を戻せませんでした: ${error.message}`);
    }
    counts[table] = rows.length;
  }
  return counts;
}

export async function findUserIdByEmail(admin: SupabaseClient, email: string): Promise<string> {
  const target = email.trim().toLowerCase();
  const perPage = 200;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`ユーザーを探せませんでした: ${error.message}`);
    const user = data.users.find((u) => u.email?.toLowerCase() === target);
    if (user) return user.id;
    if (data.users.length < perPage) break;
  }
  throw new Error("ユーザーが見つかりません");
}
