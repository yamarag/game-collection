import { createClient } from "@supabase/supabase-js";
import { DEFAULT_PLATFORMS } from "./lib/default-platforms";
import { readEnvConfig, readPassword } from "./lib/prompt";

export type UserOptions = {
  url: string;
  secretKey: string;
  email: string;
  password: string;
  // 省略時は Supabase が決める。バックアップから戻すときは、元の所有者 ID でアカウントを作り直す
  userId?: string;
  // 作るときに付ける app_metadata。秘密キーでしか書けないので、利用者が自分で付けることはない
  appMetadata?: Record<string, unknown>;
};

const USAGE = "使い方: bun run user:create <email> [--id <ユーザーID>] [--password-stdin]";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseCreateUserArgs(argv: string[]): { email: string; userId?: string } {
  let email: string | undefined;
  let userId: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--id") {
      const value = argv[i + 1];
      if (value === undefined || !UUID.test(value)) throw new Error(USAGE);
      userId = value.toLowerCase();
      i++;
    } else if (arg === "--password-stdin") {
      // パスワードの読み方は readPassword が見る
    } else if (!arg.startsWith("-") && email === undefined) {
      email = arg;
    } else {
      // 知らない引数は断る。--Id などの打ち間違いを黙って無視すると、ランダムな ID のアカウントができる
      throw new Error(USAGE);
    }
  }
  if (!email) throw new Error(USAGE);
  return userId ? { email, userId } : { email };
}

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
    ...(opts.userId ? { id: opts.userId } : {}),
    ...(opts.appMetadata ? { app_metadata: opts.appMetadata } : {}),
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
  const { email, userId } = parseCreateUserArgs(process.argv.slice(2));
  const { url, secretKey } = readEnvConfig();
  const password = await readPassword(process.argv.slice(2));
  await createUser({ url, secretKey, email, password, userId });
  // 実行ログを共有しても困らないよう、メールアドレスや利用者IDは出さない
  console.log("アカウントを作りました。");
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
