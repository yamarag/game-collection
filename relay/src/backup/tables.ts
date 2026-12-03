// バックアップの対象の表（戻す順）。Workers 専用の API は使わない（戻しのスクリプトからも読む）

export const BACKUP_TABLES = [
  "platforms",
  "works",
  "editions",
  "copies",
  "console_models",
  "console_units",
  "photos",
  "wishlist_items",
  "user_settings",
] as const;

export type TableName = (typeof BACKUP_TABLES)[number];

/** 画像を参照している列 */
export const IMAGE_COLUMNS: ReadonlyArray<{ table: TableName; column: string }> = [
  { table: "works", column: "cover_image_key" },
  { table: "editions", column: "image_key" },
  { table: "console_models", column: "image_key" },
  { table: "photos", column: "image_key" },
];

export function primaryKeyOf(table: TableName): string {
  return table === "user_settings" ? "owner_id" : "id";
}

export type Row = Record<string, unknown>;

export interface BackupSnapshot {
  version: 1;
  createdAt: string;
  tables: Record<TableName, Row[]>;
}

/**
 * 表の間の参照（外部キー）。参照先はどれも id。
 * スキーマの外部キーと一致することを supabase/tests/13_backup_references.test.sql で確かめる
 */
export const REFERENCES: ReadonlyArray<{ table: TableName; column: string; parent: TableName }> = [
  { table: "editions", column: "work_id", parent: "works" },
  { table: "editions", column: "platform_id", parent: "platforms" },
  { table: "copies", column: "edition_id", parent: "editions" },
  { table: "console_models", column: "platform_id", parent: "platforms" },
  { table: "console_units", column: "console_model_id", parent: "console_models" },
  { table: "photos", column: "copy_id", parent: "copies" },
  { table: "photos", column: "console_unit_id", parent: "console_units" },
  { table: "wishlist_items", column: "edition_id", parent: "editions" },
];

/** 参照先の行がない参照を「表.列=値」で返す。空なら、戻すときに外部キーで止まらない */
export function danglingReferences(tables: Partial<Record<TableName, Row[]>>): string[] {
  const ids = new Map<TableName, Set<unknown>>();
  const idsOf = (table: TableName) => {
    let set = ids.get(table);
    if (!set) {
      set = new Set((tables[table] ?? []).map((row) => row.id));
      ids.set(table, set);
    }
    return set;
  };
  const dangling: string[] = [];
  for (const { table, column, parent } of REFERENCES) {
    for (const row of tables[table] ?? []) {
      const value = row[column];
      if (value != null && !idsOf(parent).has(value)) {
        dangling.push(`${table}.${column}=${String(value)}`);
      }
    }
  }
  return dangling;
}

const SNAPSHOT_ATTEMPTS = 3;

/**
 * 全表を読む。表は1つずつ読むので、読むあいだに行が足されたり消されたりすると、
 * 参照先のない行が入ることがある（戻すときに外部キーで止まる）。そのときは全表を読み直す
 */
export async function takeSnapshot(
  read: (table: TableName) => Promise<Row[]>,
  now: Date,
): Promise<BackupSnapshot> {
  let dangling: string[] = [];
  for (let attempt = 0; attempt < SNAPSHOT_ATTEMPTS; attempt++) {
    const tables = {} as Record<TableName, Row[]>;
    for (const table of BACKUP_TABLES) tables[table] = await read(table);
    dangling = danglingReferences(tables);
    if (dangling.length === 0) return { version: 1, createdAt: now.toISOString(), tables };
  }
  throw new Error(
    `読み直しても、表の間で参照が合わない行があります（${dangling.slice(0, 5).join(", ")}）`,
  );
}
