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

test("検索と絞り込みでしぼれる", async ({ page, isMobile }) => {
  await page.goto("/");
  const shelf = page.getByRole("list", { name: "棚" });
  const sidebar = page.getByRole("complementary", { name: "絞り込み" });
  const sheet = page.getByRole("dialog", { name: "絞り込み" });
  await expect(shelf).toContainText("星降る丘のレーサー");

  // 題名は半角カナ。全角で探しても見つかる
  await page.getByRole("searchbox", { name: "タイトルで探す" }).fill("ドラゴン");
  await expect(shelf.getByRole("link")).toHaveCount(1);
  await expect(shelf).toContainText(DRAGON);

  let filters = sidebar;
  if (isMobile) {
    // 幅の狭い画面では左メニューを出さず、開いてすぐ棚が見える。条件は「絞り込み」のシートで選ぶ
    await expect(sidebar).toBeHidden();
    await expect(shelf.getByRole("link").first()).toBeInViewport();
    await page.getByRole("button", { name: "絞り込み", exact: true }).click();
    await expect(sheet).toBeVisible();
    // 下からすべり出す動きが終わってから位置を測る
    await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    // シートは下のタブの上に置き、タブ（上の枠線を含む）と重ならない
    const sheetBox = await sheet.boundingBox();
    // シートが開いている間、外側は支援技術から隠れる（aria-hidden）ので includeHidden で探す
    const tabsBox = await page
      .getByRole("navigation", { name: "タブ", includeHidden: true })
      .boundingBox();
    expect(sheetBox!.y + sheetBox!.height).toBeLessThanOrEqual(tabsBox!.y);
    await expect(sheet.getByRole("button", { name: "1作品を見る" })).toBeInViewport();
    filters = sheet;
  } else {
    await expect(page.getByRole("button", { name: /^絞り込み/ })).toBeHidden();
  }

  // 検索と機種の絞り込みをかけ合わせる。シートを開いている間、後ろの棚は支援技術から
  // 隠れる（aria-hidden）が、チェックするとすぐ変わるので includeHidden で確かめる
  const behind = page.getByRole("list", { name: "棚", includeHidden: true });
  await filters.getByRole("checkbox", { name: "PlayStation 4", exact: true }).click();
  await expect(behind.getByRole("link", { includeHidden: true })).toHaveCount(1);
  await expect(behind).toContainText(DRAGON);

  await filters.getByRole("checkbox", { name: "PlayStation 4", exact: true }).click();
  await filters.getByRole("checkbox", { name: "Nintendo Switch", exact: true }).click();
  await expect(page.getByText("条件に合うものはありません")).toBeVisible();

  if (isMobile) {
    await sheet.getByRole("button", { name: "0作品を見る" }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("button", { name: "絞り込み（1件）" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Nintendo Switchを外す" })).toBeVisible();
    await expect(shelf).toHaveCount(0);
  }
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
