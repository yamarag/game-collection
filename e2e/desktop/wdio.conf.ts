import path from "node:path";
import { browser } from "@wdio/globals";
import { createTestAccount, deleteTestAccount, type TestAccount } from "../support/account";
import { cleanupBeforeE2E } from "../support/cleanup";
import { startFakeRelay, type FakeRelay } from "../support/fake-relay";
import { readLocalSupabase, relayPort } from "../support/local-supabase";

const root = path.resolve(import.meta.dirname, "../..");
const binary = path.join(
  root,
  "src-tauri/target/debug",
  process.platform === "win32" ? "game-collection.exe" : "game-collection",
);

// tauri:options は @wdio/types の型にないので、変数にしてから渡す
const app = { browserName: "tauri", "tauri:options": { application: binary } };

let relay: FakeRelay | undefined;
let account: TestAccount | undefined;

export const config: WebdriverIO.Config = {
  runner: "local",
  specs: ["./specs/**/*.e2e.ts"],
  maxInstances: 1,
  capabilities: [app],
  services: [["@wdio/tauri-service", { driverProvider: "embedded" }]],
  framework: "mocha",
  reporters: ["spec"],
  logLevel: "warn",
  mochaOpts: { ui: "bdd", timeout: 60_000 },
  waitforTimeout: 10_000,

  // ウィンドウは1つだけなので、サービスが操作のたびにウィンドウの状態を確かめる処理
  // （tauri-plugin-wdio が要る）を、明示の switchToWindow で止める。
  // 前回の実行のログイン状態が残っていることがあるので、消してから始める
  async before() {
    await browser.switchToWindow(await browser.getWindowHandle());
    // 読み直す前の画面に目印を付け、目印が消えた（読み直しが済んだ）のを待ってから進む
    await browser.execute(() => {
      localStorage.clear();
      (window as { __e2eBeforeReload?: boolean }).__e2eBeforeReload = true;
      location.reload();
    });
    await browser.waitUntil(
      () =>
        browser.execute(
          () =>
            document.readyState === "complete" &&
            !(window as { __e2eBeforeReload?: boolean }).__e2eBeforeReload,
        ),
      { timeoutMsg: "画面の読み直しが終わりませんでした" },
    );
  },

  // 前の実行で残ったアカウントを掃除し、偽の中継役を立て、使い捨てのアカウントを作る。
  // テストの worker には環境変数で渡す
  async onPrepare() {
    await cleanupBeforeE2E(readLocalSupabase());
    relay = await startFakeRelay({ port: relayPort() });
    account = await createTestAccount();
    process.env.E2E_ACCOUNT = JSON.stringify(account);
  },
  // テストが落ちても、作ったアカウントは消す
  async onComplete() {
    try {
      if (account) await deleteTestAccount(account.userId);
    } finally {
      await relay?.close();
    }
  },
};
