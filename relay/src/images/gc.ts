import { IMAGE_COLUMNS, type BackupSnapshot } from "../backup/tables";

const ORPHANS_KEY = "state/image-orphans.json";
const DAY_MS = 24 * 60 * 60 * 1000;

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

async function readOrphans(data: R2Bucket): Promise<Record<string, string>> {
  const obj = await data.get(ORPHANS_KEY);
  if (!obj) return {};
  try {
    return (await obj.json()) as Record<string, string>;
  } catch {
    return {};
  }
}

/**
 * 参照されない画像を記録し、記録から graceDays 日たったものを消す。
 * 途中で参照が戻れば記録から外す。残った画像の合計バイト数を返す。
 */
export async function collectImageGarbage(opts: {
  images: R2Bucket;
  data: R2Bucket;
  referenced: Set<string>;
  now: Date;
  graceDays?: number;
}): Promise<{ deleted: number; marked: number; totalBytes: number }> {
  const graceMs = (opts.graceDays ?? 30) * DAY_MS;
  const groups = new Map<string, { keys: string[]; bytes: number }>();
  let cursor: string | undefined;
  do {
    const page = await opts.images.list({ prefix: "images/", cursor });
    for (const obj of page.objects) {
      const parts = obj.key.split("/");
      if (parts.length !== 4) continue;
      const id = `${parts[1]}/${parts[2]}`;
      const group = groups.get(id) ?? { keys: [], bytes: 0 };
      group.keys.push(obj.key);
      group.bytes += obj.size;
      groups.set(id, group);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  const orphans = await readOrphans(opts.data);
  let deleted = 0;
  let marked = 0;
  let totalBytes = 0;
  for (const [id, group] of groups) {
    if (opts.referenced.has(id)) {
      delete orphans[id];
    } else if (!orphans[id]) {
      orphans[id] = opts.now.toISOString();
      marked++;
    } else if (opts.now.getTime() - Date.parse(orphans[id]) >= graceMs) {
      await opts.images.delete(group.keys);
      delete orphans[id];
      deleted++;
      continue;
    }
    totalBytes += group.bytes;
  }
  for (const id of Object.keys(orphans)) if (!groups.has(id)) delete orphans[id];
  await opts.data.put(ORPHANS_KEY, JSON.stringify(orphans));
  return { deleted, marked, totalBytes };
}
