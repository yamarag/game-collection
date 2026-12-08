// E2E の使い捨てのアカウント。手元の Supabase はほかの worktree と共有しているので、
// 実行ごとに新しく作り、終わったらそのアカウントだけを消す（データは on delete cascade で消える）
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createUser } from "../../scripts/create-user";
import { seedSample } from "../../scripts/seed-sample";
import { readLocalSupabase } from "./local-supabase";

export type TestAccount = { email: string; password: string; userId: string };

/** 見本データ（scripts/seed-sample.ts）を入れたアカウントを作る */
export async function createTestAccount(): Promise<TestAccount> {
  const { url, secretKey } = readLocalSupabase();
  const email = `test-e2e-${randomUUID()}@example.com`;
  const password = `test-${randomUUID()}`;
  const { userId } = await createUser({ url, secretKey, email, password });
  try {
    await seedSample({ url, secretKey, email });
  } catch (e) {
    await deleteTestAccount(userId);
    throw e;
  }
  return { email, password, userId };
}

export async function deleteTestAccount(userId: string): Promise<void> {
  const { url, secretKey } = readLocalSupabase();
  const admin = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) throw new Error(`E2E のアカウントを消せませんでした: ${error.message}`);
}
