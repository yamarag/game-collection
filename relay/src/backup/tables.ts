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

export async function takeSnapshot(
  read: (table: TableName) => Promise<Row[]>,
  now: Date,
): Promise<BackupSnapshot> {
  const tables = {} as Record<TableName, Row[]>;
  for (const table of BACKUP_TABLES) tables[table] = await read(table);
  return { version: 1, createdAt: now.toISOString(), tables };
}
