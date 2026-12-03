import { encryptBackup } from "./crypto";
import { backupKeys, keysToPrune } from "./retention";
import { recordBackupFailure, recordBackupSuccess } from "./status";
import { takeSnapshot, type BackupSnapshot, type Row, type TableName } from "./tables";

const KEEP = { daily: 7, weekly: 4, monthly: 12 } as const;

async function listKeys(bucket: R2Bucket, prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, cursor });
    keys.push(...page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return keys;
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * バックアップ1回分。読み出し（Supabase への定期アクセスを兼ねる）→ 暗号化 → 保存 → 古いものを消す。
 * 失敗しても例外は投げず、結果を記録して ok: false を返す。
 */
export async function runBackup(deps: {
  data: R2Bucket;
  read: (table: TableName) => Promise<Row[]>;
  encryptionKey: string | undefined;
  now: Date;
}): Promise<{ ok: true; snapshot: BackupSnapshot } | { ok: false; error: string }> {
  const fail = async (error: string) => {
    await recordBackupFailure(deps.data, deps.now, error);
    return { ok: false as const, error };
  };
  let snapshot: BackupSnapshot;
  try {
    snapshot = await takeSnapshot(deps.read, deps.now);
  } catch (err) {
    return fail(`データベースを読めませんでした: ${messageOf(err)}`);
  }
  if (!deps.encryptionKey) return fail("BACKUP_ENCRYPTION_KEY が設定されていません");
  try {
    const bytes = await encryptBackup(snapshot, deps.encryptionKey);
    const keys = backupKeys(deps.now);
    await deps.data.put(keys.daily, bytes);
    for (const key of [keys.weekly, keys.monthly]) {
      if (!(await deps.data.head(key))) await deps.data.put(key, bytes);
    }
    for (const kind of ["daily", "weekly", "monthly"] as const) {
      const stale = keysToPrune(await listKeys(deps.data, `backups/${kind}/`), KEEP[kind]);
      if (stale.length > 0) await deps.data.delete(stale);
    }
  } catch (err) {
    return fail(`バックアップを保存できませんでした: ${messageOf(err)}`);
  }
  await recordBackupSuccess(deps.data, deps.now);
  return { ok: true, snapshot };
}
