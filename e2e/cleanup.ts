// bun run e2e:cleanup：強制終了などで手元の Supabase に残った E2E のアカウントを、見本データごと消す。
// E2E の始めにも自動で走るので、ふだんは手で走らせなくてよい
import { cleanupStaleE2EAccounts, STALE_AFTER_MS } from "./support/cleanup";
import { readLocalSupabase } from "./support/local-supabase";

async function main(): Promise<void> {
  const result = await cleanupStaleE2EAccounts(readLocalSupabase());
  if (result.status === "not-local") {
    throw new Error("手元の Supabase ではないので、何もせずに止めました");
  }
  // 実行ログを共有しても困らないよう、メールアドレスや利用者IDは出さない
  const hours = STALE_AFTER_MS / (60 * 60 * 1000);
  console.log(`作られてから${hours}時間たった E2E のアカウントを${result.deleted}件消しました`);
}

main().catch((e) => {
  console.error(`E2E のアカウントを掃除できませんでした: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
