import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// 設定画面の並べ替えの保存を失敗させて通知を出す。データは変えない。
// 動く距離は通知の高さと同じなので、2行になる長さにする
const MESSAGE = "通知の動きを確かめるために、わざと2行に折り返す長さにした文";

const toast = (page: Page) => page.locator("[data-sonner-toast]");

/** 設定画面を開き、並べ替えの保存が失敗するようにする。時計は後で止められるようにしておく */
async function openSettings(page: Page) {
  await page.clock.install();
  await page.route("**/rest/v1/user_settings*", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 400, json: { message: MESSAGE } })
      : route.fallback(),
  );
  await page.goto("/settings");
}

/** 取得元の並べ替えを押して、保存の失敗の通知を出す */
async function showToast(page: Page) {
  await page
    .getByRole("list", { name: "情報の取得元の順番" })
    .getByRole("button", { name: /を下へ$/ })
    .first()
    .click();
  await expect(toast(page)).toContainText(MESSAGE);
}

/** 通知の動き（CSS の transition）が終わるのを待つ */
const waitForRest = (page: Page) =>
  toast(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));

/** 通知を出し、止まったところで時計を止める。時計を進めない限り、通知は消えない */
async function showRestingToast(page: Page) {
  await showToast(page);
  await expect(toast(page)).toHaveAttribute("data-mounted", "true");
  await waitForRest(page);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
  await expect(toast(page)).toHaveAttribute("data-removed", "false");
}

/** 下のタブの「一覧」を指で押すと、一覧に移る。通知が重なっていれば、押せずに落ちる */
async function expectTabWorks(page: Page) {
  const tab = page.getByRole("navigation", { name: "タブ" }).getByRole("link", { name: "一覧" });
  await tab.tap({ timeout: 3_000 });
  await expect(page).toHaveURL((url) => url.pathname === "/");
}

test.describe("iPhone の幅では、通知があっても下のタブを押せる（#78）", () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, "下のタブは幅の狭い画面だけにある");
  });

  test("通知が出るとき", async ({ page }) => {
    await openSettings(page);
    // 出る動きの最初（いちばん下）で止める
    await page.evaluate(() => {
      document.addEventListener("transitionrun", (e) => {
        const el = e.target as Element;
        if (!el.matches("[data-sonner-toast]")) return;
        for (const a of el.getAnimations()) {
          a.pause();
          a.currentTime = 0;
          document.documentElement.dataset.toastHeld = "true";
        }
      });
    });
    await showToast(page);
    await expect(page.locator("html")).toHaveAttribute("data-toast-held", "true");
    await expectTabWorks(page);
  });

  test("通知が出ている間", async ({ page }) => {
    await openSettings(page);
    await showRestingToast(page);
    await expectTabWorks(page);
    await expect(toast(page)).toHaveAttribute("data-removed", "false");
  });

  test("通知が消えるとき", async ({ page }) => {
    await openSettings(page);
    await showRestingToast(page);
    // 消え始めるまで少しずつ進める。消え始めた通知を画面から外すのも 0.2 秒のタイマーなので、
    // そこで時計を進めるのをやめれば、いちばん下まで動いた通知が残る
    await expect(async () => {
      await page.clock.runFor(50);
      await expect(toast(page)).toHaveAttribute("data-removed", "true", { timeout: 1 });
    }).toPass({ intervals: [1], timeout: 15_000 });
    await waitForRest(page);
    await expectTabWorks(page);
    await expect(toast(page)).toHaveAttribute("data-removed", "true");
  });
});

test("出ている通知は欠けずに見え、中のボタンを押せる", async ({ page }) => {
  await openSettings(page);
  await showRestingToast(page);
  // いまのアプリにはボタンのある通知がないので、sonner と同じ印のボタンを足して確かめる
  await toast(page).evaluate((el) => {
    const button = document.createElement("button");
    button.dataset.button = "true";
    button.textContent = "元に戻す";
    button.addEventListener("click", () => (button.textContent = "押せた"));
    el.append(button);
  });
  // 四隅の近くも、通知そのものに当たる（切り取られていない）
  const corners = await toast(page).evaluate((el) => {
    const b = el.getBoundingClientRect();
    return [b.top + 2, b.bottom - 2].flatMap((y) =>
      [b.left + 20, b.right - 20].map((x) => el.contains(document.elementFromPoint(x, y))),
    );
  });
  expect(corners).toEqual([true, true, true, true]);
  await toast(page).getByRole("button", { name: "元に戻す" }).click();
  await expect(toast(page).getByRole("button", { name: "押せた" })).toBeVisible();
});

test("600px 以上の画面では、通知を切り取らない", async ({ page, isMobile }) => {
  test.skip(isMobile, "PC の画面で確かめる");
  await page.setViewportSize({ width: 600, height: 800 });
  await openSettings(page);
  await showToast(page);
  await expect(page.locator("[data-sonner-toaster]")).toHaveCSS("clip-path", "none");
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.locator("[data-sonner-toaster]")).toHaveCSS("clip-path", "none");
});
