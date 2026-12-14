import type { Page } from "@playwright/test";
import { E2E_CANDIDATE, E2E_JAN } from "../support/catalog";
import { fakeCamera } from "./camera";
import { expect, openMenu, test } from "./fixtures";

// 作品を足すので、ほかのファイルとは別のアカウントを使う
test.use({ accountGroup: "register" });

/** 候補を選んで保存し、一覧に出ることを確かめる */
async function chooseAndSave(page: Page) {
  const candidates = page.getByRole("list", { name: "候補" });
  await expect(candidates).toContainText(E2E_CANDIDATE.title);
  await candidates.getByRole("button", { name: "これを登録" }).click();

  await expect(page.getByRole("heading", { name: "登録する内容" })).toBeVisible();
  await page.getByRole("radio", { name: "普通" }).click();
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByText("登録しました", { exact: true })).toBeVisible();

  await openMenu(page, "一覧");
  await expect(page.getByRole("list", { name: "棚" })).toContainText(E2E_CANDIDATE.title);
}

test("iPhone ではカメラで読めた JAN から登録できる", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "iphone", "カメラは iPhone の画面で確かめる");
  await fakeCamera(page, E2E_JAN);
  await page.goto("/");
  await openMenu(page, "登録");

  // 指で操作する画面では、最初からカメラで探す
  await expect(
    page.getByRole("radiogroup", { name: "探し方" }).getByRole("radio", { name: "カメラ" }),
  ).toBeChecked();
  await chooseAndSave(page);
});

test("PC の画面では番号で探して登録できる", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chrome", "番号での登録は PC の画面で確かめる");
  await page.goto("/");
  await openMenu(page, "登録");

  await page
    .getByRole("radiogroup", { name: "探し方" })
    .getByRole("radio", { name: "番号" })
    .click();
  await page.getByLabel("JAN（バーコードの数字）").fill(E2E_JAN);
  await page.getByRole("button", { name: "探す" }).click();
  await chooseAndSave(page);
});
