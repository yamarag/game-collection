import { afterEach, expect, test } from "vitest";
import { DEFAULT_PLATFORMS } from "../../scripts/lib/default-platforms";
import { createUser } from "../../scripts/create-user";
import { setPassword } from "../../scripts/set-password";
import { createUserTracker, secretKey, signedInClient, uniqueEmail, url } from "./helpers";

const password = "correct-horse-battery";

// 共有の手元DBにテスト用ユーザーを残さない
const users = createUserTracker();
afterEach(() => users.cleanup());

async function create(email: string, pw = password) {
  const { userId } = await createUser({ url, secretKey, email, password: pw });
  users.track(userId);
  return userId;
}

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
