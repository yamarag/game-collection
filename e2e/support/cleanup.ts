// 強制終了などで消えずに残った E2E のアカウントを掃除する（イシュー #68）。
// 手元の Supabase はほかの worktree と共有しているので、実行中のアカウントや手で作ったアカウントに触れないよう、
// メールの形・作るときの印・作られてからの時間の3つがそろったものだけを消す。データは on delete cascade で消える
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { assertLocalSupabase } from "../../scripts/seed-sample";
import { E2E_APP_METADATA } from "./account";

/**
 * 作られてからこの時間がたったものだけを消す。PC版のビルドと実行（数十分）や、
 * Playwright の UI モード・デバッグで長く使っているアカウントを消さないよう、1日にする
 */
export const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

// createTestAccount が作る形（randomUUID は小文字の UUID v4）。前方一致ではなく、全体が一致するものだけ
const E2E_EMAIL =
  /^test-e2e-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}@example\.com$/;

type AccountLike = {
  email?: string;
  created_at: string;
  app_metadata?: Record<string, unknown>;
};

export function isStaleE2EAccount(user: AccountLike, now: Date): boolean {
  if (!user.email || !E2E_EMAIL.test(user.email)) return false;
  if (user.app_metadata?.e2e !== E2E_APP_METADATA.e2e) return false;
  const createdAt = Date.parse(user.created_at);
  if (Number.isNaN(createdAt)) return false;
  return now.getTime() - createdAt >= STALE_AFTER_MS;
}

export type CleanupAdmin = Pick<SupabaseClient["auth"]["admin"], "listUsers" | "deleteUser">;

export type CleanupResult = { status: "not-local" } | { status: "done"; deleted: number };

function isLocal(url: string): boolean {
  try {
    assertLocalSupabase(url);
    return true;
  } catch {
    return false;
  }
}

function defaultAdmin(url: string, secretKey: string): CleanupAdmin {
  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.admin;
}

const PER_PAGE = 1000;

/**
 * 残った E2E のアカウントを消す。手元の Supabase でなければ、クライアントも作らずに何もしない。
 * readLocalSupabase には、P8-3 で確認用の Supabase を通す例外が入るので、その判定には頼らない
 */
export async function cleanupStaleE2EAccounts(opts: {
  url: string;
  secretKey: string;
  now?: Date;
  createAdmin?: (url: string, secretKey: string) => CleanupAdmin;
}): Promise<CleanupResult> {
  if (!isLocal(opts.url)) return { status: "not-local" };
  const now = opts.now ?? new Date();
  const admin = (opts.createAdmin ?? defaultAdmin)(opts.url, opts.secretKey);

  // 消しながら読むとページがずれて読み落とすので、全部読んでから消す
  const targets: string[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.listUsers({ page, perPage: PER_PAGE });
    if (error) throw new Error(`アカウントの一覧を読めませんでした: ${error.message}`);
    for (const user of data.users) if (isStaleE2EAccount(user, now)) targets.push(user.id);
    if (data.users.length < PER_PAGE) break;
  }

  const failures: string[] = [];
  for (const id of targets) {
    const { error } = await admin.deleteUser(id);
    if (error) failures.push(error.message);
  }
  if (failures.length > 0) {
    throw new Error(
      `${targets.length}件のうち${failures.length}件を消せませんでした: ${failures.join(" / ")}`,
    );
  }
  return { status: "done", deleted: targets.length };
}

/**
 * E2E の始め（Web版の globalSetup、PC版の onPrepare）に呼ぶ。
 * 掃除は E2E の本筋ではないので、失敗しても警告を出すだけで止めない。手元でなければ何もしない
 */
export async function cleanupBeforeE2E(
  local: { url: string; secretKey: string },
  log: Pick<Console, "log" | "warn"> = console,
  createAdmin?: (url: string, secretKey: string) => CleanupAdmin,
): Promise<void> {
  try {
    const result = await cleanupStaleE2EAccounts({ ...local, createAdmin });
    if (result.status === "done" && result.deleted > 0) {
      log.log(`残っていた E2E のアカウントを${result.deleted}件消しました`);
    }
  } catch (e) {
    log.warn(
      `残っていた E2E のアカウントを掃除できませんでした（E2E は続けます）: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
}
