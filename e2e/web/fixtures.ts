import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import { createTestAccount, deleteTestAccount, type TestAccount } from "../support/account";

type StorageState = Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>;

type TestFixtures = {
  /** false ならログインしていない状態で始める（既定は true） */
  loggedIn: boolean;
  /** 自動。手元以外への通信を止め、テストの終わりに1件もなかったことを確かめる */
  noExternalRequests: void;
};
type WorkerFixtures = {
  /**
   * アカウントの組。データを変えるファイルは test.use({ accountGroup: "<ファイル名>" }) で別の組にする。
   * 組が違えば worker も分かれ、別のアカウントを使うので、ほかのファイルの前提を変えない
   */
  accountGroup: string;
  /** worker ごとの使い捨てのアカウント（見本データ入り） */
  account: TestAccount;
  /** worker ごとに1回だけ画面でログインした状態 */
  authState: StorageState;
};

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** 手元以外への通信を止めて、その origin を blocked に記録する */
async function blockExternalRequests(context: BrowserContext, blocked: string[]) {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === "data:" || url.protocol === "blob:" || LOCAL_HOSTS.has(url.hostname)) {
      return route.continue();
    }
    blocked.push(url.origin);
    return route.abort("blockedbyclient");
  });
}

/** ログイン画面でメールとパスワードを入れて「ログイン」を押す */
export async function logIn(page: Page, account: { email: string; password: string }) {
  await page.getByLabel("メールアドレス").fill(account.email);
  await page.getByLabel("パスワード").fill(account.password);
  await page.getByRole("button", { name: "ログイン" }).click();
}

/**
 * 画面上部の「メニュー」か、幅の狭い画面の下の「タブ」のうち、見えている方のリンクを押し、
 * その画面に移るのを待つ
 */
export async function openMenu(page: Page, label: string) {
  const link = page.getByRole("link", { name: label, exact: true }).filter({ visible: true });
  if (await link.evaluate((a) => a.closest('nav[aria-label="タブ"]') !== null)) {
    // 通知は出るときと消えるときに下のタブの上を通り、その間のタップは失われる（#78）。
    // Playwright は押し始めの当たり先しか確かめないので、離すときに重なると押せたことになって先へ進む。
    // 通知がなくなるまで待ってから押す（通知は約4秒で消える）
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 10_000 });
  }
  const href = await link.getAttribute("href");
  await link.click();
  await expect(page, `「${label}」を押して ${href} に移る`).toHaveURL(
    (url) => url.pathname === href,
  );
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  accountGroup: ["shared", { scope: "worker", option: true }],
  account: [
    // accountGroup ごとに作り分ける（値は使わないが、依存させて worker を分ける）
    async ({ accountGroup }, use) => {
      void accountGroup;
      const account = await createTestAccount();
      try {
        await use(account);
      } finally {
        await deleteTestAccount(account.userId);
      }
    },
    { scope: "worker" },
  ],
  authState: [
    async ({ browser, account }, use, workerInfo) => {
      // ログインの状態は localStorage にあるだけなので、画面の大きさなどは合わせなくてよい
      const context = await browser.newContext({ baseURL: workerInfo.project.use.baseURL });
      const blocked: string[] = [];
      await blockExternalRequests(context, blocked);
      const page = await context.newPage();
      await page.goto("/login");
      await logIn(page, account);
      await expect(page.getByRole("list", { name: "棚" })).toBeVisible();
      const state = await context.storageState();
      await context.close();
      expect(blocked, "ログインの準備中に手元以外へ通信しようとした").toEqual([]);
      await use(state);
    },
    { scope: "worker" },
  ],
  loggedIn: [true, { option: true }],
  storageState: async ({ loggedIn, authState, storageState }, use) => {
    await use(loggedIn ? authState : storageState);
  },
  noExternalRequests: [
    async ({ context }, use) => {
      const blocked: string[] = [];
      await blockExternalRequests(context, blocked);
      await use();
      expect(blocked, "手元以外へ通信しようとした").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
