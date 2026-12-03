import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { afterEach, expect, test } from "vitest";
import { DEFAULT_PLATFORMS } from "../../scripts/lib/default-platforms";
import { createUser } from "../../scripts/create-user";
import { setPassword } from "../../scripts/set-password";
import {
  adminClient,
  createUserTracker,
  secretKey,
  signedInClient,
  uniqueEmail,
  url,
} from "./helpers";

const repoRoot = resolve(import.meta.dirname, "../..");

const password = "correct-horse-battery";

// 共有の手元DBにテスト用ユーザーを残さない
const users = createUserTracker();
afterEach(() => users.cleanup());

async function create(email: string, pw = password) {
  const { userId } = await createUser({ url, secretKey, email, password: pw });
  users.track(userId);
  return userId;
}

test("userId を渡すと、その ID でユーザーを作る（バックアップの所有者 ID でアカウントを作り直すため）", async () => {
  const id = randomUUID();
  const { userId } = await createUser({
    url,
    secretKey,
    email: uniqueEmail(),
    password,
    userId: id,
  });
  users.track(userId);
  expect(userId).toBe(id);
});

test("作成したユーザーでログインでき、初期の機種が入っている", async () => {
  const email = uniqueEmail();
  const userId = await create(email);
  expect(userId).toBeTruthy();
  const client = await signedInClient(email, password);
  const { data, error } = await client.from("platforms").select("name").order("sort_order");
  expect(error).toBeNull();
  expect(data!.map((p) => p.name)).toEqual(DEFAULT_PLATFORMS.map((p) => p.name));
  const settings = await client.from("user_settings").select("source_priority").single();
  expect(settings.data!.source_priority).toEqual(["rakuten", "yahoo", "igdb"]);
});

test("メールの大文字と前後の空白は正規化される", async () => {
  const email = uniqueEmail();
  await create(` ${email.toUpperCase()} `);
  await signedInClient(email, password);
});

test("同じメールで2回作ると '既に登録されています'", async () => {
  const email = uniqueEmail();
  await create(email);
  await expect(createUser({ url, secretKey, email, password })).rejects.toThrow(
    "既に登録されています",
  );
});

test("setPassword の後は新しいパスワードでだけログインできる", async () => {
  const email = uniqueEmail();
  const next = "another-long-password";
  await create(email);
  await setPassword({ url, secretKey, email, password: next });
  await expect(signedInClient(email, password)).rejects.toThrow();
  await signedInClient(email, next);
});

test("存在しないメールの setPassword は 'ユーザーが見つかりません'", async () => {
  await expect(
    setPassword({ url, secretKey, email: uniqueEmail(), password: "another-long-password" }),
  ).rejects.toThrow("ユーザーが見つかりません");
});

// 実行ログにアカウント情報（メールアドレスと利用者ID）を残さない
function runScript(script: string, email: string, pw: string) {
  return spawnSync("bun", [script, email, "--password-stdin"], {
    cwd: repoRoot,
    input: `${pw}\n`,
    encoding: "utf8",
    env: { ...process.env, SUPABASE_URL: url, SUPABASE_SECRET_KEY: secretKey },
  });
}

async function findUserId(email: string): Promise<string> {
  const { data, error } = await adminClient.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  const user = data.users.find((u) => u.email === email);
  if (!user) throw new Error("ユーザーが見つかりません");
  return user.id;
}

test("user:create の出力にメールアドレスと利用者IDを含めない", async () => {
  const email = uniqueEmail();
  const result = runScript("scripts/create-user.ts", email, password);
  expect(result.status).toBe(0);
  const userId = await findUserId(email);
  users.track(userId);
  const output = result.stdout + result.stderr;
  expect(output).toContain("アカウントを作りました");
  expect(output).not.toContain(email);
  expect(output).not.toContain(userId);
});

test("user:set-password の出力にメールアドレスを含めない", async () => {
  const email = uniqueEmail();
  await create(email);
  const result = runScript("scripts/set-password.ts", email, "another-long-password");
  expect(result.status).toBe(0);
  const output = result.stdout + result.stderr;
  expect(output).toContain("パスワードを変えました");
  expect(output).not.toContain(email);
});
