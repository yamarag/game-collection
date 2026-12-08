import { IMAGE_COLUMNS, type BackupSnapshot } from "../backup/tables";

// Workers 専用の型や API は使わない（結合テストから Node/Bun でも読み込む）

/** 行から参照されている画像を "<owner_id>/<image_key>" の形で集める */
export function referencedImages(snapshot: BackupSnapshot): Set<string> {
  const refs = new Set<string>();
  for (const { table, column } of IMAGE_COLUMNS) {
    for (const row of snapshot.tables[table]) {
      const key = row[column];
      const owner = row.owner_id;
      if (typeof key === "string" && typeof owner === "string") refs.add(`${owner}/${key}`);
    }
  }
  return refs;
}
