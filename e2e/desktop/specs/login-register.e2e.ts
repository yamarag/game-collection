import { $, expect } from "@wdio/globals";
import type { TestAccount } from "../../support/account";
import { E2E_CANDIDATE, E2E_JAN } from "../../support/catalog";

function account(): TestAccount {
  const raw = process.env.E2E_ACCOUNT;
  if (!raw) throw new Error("E2E_ACCOUNT がありません（wdio.conf.ts の onPrepare で作ります）");
  return JSON.parse(raw) as TestAccount;
}

const shelf = () => $('ul[aria-label="棚"]');
const menu = (label: string) => $(`nav[aria-label="メニュー"]`).$(`a=${label}`);
const button = (label: string) => $(`button=${label}`);

describe("PC版", () => {
  it("ログインして一覧を開ける", async () => {
    const { email, password } = account();
    await $("#login-email").waitForDisplayed();
    await $("#login-email").setValue(email);
    await $("#login-password").setValue(password);
    await button("ログイン").click();
    await expect(shelf()).toHaveText(expect.stringContaining("星降る丘のレーサー"));
  });

  it("番号で探して登録すると、一覧に出る", async () => {
    await menu("登録").click();
    // PC版ではカメラを使わないので、探し方にカメラはない
    await expect($('[role="radio"]=番号')).toBeDisplayed();
    await expect($('[role="radio"]=カメラ')).not.toBeExisting();
    await $('[role="radio"]=番号').click();
    await $("input[inputmode=numeric]").setValue(E2E_JAN);
    await button("探す").click();

    const candidates = $('ul[aria-label="候補"]');
    await expect(candidates).toHaveText(expect.stringContaining(E2E_CANDIDATE.title));
    await candidates.$("button=これを登録").click();
    await $('[role="radio"][aria-label="3 普通"]').click();
    await button("保存").click();
    await expect($("[data-sonner-toast]")).toHaveText(expect.stringContaining("登録しました"));

    await menu("一覧").click();
    await expect(shelf()).toHaveText(expect.stringContaining(E2E_CANDIDATE.title));
  });
});
