import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BACKUP_TABLES,
  danglingReferences,
  duplicateKeys,
  IMAGE_COLUMNS,
  primaryKeyOf,
  type BackupSnapshot,
  type Row,
  type TableName,
} from "../../relay/src/backup/tables";

const USAGE =
  "使い方: bun run backup:restore -- --file <バックアップのファイル> --owner-email <メールアドレス> [--replace] [--source-owner-id <ID>] [--without-images]";

export type RestoreArgs = {
  file: string;
  ownerEmail: string;
  sourceOwnerId?: string;
  replace: boolean;
  withoutImages: boolean;
};

export function parseRestoreArgs(argv: string[]): RestoreArgs {
  const values: Record<string, string> = {};
  let replace = false;
  let withoutImages = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--replace") {
      replace = true;
    } else if (arg === "--without-images") {
      withoutImages = true;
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
    withoutImages,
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
// 主キーで探すときの1回の件数。値を URL に入れるので、長くなりすぎないようにする
const LOOKUP_CHUNK = 100;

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
 * 戻す行と主キーが重なる、戻す先の利用者以外の行がある表を「表.主キー（件数）」で返す。
 * 同じ DB の別のアカウントへ戻すとき、元の利用者の行が残っていると主キーの重複で止まる。
 * 戻す先の利用者の行は、--replace で消すので数えない
 */
async function keysTakenByOthers(
  admin: SupabaseClient,
  rowsByTable: Record<TableName, Row[]>,
  targetOwnerId: string,
): Promise<string[]> {
  const taken: string[] = [];
  for (const table of BACKUP_TABLES) {
    const key = primaryKeyOf(table);
    // owner_id が主キーの表は、戻す先の利用者の行にしかならない
    if (key === "owner_id") continue;
    const values = rowsByTable[table].map((row) => row[key]);
    let count = 0;
    for (let i = 0; i < values.length; i += LOOKUP_CHUNK) {
      const { data, error } = await admin
        .from(table)
        .select(key)
        .in(key, values.slice(i, i + LOOKUP_CHUNK))
        .neq("owner_id", targetOwnerId);
      if (error) throw new Error(`${table} を確かめられませんでした: ${error.message}`);
      count += data.length;
    }
    if (count > 0) taken.push(`${table}.${key}（${count}件）`);
  }
  return taken;
}

function hasImageReferences(snapshot: BackupSnapshot, ownerId: string): boolean {
  return IMAGE_COLUMNS.some(({ table, column }) =>
    (snapshot.tables[table] ?? []).some((row) => row.owner_id === ownerId && row[column]),
  );
}

/**
 * スナップショットを、targetOwnerId の利用者の行として戻す。id と created_at はそのまま。
 * 戻す先に行があるときは replace がなければ断る。途中で失敗したときは、表の途中まで戻った状態になる。
 */
export async function restoreSnapshot(
  admin: SupabaseClient,
  snapshot: BackupSnapshot,
  opts: {
    targetOwnerId: string;
    sourceOwnerId?: string;
    replace: boolean;
    withoutImages?: boolean;
  },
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
  // 戻す先を消す前に確かめる。ID の打ち間違いで、消したあと0件を戻して終わらないように
  if (!source || !owners.includes(source)) {
    throw new Error("戻す元の利用者の行がバックアップにありません");
  }
  // 戻す行を、戻す先に触れる前に確かめる。戻す途中で止まると、--replace なら消した後で止まる
  const sourceTables = Object.fromEntries(
    BACKUP_TABLES.map((table) => [
      table,
      (snapshot.tables[table] ?? []).filter((row) => row.owner_id === source),
    ]),
  );
  // 主キーが重なる行があると、主キーの重複に止められる
  const duplicates = duplicateKeys(sourceTables);
  if (duplicates.length > 0) {
    throw new Error(
      `バックアップに主キーが重なる行があります（${duplicates.join(", ")}）。別の日のバックアップを使ってください`,
    );
  }
  // 参照先のない行があると、外部キーに止められる
  const dangling = danglingReferences(sourceTables);
  if (dangling.length > 0) {
    throw new Error(
      `バックアップの表の間で参照が合わない行があります（${dangling.join(", ")}）。別の日のバックアップを使ってください`,
    );
  }
  // 画像は R2 の「所有者ID/画像のキー」に置いてあり、所有者が変わると表示できなくなる
  if (
    source !== opts.targetOwnerId &&
    !opts.withoutImages &&
    hasImageReferences(snapshot, source)
  ) {
    throw new Error(
      `画像は元の利用者 ID（${source}）のもとに保存されています。user:create の --id でこの ID のアカウントを作り直してから戻してください。` +
        "画像を引き継がずに戻すときは --without-images を付けてください",
    );
  }

  // 画像を引き継がずに別の所有者へ戻すときは、表示できない参照を残さない。
  // 画像の列は空にし、写真（image_key が必須）の行は戻さない
  const dropImages = source !== opts.targetOwnerId && hasImageReferences(snapshot, source);
  const rowsByTable = {} as Record<TableName, Row[]>;
  for (const table of BACKUP_TABLES) {
    const imageColumns = IMAGE_COLUMNS.filter((c) => c.table === table).map((c) => c.column);
    rowsByTable[table] =
      dropImages && table === "photos"
        ? []
        : sourceTables[table].map((row) => {
            const out: Row = { ...row, owner_id: opts.targetOwnerId };
            if (dropImages) for (const column of imageColumns) out[column] = null;
            return out;
          });
  }
  // 同じ DB の別のアカウントへ戻すとき、元の利用者の行が残っていると、消した後で主キーの重複に止められる
  const taken = await keysTakenByOthers(admin, rowsByTable, opts.targetOwnerId);
  if (taken.length > 0) {
    throw new Error(
      `戻す行が、この DB のほかの利用者の行と主キーが重なります（${taken.join(", ")}）。` +
        "元の利用者のアカウントへ戻すか、元の利用者の行を消してから戻してください",
    );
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
    const rows = rowsByTable[table];
    for (let i = 0; i < rows.length; i += CHUNK) {
      const { error } = await admin.from(table).insert(rows.slice(i, i + CHUNK));
      if (error) throw new Error(`${table} を戻せませんでした: ${error.message}`);
    }
    counts[table] = rows.length;
  }
  return counts;
}

/** 戻す先のアカウントがないときの案内。Supabase を作り直したときは、元の ID でアカウントを作り直す */
export function missingAccountMessage(snapshot: BackupSnapshot, email: string): string {
  const owners = snapshotOwners(snapshot);
  const lines = [`${email} のアカウントがありません。`];
  if (owners.length > 0) {
    lines.push(
      "画像を引き継ぐため、バックアップと同じユーザーIDでアカウントを作り直してから戻してください：",
      ...owners.map((id) => `  bun run user:create ${email} --id ${id}`),
    );
  }
  return lines.join("\n");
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
