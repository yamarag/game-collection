import { createClient } from "@supabase/supabase-js";
import { DEFAULT_PLATFORMS } from "./lib/default-platforms";
import { parseEmailArg, readEnvConfig, readPassword } from "./lib/prompt";

export type UserOptions = { url: string; secretKey: string; email: string; password: string };

// 重複は error.code で判定する。422 は weak_password などにも使われるため、
// code がないときだけ status にフォールバックする。
export function isDuplicateEmailError(error: { code?: string; status?: number }): boolean {
  if (error.code) return error.code === "email_exists" || error.code === "user_already_exists";
  return error.status === 422;
}

export async function createUser(opts: UserOptions): Promise<{ userId: string }> {
  const email = opts.email.trim().toLowerCase();
  const supabase = createClient(opts.url, opts.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password: opts.password,
    email_confirm: true,
  });
  if (error || !data.user) {
    if (error && isDuplicateEmailError(error)) {
      throw new Error("既に登録されています");
    }
    throw new Error(`ユーザーを作れませんでした: ${error?.message ?? "不明なエラー"}`);
  }
  const userId = data.user.id;

  try {
    const platforms = await supabase.from("platforms").insert(
      DEFAULT_PLATFORMS.map((p) => ({
        owner_id: userId,
        name: p.name,
        short_label: p.shortLabel,
        color: p.color,
        sort_order: p.sortOrder,
      })),
    );
    if (platforms.error) throw new Error(`機種の登録に失敗しました: ${platforms.error.message}`);
    const settings = await supabase.from("user_settings").insert({ owner_id: userId });
    if (settings.error) throw new Error(`設定の登録に失敗しました: ${settings.error.message}`);
  } catch (e) {
    // 再実行できるよう、作りかけのユーザーを消す
    await supabase.auth.admin.deleteUser(userId);
    throw e;
  }
  return { userId };
}

async function main(): Promise<void> {
  const email = parseEmailArg(
    process.argv.slice(2),
    "bun run user:create <email> [--password-stdin]",
  );
  const { url, secretKey } = readEnvConfig();
  const password = await readPassword(process.argv.slice(2));
  const { userId } = await createUser({ url, secretKey, email, password });
  console.log(`アカウントを作りました: ${email.trim().toLowerCase()} (${userId})`);
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
