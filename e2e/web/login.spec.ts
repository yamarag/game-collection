import { expect, logIn, test } from "./fixtures";

test.use({ loggedIn: false });

test("未ログインで開くとログイン画面になる", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "ログイン" })).toBeVisible();
});

test("パスワードが違うと理由が出る", async ({ page, account }) => {
  await page.goto("/login");
  await logIn(page, { ...account, password: "test-wrong-password" });
  await expect(page.getByRole("alert")).toHaveText("メールアドレスかパスワードが違います");
  await expect(page).toHaveURL(/\/login$/);
});

test("正しければ一覧が開く", async ({ page, account }) => {
  await page.goto("/login");
  await logIn(page, account);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("list", { name: "棚" })).toContainText("星降る丘のレーサー");
});
