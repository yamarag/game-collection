import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// すばやく続けて操作しても、前の操作が URL から消えないこと（イシュー #16）。データは変えない
test.use({ accountGroup: "quick-url-state" });

/** 2つの要素を、間に処理の区切り（setTimeout 0）だけを挟んで続けて押す */
async function clickBoth(page: Page, first: Locator, second: Locator) {
  const handles = [await first.elementHandle(), await second.elementHandle()];
  await page.evaluate(async ([a, b]) => {
    (a as HTMLElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    (b as HTMLElement).click();
  }, handles);
}

test("一覧の絞り込みを続けて2つ選んでも、両方残る", async ({ page, isMobile }) => {
  await page.goto("/");
  const shelf = page.getByRole("list", { name: "棚" });
  await expect(shelf).toContainText("星降る丘のレーサー");

  let filters = page.getByRole("complementary", { name: "絞り込み" });
  if (isMobile) {
    await page.getByRole("button", { name: "絞り込み" }).click();
    filters = page.getByRole("dialog", { name: "絞り込み" });
  }
  const sw = filters.getByRole("checkbox", { name: "Nintendo Switch", exact: true });
  const soft = filters.getByRole("checkbox", { name: "ソフト" });
  await clickBoth(page, sw, soft);

  await expect(sw).toBeChecked();
  await expect(soft).toBeChecked();
  await expect
    .poll(() => {
      const params = new URL(page.url()).searchParams;
      return { kind: params.get("kind"), platform: (params.get("platform") ?? "") !== "" };
    })
    .toEqual({ kind: "soft", platform: true });
});

test("検索の欄に続けて打っても、文字が欠けない", async ({ page }) => {
  await page.goto("/search");
  const box = page.getByRole("searchbox", { name: "タイトルかJAN" });
  await box.pressSequentially("ドットの冒険", { delay: 0 });

  await expect(box).toHaveValue("ドットの冒険");
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("ドットの冒険");
  const results = page.getByRole("list", { name: "検索の結果" });
  await expect(results.getByRole("listitem")).toHaveCount(1);
  await expect(results).toContainText("ドットの冒険 64");
});
