import { createClient } from "@supabase/supabase-js";
import { parseEmailArg, readEnvConfig, readPassword } from "./lib/prompt";

export type SetPasswordOptions = {
  url: string;
  secretKey: string;
  email: string;
  password: string;
};

export async function setPassword(opts: SetPasswordOptions): Promise<void> {
  const email = opts.email.trim().toLowerCase();
  const supabase = createClient(opts.url, opts.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const perPage = 200;
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`ユーザーを探せませんでした: ${error.message}`);
    const user = data.users.find((u) => u.email?.toLowerCase() === email);
    if (user) {
      const res = await supabase.auth.admin.updateUserById(user.id, { password: opts.password });
      if (res.error) throw new Error(`パスワードを変えられませんでした: ${res.error.message}`);
      return;
    }
    if (data.users.length < perPage) break;
  }
  throw new Error("ユーザーが見つかりません");
}

async function main(): Promise<void> {
  const email = parseEmailArg(
    process.argv.slice(2),
    "bun run user:set-password <email> [--password-stdin]",
  );
  const { url, secretKey } = readEnvConfig();
  const password = await readPassword(process.argv.slice(2));
  await setPassword({ url, secretKey, email, password });
  // 実行ログを共有しても困らないよう、メールアドレスは出さない
  console.log("パスワードを変えました。");
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
