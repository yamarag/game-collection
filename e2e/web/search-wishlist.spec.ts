import { expect, openMenu, test } from "./fixtures";

const WISHED = "ドットの冒険 64";

// 購入予定を登録に変えるので、ほかのファイルとは別のアカウントを使う
test.use({ accountGroup: "search-wishlist" });

// 2つ目のテストは購入予定を登録に変えるので、この順に走らせる。
// やり直すときは新しい worker（新しいアカウント）で、このファイルを最初から走らせ直す
test.describe.configure({ mode: "serial" });

test("所持品と購入予定をまとめて探せる", async ({ page }) => {
  await page.goto("/");
  await openMenu(page, "検索");
  const box = page.getByRole("searchbox", { name: "タイトルかJAN" });
  const results = page.getByRole("list", { name: "検索の結果" });

  await box.fill("ドットの冒険");
  await expect(results.getByRole("listitem")).toHaveCount(1);
  await expect(results).toContainText(WISHED);
  await expect(results).toContainText("購入予定");
  await expect(results).not.toContainText("持っています");

  // JAN でも探せる（見本データの「星降る丘のレーサー」の通常版）
  await box.fill("4902370551234");
  await expect(results.getByRole("listitem")).toHaveCount(1);
  await expect(results).toContainText("星降る丘のレーサー");
  await expect(results).toContainText("持っています");
});

test("購入予定の「買った」から登録すると、購入予定から外れる", async ({ page }) => {
  await page.goto("/");
  await openMenu(page, "購入予定");
  const wishlist = page.getByRole("list", { name: "購入予定" });
  const row = wishlist.getByRole("listitem").filter({ hasText: WISHED });
  await row.getByRole("link", { name: "買った" }).click();

  await expect(page.getByRole("heading", { name: "登録する内容" })).toBeVisible();
  await page.getByRole("radio", { name: "普通" }).click();
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByText("登録しました。購入予定から外しました")).toBeVisible();

  await openMenu(page, "購入予定");
  // 見本データの購入予定は1件だけなので、空になる
  await expect(page.getByText("購入予定はまだありません")).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText(WISHED);

  await openMenu(page, "一覧");
  await expect(page.getByRole("list", { name: "棚" })).toContainText(WISHED);
});
