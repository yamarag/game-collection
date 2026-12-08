import { runBackup } from "./backup/run";
import type { Row, TableName } from "./backup/tables";
import { collectImageGarbage } from "./images/gc";
import { referencedImages } from "./images/references";
import { recountUsage } from "./images/usage";

export interface DailyDeps {
  images: R2Bucket;
  data: R2Bucket;
  read: (table: TableName) => Promise<Row[]>;
  encryptionKey: string | undefined;
  now: Date;
}

/**
 * 毎日の定期実行：バックアップ（Supabase への定期アクセスを兼ねる）→ 成功したときだけ画像の後始末と保存量の数え直し。
 * 読み出しに失敗した日に後始末を動かすと、すべての画像が「参照なし」になるため。
 */
export async function runDaily(deps: DailyDeps): Promise<void> {
  const backup = await runBackup(deps);
  if (!backup.ok) {
    console.error(`バックアップに失敗しました: ${backup.error}`);
    return;
  }
  try {
    await recountUsage(
      deps.data,
      async () =>
        (
          await collectImageGarbage({
            images: deps.images,
            data: deps.data,
            referenced: referencedImages(backup.snapshot),
            now: deps.now,
          })
        ).totalBytes,
      deps.now,
    );
  } catch (err) {
    console.error("画像の後始末に失敗しました", err);
  }
}
