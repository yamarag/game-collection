import { expect, test } from "./fixtures";

const DRAGON = "ﾄﾞﾗｺﾞﾝ・クエスト外伝 風の章";

test("見本の作品が一覧に出る", async ({ page }) => {
  await page.goto("/");
  const shelf = page.getByRole("list", { name: "棚" });
  await expect(shelf).toContainText("星降る丘のレーサー");
  await expect(shelf).toContainText("海底都市アトラ");
  // 購入予定にだけある作品は、所持品の一覧に出ない
  await expect(shelf).not.toContainText("ドットの冒険 64");
});

test("検索と絞り込みでしぼれる", async ({ page }) => {
  await page.goto("/");
  const shelf = page.getByRole("list", { name: "棚" });
  const filters = page.getByRole("complementary", { name: "絞り込み" });
  await expect(shelf).toContainText("星降る丘のレーサー");

  // 題名は半角カナ。全角で探しても見つかる
  await page.getByRole("searchbox", { name: "タイトルで探す" }).fill("ドラゴン");
  await expect(shelf.getByRole("link")).toHaveCount(1);
  await expect(shelf).toContainText(DRAGON);

  // 検索と機種の絞り込みをかけ合わせる
  await filters.getByRole("checkbox", { name: "PlayStation 4", exact: true }).click();
  await expect(shelf.getByRole("link")).toHaveCount(1);
  await expect(shelf).toContainText(DRAGON);

  await filters.getByRole("checkbox", { name: "PlayStation 4", exact: true }).click();
  await filters.getByRole("checkbox", { name: "Nintendo Switch", exact: true }).click();
  await expect(shelf.getByRole("link")).toHaveCount(0);
});

test("詳細が開ける", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("searchbox", { name: "タイトルで探す" }).fill("ドラゴン");
  await page.getByRole("list", { name: "棚" }).getByRole("link").first().click();

  await expect(page).toHaveURL(/\/works\//);
  await expect(page.getByRole("heading", { name: DRAGON })).toBeVisible();
  const main = page.getByRole("main");
  await expect(main).toContainText("PlayStation 4");
  await expect(main).toContainText("リマスター版");
  await expect(main).toContainText("スーパーファミコン");
});
