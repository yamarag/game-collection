import { expect, test } from "vitest";
import { isDuplicateEmailError, parseCreateUserArgs } from "../../scripts/create-user";

test("email_exists は重複として扱う", () => {
  expect(isDuplicateEmailError({ code: "email_exists", status: 422 })).toBe(true);
  expect(isDuplicateEmailError({ code: "user_already_exists", status: 422 })).toBe(true);
});

test("weak_password の 422 は重複として扱わない", () => {
  expect(isDuplicateEmailError({ code: "weak_password", status: 422 })).toBe(false);
});

test("code がないときだけ 422 を重複とみなす", () => {
  expect(isDuplicateEmailError({ status: 422 })).toBe(true);
  expect(isDuplicateEmailError({ status: 500 })).toBe(false);
});

const USER_ID = "6f1c0a2e-0000-4000-8000-000000000001";

test("parseCreateUserArgs はメールアドレスと任意の --id を読む", () => {
  expect(parseCreateUserArgs(["me@example.com"])).toEqual({ email: "me@example.com" });
  expect(parseCreateUserArgs(["--id", USER_ID, "me@example.com", "--password-stdin"])).toEqual({
    email: "me@example.com",
    userId: USER_ID,
  });
});

test("--id が UUID でなければ、または値がなければ使い方つきの例外", () => {
  expect(() => parseCreateUserArgs(["me@example.com", "--id", "abc"])).toThrow(/使い方/);
  expect(() => parseCreateUserArgs(["me@example.com", "--id"])).toThrow(/使い方/);
  expect(() => parseCreateUserArgs(["--id", USER_ID])).toThrow(/使い方/);
});

test("知らない引数や2つ目のメールアドレスは使い方つきの例外（打ち間違いでランダムな ID のアカウントを作らない）", () => {
  expect(() => parseCreateUserArgs(["me@example.com", "--Id", USER_ID])).toThrow(/使い方/);
  expect(() => parseCreateUserArgs(["me@example.com", `--id=${USER_ID}`])).toThrow(/使い方/);
  expect(() => parseCreateUserArgs(["me@example.com", "-i", USER_ID])).toThrow(/使い方/);
  expect(() => parseCreateUserArgs(["me@example.com", "other@example.com"])).toThrow(/使い方/);
});
