// bun run e2e:cleanup：強制終了などで手元の Supabase に残った E2E のアカウントを、見本データごと消す。
// E2E の始めにも自動で走るので、ふだんは手で走らせなくてよい
import { cleanupStaleE2EAccounts } from "./support/cleanup";
import { readLocalSupabase } from "./support/local-supabase";

async function main(): Promise<void> {
  const result = await cleanupStaleE2EAccounts(readLocalSupabase());
  if (result.status === "not-local") {
    throw new Error("手元の Supabase ではないので、何もせずに止めました");
  }
  // 実行ログを共有しても困らないよう、メールアドレスや利用者IDは出さない
  console.log(`作られてから24時間たった E2E のアカウントを${result.deleted}件消しました`);
}

main().catch((e) => {
  console.error(`E2E のアカウントを掃除できませんでした: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
