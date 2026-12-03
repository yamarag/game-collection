import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { decryptBackup } from "../relay/src/backup/crypto";
import {
  findUserIdByEmail,
  missingAccountMessage,
  parseRestoreArgs,
  restoreSnapshot,
} from "./lib/restore";
import { readEnvConfig } from "./lib/prompt";

// バックアップ（中継役が R2 に置いた .json.gz.enc）を Supabase に戻す。
// .env.local の SUPABASE_URL・SUPABASE_SECRET_KEY・BACKUP_ENCRYPTION_KEY を使う。
async function main(): Promise<void> {
  const args = parseRestoreArgs(process.argv.slice(2));
  const { url, secretKey } = readEnvConfig();
  const encryptionKey = process.env.BACKUP_ENCRYPTION_KEY;
  if (!encryptionKey) throw new Error(".env.local に BACKUP_ENCRYPTION_KEY を設定してください");

  const snapshot = await decryptBackup(new Uint8Array(readFileSync(args.file)), encryptionKey);
  const admin = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let targetOwnerId: string;
  try {
    targetOwnerId = await findUserIdByEmail(admin, args.ownerEmail);
  } catch (e) {
    if (e instanceof Error && e.message === "ユーザーが見つかりません") {
      throw new Error(missingAccountMessage(snapshot, args.ownerEmail), { cause: e });
    }
    throw e;
  }
  const counts = await restoreSnapshot(admin, snapshot, {
    targetOwnerId,
    sourceOwnerId: args.sourceOwnerId,
    replace: args.replace,
    withoutImages: args.withoutImages,
  });
  // 行の中身やキーは出さず、表ごとの件数だけを出す
  console.log(`${snapshot.createdAt} のバックアップを戻しました。`);
  for (const [table, count] of Object.entries(counts)) console.log(`  ${table}: ${count} 件`);
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
