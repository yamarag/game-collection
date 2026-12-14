import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures";

// 選択欄（shadcn/ui の Select）は data-[size=default]:h-8 を持つので、h-11 などだけでは高さが変わらない。
// 画面で実際の高さを測って、ほかの入力欄とそろっていることを確かめる（イシュー #32）。
// ダイアログは開いて閉じるだけで、データは変えない

/** レイアウト上の高さ。ダイアログは開くときに拡大の動きがあるので、transform の影響を受けない offsetHeight で測る */
async function heightOf(locator: Locator): Promise<number> {
  return locator.evaluate((el) => (el as HTMLElement).offsetHeight);
}

test("版のダイアログの機種の選択欄は、ほかの入力欄と同じ 44px", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("searchbox", { name: "タイトルで探す" }).fill("ドラゴン");
  await page.getByRole("list", { name: "棚" }).getByRole("link").first().click();
  await expect(page).toHaveURL(/\/works\//);

  for (const button of ["版を直す", "別の機種の版を追加"]) {
    await page.getByRole("button", { name: button }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    expect(await heightOf(dialog.getByRole("combobox", { name: "機種" }))).toBe(44);
    expect(await heightOf(dialog.getByRole("textbox", { name: /版の名前/ }))).toBe(44);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
});

test("ゲーム機のダイアログの機種の選択欄は、ほかの入力欄と同じ 44px", async ({ page }) => {
  await page.goto("/?kind=console");
  await page
    .getByRole("link", { name: /PlayStation 5/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/consoles\//);

  await page.getByRole("button", { name: "機種の情報を直す" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await heightOf(dialog.getByRole("combobox", { name: "機種" }))).toBe(44);
  expect(await heightOf(dialog.getByRole("textbox", { name: /型番/ }))).toBe(44);
});

test("取り込みの選択欄は、対応づけで 40px、確認で 36px", async ({ page }) => {
  // 幅の狭い画面の下のタブには「取り込み」がないので、直接開く
  await page.goto("/import");
  // 見本データにすでにある版なので、確認で「重なり」の選択欄が出る（登録はしない）
  await page.getByLabel("CSV ファイルを選ぶ").setInputFiles({
    name: "test.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("タイトル,機種\n星降る丘のレーサー,Nintendo Switch\n"),
  });
  const column = page.getByRole("combobox", { name: "タイトルの列" });
  await expect(column).toBeVisible();
  expect(await heightOf(column)).toBe(40);

  await page.getByRole("button", { name: "問い合わせを始める" }).click();
  const duplicate = page.getByRole("combobox", { name: /行目の重なり/ });
  await expect(duplicate).toBeVisible();
  expect(await heightOf(duplicate)).toBe(36);
});
